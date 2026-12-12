import { XMLParser } from "fast-xml-parser";
import { db } from "@/lib/supabase";
import { cardMatchKey } from "@/lib/matching";

const clientId = () => process.env.EBAY_CLIENT_ID || "";
const clientSecret = () => process.env.EBAY_CLIENT_SECRET || "";
const ruName = () => process.env.EBAY_RU_NAME || "";

export function ebayAppConfigured() {
  return Boolean(clientId() && clientSecret() && ruName());
}

export async function getRefreshToken() {
  if (process.env.EBAY_REFRESH_TOKEN) return process.env.EBAY_REFRESH_TOKEN;
  try {
    const rows = await db("app_secrets?select=value&key=eq.ebay_refresh_token&limit=1");
    return rows?.[0]?.value || "";
  } catch {
    return "";
  }
}

export async function ebayConfigured() {
  return Boolean(clientId() && clientSecret() && await getRefreshToken());
}

export async function accessToken() {
  const refreshToken = await getRefreshToken();
  if (!clientId() || !clientSecret() || !refreshToken) throw new Error("Connect eBay before importing");
  const auth = Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64");
  const response = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
    cache: "no-store",
  });
  const body: any = await response.json();
  if (!response.ok) throw new Error(`eBay authorization failed: ${body.error_description || body.error || response.status}`);
  return body.access_token as string;
}

const oauthScopes = [
  "https://api.ebay.com/oauth/api_scope",
  "https://api.ebay.com/oauth/api_scope/sell.fulfillment.readonly",
  "https://api.ebay.com/oauth/api_scope/sell.analytics.readonly",
];

export function ebayAuthorizationUrl(state: string) {
  if (!ebayAppConfigured()) throw new Error("Add EBAY_CLIENT_ID, EBAY_CLIENT_SECRET, and EBAY_RU_NAME in Render");
  const query = new URLSearchParams({
    client_id: clientId(), redirect_uri: ruName(), response_type: "code",
    scope: oauthScopes.join(" "), state,
  });
  return `https://auth.ebay.com/oauth2/authorize?${query}`;
}

export async function exchangeAuthorizationCode(code: string) {
  if (!ebayAppConfigured()) throw new Error("eBay OAuth application settings are incomplete");
  const auth = Buffer.from(`${clientId()}:${clientSecret()}`).toString("base64");
  const response = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST", cache: "no-store",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: ruName() }),
  });
  const body: any = await response.json();
  if (!response.ok || !body.refresh_token) throw new Error(body.error_description || body.error || "eBay did not return a refresh token");
  return body.refresh_token as string;
}

const arr = <T>(value: T | T[] | undefined): T[] => value == null ? [] : Array.isArray(value) ? value : [value];

function bestEbayImage(item: any) {
  const textValue = (value: any) => typeof value === "string" ? value : value?.["#text"] ? String(value["#text"]) : "";
  const pictureUrls = arr<any>(item.PictureDetails?.PictureURL).map(textValue).filter(Boolean);
  const original = pictureUrls[0] || textValue(item.PictureDetails?.GalleryURL);
  if (!original) return null;
  // eBay uses both modern /s-l### image paths and older /$_#.JPG paths.
  // Convert either thumbnail form to its high-resolution listing rendition.
  return original
    .replace(/\/s-l\d+\.(jpg|jpeg|png|webp)/i, "/s-l1600.$1")
    .replace(/\/\$_\d+\.(jpg|jpeg|png|webp)/i, "/$_57.$1");
}

export type EbayListing = {
  ebay_listing_id: string; ebay_sku: string | null; title: string; game: "pokemon" | "magic" | "other";
  set_name: string | null; price: number; ebay_quantity: number; ebay_status: "active" | "inactive"; image_url: string | null;
  last_ebay_sync_at: string; updated_at: string;
  card_name: string | null; card_number: string | null; finish: string | null;
  language: string | null; condition_name: string | null; parallel_variety: string | null; match_key: string | null;
  started_at: string | null;
};

const specificMap = (item: any) => {
  const map = new Map<string, string>();
  for (const row of arr<any>(item.ItemSpecifics?.NameValueList)) {
    const value = arr<any>(row.Value).map(String).join(", ");
    map.set(String(row.Name || "").toLowerCase(), value);
  }
  return map;
};

async function getMagicSinglesStoreCategoryIds(token: string) {
  // Swivels Card Shop's exact eBay Store category. Keeping this explicit prevents
  // the Magic parent category (and its sealed-products child) from being synced.
  const matches = new Set<string>(["45236711016", "name:magic the gathering singles"]);
  const xml = `<?xml version="1.0" encoding="utf-8"?><GetStoreRequest xmlns="urn:ebay:apis:eBLBaseComponents"><CategoryStructureOnly>true</CategoryStructureOnly></GetStoreRequest>`;
  const response = await fetch("https://api.ebay.com/ws/api.dll", {
    method: "POST", cache: "no-store",
    headers: {
      "X-EBAY-API-CALL-NAME": "GetStore", "X-EBAY-API-SITEID": "0",
      "X-EBAY-API-COMPATIBILITY-LEVEL": "1423", "X-EBAY-API-IAF-TOKEN": token,
      "Content-Type": "text/xml",
    }, body: xml,
  });
  const text = await response.text();
  if (!response.ok) return matches;
  const parsed: any = new XMLParser({ ignoreAttributes: false, parseTagValue: true }).parse(text)?.GetStoreResponse;
  if (!["Success", "Warning"].includes(parsed?.Ack)) return matches;
  const visit = (category: any) => {
    if (!category) return;
    const name = String(category.Name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (name === "magic the gathering singles") {
      matches.add(String(category.CategoryID));
      matches.add(`name:${name}`);
    }
    for (const child of arr<any>(category.ChildCategory)) visit(child);
  };
  for (const category of arr<any>(parsed?.Store?.CustomCategories?.CustomCategory)) visit(category);
  return matches;
}

async function getActiveStoreCategoryIds(token: string) {
  const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: true });
  const categoryByItemId = new Map<string, string[]>();
  const endFrom = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const endTo = new Date(Date.now() + 120 * 24 * 60 * 60 * 1000).toISOString();
  let page = 1;
  let more = true;
  while (more) {
    const xml = `<?xml version="1.0" encoding="utf-8"?><GetSellerListRequest xmlns="urn:ebay:apis:eBLBaseComponents"><DetailLevel>ReturnAll</DetailLevel><EndTimeFrom>${endFrom}</EndTimeFrom><EndTimeTo>${endTo}</EndTimeTo><IncludeWatchCount>false</IncludeWatchCount><Pagination><EntriesPerPage>200</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination></GetSellerListRequest>`;
    const response = await fetch("https://api.ebay.com/ws/api.dll", {
      method: "POST", cache: "no-store",
      headers: {
        "X-EBAY-API-CALL-NAME": "GetSellerList", "X-EBAY-API-SITEID": "0",
        "X-EBAY-API-COMPATIBILITY-LEVEL": "1423", "X-EBAY-API-IAF-TOKEN": token,
        "Content-Type": "text/xml",
      }, body: xml,
    });
    const text = await response.text();
    if (!response.ok) break;
    const parsed: any = parser.parse(text)?.GetSellerListResponse;
    if (!["Success", "Warning"].includes(parsed?.Ack)) break;
    for (const item of arr<any>(parsed?.ItemArray?.Item)) {
      if (!item?.ItemID) continue;
      const ids = [item.Storefront?.StoreCategoryID, item.Storefront?.StoreCategory2ID]
        .filter(Boolean).map(String);
      const names = [item.Storefront?.StoreCategoryName, item.Storefront?.StoreCategory2Name]
        .filter(Boolean)
        .map((name) => `name:${String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`);
      categoryByItemId.set(String(item.ItemID), [...ids, ...names]);
    }
    const totalPages = Number(parsed?.PaginationResult?.TotalNumberOfPages || page);
    more = page < totalPages;
    page += 1;
  }
  return categoryByItemId;
}

export async function getActiveListings(token: string) {
  const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: true });
  const results: EbayListing[] = [];
  const magicSinglesStoreCategoryIds = await getMagicSinglesStoreCategoryIds(token);
  const sellerListStoreCategories = await getActiveStoreCategoryIds(token);
  let page = 1, more = true;
  while (more) {
    const xml = `<?xml version="1.0" encoding="utf-8"?><GetMyeBaySellingRequest xmlns="urn:ebay:apis:eBLBaseComponents"><ActiveList><Include>true</Include><Pagination><EntriesPerPage>200</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination></ActiveList><DetailLevel>ReturnAll</DetailLevel></GetMyeBaySellingRequest>`;
    const response = await fetch("https://api.ebay.com/ws/api.dll", {
      method: "POST", cache: "no-store",
      headers: {
        "X-EBAY-API-CALL-NAME": "GetMyeBaySelling", "X-EBAY-API-SITEID": "0",
        "X-EBAY-API-COMPATIBILITY-LEVEL": "1423", "X-EBAY-API-IAF-TOKEN": token,
        "Content-Type": "text/xml",
      }, body: xml,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`eBay listings request failed (${response.status})`);
    const parsed = parser.parse(text).GetMyeBaySellingResponse;
    if (!parsed || !["Success", "Warning"].includes(parsed.Ack)) {
      const error = arr(parsed?.Errors).map((x: any) => x.LongMessage || x.ShortMessage).filter(Boolean).join("; ");
      throw new Error(error || "eBay returned an unknown listings error");
    }
    const items = arr<any>(parsed.ActiveList?.ItemArray?.Item);
    const now = new Date().toISOString();
    for (const item of items) {
      const title = String(item.Title || "Untitled listing");
      const lower = title.toLowerCase();
      const specifics = specificMap(item);
      const gameSpecific = String(specifics.get("game") || "").toLowerCase();
      const categoryId = String(item.PrimaryCategory?.CategoryID || "");
      const categoryName = String(item.PrimaryCategory?.CategoryName || "").toLowerCase();
      const sealedTerms = /\b(booster box|booster pack|bundle|collection box|collector booster|draft booster|set booster|play booster|starter kit|commander deck|precon|sealed case|fat pack|theme deck)\b/;
      const isSealedMagic = categoryName.includes("sealed") || sealedTerms.test(lower);
      const isMagic = gameSpecific.includes("magic") || gameSpecific === "mtg" || lower.includes("magic: the gathering") || /\bmtg\b/.test(lower);
      const isSingleCardCategory = categoryId === "183454" || /\b(individual|single|singles)\b/.test(categoryName) ||
        (/\b(card|cards)\b/.test(categoryName) && !/\b(sealed|pack|box|deck|lot|set)\b/.test(categoryName));
      const hasCardIdentity = Boolean(
        specifics.get("card name") || specifics.get("card number") || specifics.get("collector number") || specifics.get("set number")
      ) || /\b\d{1,4}[a-z]?\s*\/\s*\d{1,4}\b/i.test(title);
      const fallbackStoreCategories = [item.Storefront?.StoreCategoryID, item.Storefront?.StoreCategory2ID]
        .filter(Boolean).map(String);
      fallbackStoreCategories.push(...[item.Storefront?.StoreCategoryName, item.Storefront?.StoreCategory2Name]
        .filter(Boolean)
        .map((name) => `name:${String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()}`));
      const storeCategoryIds = sellerListStoreCategories.get(String(item.ItemID)) || fallbackStoreCategories;
      const isMagicStoreSingle = storeCategoryIds.some((id) => magicSinglesStoreCategoryIds.has(id));
      const hasInventorySku = Boolean(String(item.SKU || "").trim());
      const magicEligible = isMagicStoreSingle || (isMagic && !isSealedMagic && hasInventorySku);
      const game: EbayListing["game"] = magicEligible
        ? "magic"
        : gameSpecific.includes("pokemon") || gameSpecific.includes("pokémon") || lower.includes("pokemon") || lower.includes("pokémon") ? "pokemon" : "other";
      const quantity = Math.max(0, Number(item.Quantity || 0) - Number(item.SellingStatus?.QuantitySold || 0));
      const identity = {
        title, game: specifics.get("game") || (lower.includes("magic") || lower.includes("mtg") ? "Magic" : "Pokémon TCG"),
        setName: specifics.get("set") || null, cardName: specifics.get("card name") || null,
        cardNumber: specifics.get("card number") || null, finish: specifics.get("finish") || null,
        language: specifics.get("language") || null,
        condition: specifics.get("card condition") || item.ConditionDisplayName || null,
        parallel: specifics.get("parallel/variety") || null,
      };
      results.push({
        ebay_listing_id: String(item.ItemID), ebay_sku: item.SKU ? String(item.SKU) : null, title,
        game,
        set_name: identity.setName, card_name: identity.cardName, card_number: identity.cardNumber,
        finish: identity.finish, language: identity.language, condition_name: identity.condition,
        parallel_variety: identity.parallel, match_key: cardMatchKey(identity) || null,
        price: Number(item.SellingStatus?.CurrentPrice?.["#text"] ?? item.SellingStatus?.CurrentPrice ?? 0),
        // Good 'Til Cancelled listings can remain in eBay's ActiveList with no
        // sellable inventory. Keep the record for history, but do not count it
        // as an active listing in the app.
        ebay_quantity: quantity, ebay_status: quantity > 0 ? "active" : "inactive", image_url: bestEbayImage(item),
        last_ebay_sync_at: now, updated_at: now,
        started_at: item.ListingDetails?.StartTime ? String(item.ListingDetails.StartTime) : null,
      });
    }
    const totalPages = Number(parsed.ActiveList?.PaginationResult?.TotalNumberOfPages || 1);
    more = page < totalPages;
    page += 1;
    if (page > 100) throw new Error("Stopped after 20,000 listings for safety");
  }
  return results;
}

export async function getListingTraffic(token: string, listingIds: string[]) {
  if (!listingIds.length) return new Map<string, any>();
  const end = new Date();
  const start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
  const date = (value: Date) => value.toISOString().slice(0, 10);
  const filter = `listing_ids:{${listingIds.join("|")}},date_range:[${date(start)}..${date(end)}]`;
  const query = new URLSearchParams({
    dimension: "LISTING",
    filter,
    metric: "TOTAL_IMPRESSION_TOTAL,LISTING_VIEWS_TOTAL,TRANSACTION,CLICK_THROUGH_RATE,SALES_CONVERSION_RATE",
  });
  const response = await fetch(`https://api.ebay.com/sell/analytics/v1/traffic_report?${query}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": process.env.EBAY_MARKETPLACE_ID || "EBAY_US" },
  });
  const body: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body.errors?.[0]?.longMessage || body.errors?.[0]?.message || response.status;
    if (response.status === 403) throw new Error("Reconnect eBay once to grant the Analytics permission, then refresh traffic again.");
    throw new Error(`eBay traffic report failed: ${detail}`);
  }
  const metricKeys = (body.header?.metrics || []).map((metric: any) => String(metric.key));
  const result = new Map<string, any>();
  for (const record of body.records || []) {
    const id = String(record.dimensionValues?.[0]?.value || "");
    const values = Object.fromEntries(metricKeys.map((key: string, index: number) => [key, Number(record.metricValues?.[index]?.value || 0)]));
    if (id) result.set(id, {
      impressions: values.TOTAL_IMPRESSION_TOTAL || 0,
      views: values.LISTING_VIEWS_TOTAL || 0,
      transactions: values.TRANSACTION || 0,
      ctr: values.CLICK_THROUGH_RATE || 0,
      conversion: values.SALES_CONVERSION_RATE || 0,
    });
  }
  return result;
}

const xmlEscape = (value: string | number) => String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

async function tradingCall(callName: string, xml: string) {
  const token = await accessToken();
  const response = await fetch("https://api.ebay.com/ws/api.dll", {
    method: "POST", cache: "no-store",
    headers: { "X-EBAY-API-CALL-NAME": callName, "X-EBAY-API-SITEID": "0", "X-EBAY-API-COMPATIBILITY-LEVEL": "1423", "X-EBAY-API-IAF-TOKEN": token, "Content-Type": "text/xml" },
    body: xml,
  });
  const text = await response.text();
  if (!response.ok || !/<Ack>(Success|Warning)<\/Ack>/.test(text)) {
    const parsed: any = new XMLParser({ ignoreAttributes: false }).parse(text);
    const root = parsed?.[`${callName}Response`];
    const message = arr<any>(root?.Errors).map(x => x.LongMessage || x.ShortMessage).filter(Boolean).join("; ");
    if (/exceeded usage limit|call usage|call limit|GetAPIAccessRules/i.test(message)) {
      throw new Error("eBay's daily API call limit has been reached. eBay did not make this change. The exception remains open; retry after eBay resets the quota.");
    }
    throw new Error(message || `eBay ${callName} failed (${response.status})`);
  }
  const parsed: any = new XMLParser({ ignoreAttributes: false }).parse(text);
  return parsed?.[`${callName}Response`];
}

export async function getActiveListingCount() {
  const root: any = await tradingCall("GetMyeBaySelling", `<?xml version="1.0" encoding="utf-8"?>
    <GetMyeBaySellingRequest xmlns="urn:ebay:apis:eBLBaseComponents">
      <ActiveList>
        <Include>true</Include>
        <Pagination><EntriesPerPage>1</EntriesPerPage><PageNumber>1</PageNumber></Pagination>
      </ActiveList>
      <DetailLevel>ReturnSummary</DetailLevel>
    </GetMyeBaySellingRequest>`);
  return Number(root?.ActiveList?.PaginationResult?.TotalNumberOfEntries || 0);
}

export type EndedEbayListing = {
  ebay_listing_id: string;
  ebay_sku: string | null;
  title: string;
  condition_name: string | null;
  match_key: string | null;
  quantity_sold: number;
  ended_at: string | null;
};

export async function getRecentlyEndedListings(days = 90) {
  const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: true });
  const results: EndedEbayListing[] = [];
  const token = await accessToken();
  let page = 1, more = true;
  while (more && page <= 50) {
    const xml = `<?xml version="1.0" encoding="utf-8"?><GetMyeBaySellingRequest xmlns="urn:ebay:apis:eBLBaseComponents"><UnsoldList><Include>true</Include><DurationInDays>${Math.max(1,Math.min(90,days))}</DurationInDays><Pagination><EntriesPerPage>200</EntriesPerPage><PageNumber>${page}</PageNumber></Pagination></UnsoldList><DetailLevel>ReturnAll</DetailLevel></GetMyeBaySellingRequest>`;
    const response = await fetch("https://api.ebay.com/ws/api.dll", { method:"POST", cache:"no-store", headers:{
      "X-EBAY-API-CALL-NAME":"GetMyeBaySelling", "X-EBAY-API-SITEID":"0", "X-EBAY-API-COMPATIBILITY-LEVEL":"1423", "X-EBAY-API-IAF-TOKEN":token, "Content-Type":"text/xml",
    }, body:xml });
    const text=await response.text();
    const parsed:any=parser.parse(text)?.GetMyeBaySellingResponse;
    if(!response.ok||!["Success","Warning"].includes(parsed?.Ack)) throw new Error("Could not read recently ended eBay listings");
    for(const item of arr<any>(parsed?.UnsoldList?.ItemArray?.Item)){
      const title=String(item.Title||"Untitled listing");
      const condition=String(item.ConditionDisplayName||"")||null;
      results.push({
        ebay_listing_id:String(item.ItemID), ebay_sku:item.SKU?String(item.SKU):null, title,
        condition_name:condition, match_key:cardMatchKey({title,condition})||null,
        quantity_sold:Number(item.SellingStatus?.QuantitySold||0),
        ended_at:item.ListingDetails?.EndTime?String(item.ListingDetails.EndTime):null,
      });
    }
    const totalPages=Number(parsed?.UnsoldList?.PaginationResult?.TotalNumberOfPages||1);
    more=page<totalPages; page+=1;
  }
  return results;
}

export async function configureEbayWebhooks(callbackUrl: string) {
  if (!/^https:\/\//i.test(callbackUrl)) throw new Error("eBay webhook URL must use HTTPS");
  // eBay requires the seller's event subscriptions and the application's
  // delivery URL to be set in separate calls.
  await tradingCall("SetNotificationPreferences", `<?xml version="1.0" encoding="utf-8"?>
    <SetNotificationPreferencesRequest xmlns="urn:ebay:apis:eBLBaseComponents">
      <UserDeliveryPreferenceArray>
        <NotificationEnable><EventType>FixedPriceTransaction</EventType><EventEnable>Enable</EventEnable></NotificationEnable>
        <NotificationEnable><EventType>ItemListed</EventType><EventEnable>Enable</EventEnable></NotificationEnable>
        <NotificationEnable><EventType>ItemRevised</EventType><EventEnable>Enable</EventEnable></NotificationEnable>
        <NotificationEnable><EventType>ItemClosed</EventType><EventEnable>Enable</EventEnable></NotificationEnable>
      </UserDeliveryPreferenceArray>
    </SetNotificationPreferencesRequest>`);
  await tradingCall("SetNotificationPreferences", `<?xml version="1.0" encoding="utf-8"?>
    <SetNotificationPreferencesRequest xmlns="urn:ebay:apis:eBLBaseComponents">
      <ApplicationDeliveryPreferences>
        <ApplicationEnable>Enable</ApplicationEnable>
        <ApplicationURL>${xmlEscape(callbackUrl)}</ApplicationURL>
        <PayloadVersion>1423</PayloadVersion>
      </ApplicationDeliveryPreferences>
    </SetNotificationPreferencesRequest>`);
  return getEbayWebhookStatus(callbackUrl);
}

const xmlValue = (value:any) => String(value?.["#text"] ?? value ?? "");

export async function getEbayWebhookStatus(expectedUrl?:string) {
  const [application,user]=await Promise.all([
    tradingCall("GetNotificationPreferences",`<?xml version="1.0" encoding="utf-8"?><GetNotificationPreferencesRequest xmlns="urn:ebay:apis:eBLBaseComponents"><PreferenceLevel>Application</PreferenceLevel></GetNotificationPreferencesRequest>`),
    tradingCall("GetNotificationPreferences",`<?xml version="1.0" encoding="utf-8"?><GetNotificationPreferencesRequest xmlns="urn:ebay:apis:eBLBaseComponents"><PreferenceLevel>User</PreferenceLevel></GetNotificationPreferencesRequest>`),
  ]);
  const applicationUrl=xmlValue(application?.ApplicationDeliveryPreferences?.ApplicationURL);
  const applicationEnabled=xmlValue(application?.ApplicationDeliveryPreferences?.ApplicationEnable).toLowerCase()==="enable";
  const preferences=arr<any>(user?.UserDeliveryPreferenceArray?.NotificationEnable);
  const enabled=new Map(preferences.map((x:any)=>[xmlValue(x.EventType),xmlValue(x.EventEnable).toLowerCase()==="enable"]));
  const fixedPriceTransaction=enabled.get("FixedPriceTransaction")===true;
  const itemListed=enabled.get("ItemListed")===true;
  const itemRevised=enabled.get("ItemRevised")===true;
  const itemClosed=enabled.get("ItemClosed")===true;
  const urlMatches=!expectedUrl||applicationUrl.replace(/\/$/,"")===expectedUrl.replace(/\/$/,"");
  return {live:applicationEnabled&&urlMatches&&fixedPriceTransaction&&itemListed&&itemRevised&&itemClosed,applicationEnabled,applicationUrl,urlMatches,fixedPriceTransaction,itemListed,itemRevised,itemClosed};
}

export async function reviseListingQuantity(itemId: string, quantity: number) {
  if (!/^\d+$/.test(itemId) || !Number.isInteger(quantity) || quantity < 0) throw new Error("Invalid eBay quantity update");
  return tradingCall("ReviseInventoryStatus", `<?xml version="1.0" encoding="utf-8"?><ReviseInventoryStatusRequest xmlns="urn:ebay:apis:eBLBaseComponents"><InventoryStatus><ItemID>${xmlEscape(itemId)}</ItemID><Quantity>${quantity}</Quantity></InventoryStatus></ReviseInventoryStatusRequest>`);
}

export async function endListing(itemId: string) {
  if (!/^\d+$/.test(itemId)) throw new Error("Invalid eBay listing ID");
  return tradingCall("EndFixedPriceItem", `<?xml version="1.0" encoding="utf-8"?><EndFixedPriceItemRequest xmlns="urn:ebay:apis:eBLBaseComponents"><ItemID>${xmlEscape(itemId)}</ItemID><EndingReason>NotAvailable</EndingReason></EndFixedPriceItemRequest>`);
}

export async function getOpenOrders(token: string) {
  const fetchOrders = async (filterValue?: string) => {
    const rows: any[] = [];
    let offset = 0;
    for (let page = 0; page < 5; page += 1) {
      const filter = filterValue ? `&filter=${encodeURIComponent(filterValue)}` : "";
      const response = await fetch(`https://api.ebay.com/sell/fulfillment/v1/order?limit=200&offset=${offset}${filter}`, {
        cache: "no-store", headers: { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": process.env.EBAY_MARKETPLACE_ID || "EBAY_US" },
      });
      const body: any = await response.json();
      if (!response.ok) throw new Error(`eBay orders request failed: ${body.errors?.[0]?.message || response.status}`);
      const batch = body.orders || [];
      rows.push(...batch);
      offset += batch.length;
      if (!body.next || !batch.length) break;
    }
    return rows;
  };

  // Use a rolling recent window so eBay cannot reintroduce old orders whose
  // historical fulfillment flag was never corrected. Current sales are
  // captured immediately and their fulfillment state is filtered locally.
  const end = new Date();
  const start = new Date(end.getTime() - 36 * 60 * 60 * 1000);
  const orders = await fetchOrders(`creationdate:[${start.toISOString()}..${end.toISOString()}]`);
  return orders.filter((order: any) => {
    const status = String(order.orderFulfillmentStatus || "").toUpperCase();
    const canceled = String(order.cancelStatus?.cancelState || "").toUpperCase();
    return ["NOT_STARTED", "IN_PROGRESS"].includes(status) && !["CANCELED", "CANCELLED"].includes(canceled);
  });
}

export async function getRecentOrders(token: string, hours = 72) {
  const end = new Date();
  const start = new Date(end.getTime() - Math.max(1, Math.min(720, hours)) * 60 * 60 * 1000);
  const rows: any[] = [];
  let offset = 0;
  for (let page = 0; page < 10; page += 1) {
    const filter = encodeURIComponent(`creationdate:[${start.toISOString()}..${end.toISOString()}]`);
    const response = await fetch(`https://api.ebay.com/sell/fulfillment/v1/order?limit=200&offset=${offset}&filter=${filter}`, {
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": process.env.EBAY_MARKETPLACE_ID || "EBAY_US" },
    });
    const body: any = await response.json();
    if (!response.ok) throw new Error(`eBay recent orders request failed: ${body.errors?.[0]?.message || response.status}`);
    const batch = body.orders || [];
    rows.push(...batch);
    offset += batch.length;
    if (!body.next || !batch.length) break;
  }
  return rows.filter((order: any) => !["CANCELED", "CANCELLED"].includes(String(order.cancelStatus?.cancelState || "").toUpperCase()));
}

export async function getLiveListingQuantity(itemId: string) {
  if (!/^\d+$/.test(itemId)) throw new Error("Invalid eBay listing ID");
  try {
    const root: any = await tradingCall("GetItem", `<?xml version="1.0" encoding="utf-8"?><GetItemRequest xmlns="urn:ebay:apis:eBLBaseComponents"><ItemID>${xmlEscape(itemId)}</ItemID><DetailLevel>ReturnAll</DetailLevel></GetItemRequest>`);
    const item = root?.Item;
    return Math.max(0, Number(item?.Quantity || 0) - Number(item?.SellingStatus?.QuantitySold || 0));
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/ended|not found|invalid item/i.test(message)) return 0;
    throw error;
  }
}

export async function getOrder(token: string, orderId: string) {
  if (!orderId || orderId.length > 100) throw new Error("Invalid eBay order ID");
  const response = await fetch(`https://api.ebay.com/sell/fulfillment/v1/order/${encodeURIComponent(orderId)}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${token}`, "X-EBAY-C-MARKETPLACE-ID": process.env.EBAY_MARKETPLACE_ID || "EBAY_US" },
  });
  const body: any = await response.json();
  if (!response.ok) throw new Error(`eBay order ${orderId} request failed: ${body.errors?.[0]?.message || response.status}`);
  return body;
}

export async function getListingImage(itemId: string) {
  if (!/^\d+$/.test(itemId)) throw new Error("Invalid eBay listing ID");
  const token = await accessToken();
  const xml = `<?xml version="1.0" encoding="utf-8"?><GetItemRequest xmlns="urn:ebay:apis:eBLBaseComponents"><ItemID>${xmlEscape(itemId)}</ItemID><DetailLevel>ReturnAll</DetailLevel><IncludeItemSpecifics>false</IncludeItemSpecifics></GetItemRequest>`;
  const response = await fetch("https://api.ebay.com/ws/api.dll", {
    method: "POST", cache: "no-store",
    headers: {
      "X-EBAY-API-CALL-NAME": "GetItem", "X-EBAY-API-SITEID": "0",
      "X-EBAY-API-COMPATIBILITY-LEVEL": "1423", "X-EBAY-API-IAF-TOKEN": token,
      "Content-Type": "text/xml",
    }, body: xml,
  });
  const text = await response.text();
  const parsed: any = new XMLParser({ ignoreAttributes: false, parseTagValue: true }).parse(text)?.GetItemResponse;
  if (!response.ok || !["Success", "Warning"].includes(parsed?.Ack)) throw new Error("Could not load the eBay listing image");
  const image = bestEbayImage(parsed?.Item);
  if (!image) throw new Error("This eBay listing has no image");
  const host = new URL(image).hostname.toLowerCase();
  if (host !== "i.ebayimg.com" && !host.endsWith(".ebayimg.com")) throw new Error("Unexpected eBay image host");
  return image;
}

export async function getStrictLiveListingQuantity(itemId: string) {
 if (!/^\d+$/.test(itemId)) throw new Error("Invalid eBay listing ID");
 const root:any = await tradingCall("GetItem", `<?xml version="1.0" encoding="utf-8"?><GetItemRequest xmlns="urn:ebay:apis:eBLBaseComponents"><ItemID>${xmlEscape(itemId)}</ItemID><DetailLevel>ReturnAll</DetailLevel></GetItemRequest>`);
 const item=root?.Item;
 const total=Number(item?.Quantity),sold=Number(item?.SellingStatus?.QuantitySold);
 if(!item||!Number.isInteger(total)||!Number.isInteger(sold)||total<sold)throw new Error("eBay did not return a verified quantity");
 return total-sold;
}

export async function reviseListingSku(itemId:string,sku:string){
 if(!/^\d+$/.test(itemId)||!sku||sku.length>50)throw Error('Invalid eBay SKU update');
 return tradingCall('ReviseFixedPriceItem',`<?xml version="1.0" encoding="utf-8"?><ReviseFixedPriceItemRequest xmlns="urn:ebay:apis:eBLBaseComponents"><Item><ItemID>${xmlEscape(itemId)}</ItemID><SKU>${xmlEscape(sku)}</SKU></Item></ReviseFixedPriceItemRequest>`);
}
