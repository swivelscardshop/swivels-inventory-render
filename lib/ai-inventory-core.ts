export type Finding = { key: string; kind: string; listing_id?: string; title: string; evidence: any; recommendation: string; actionable: boolean };
export function detectInventoryFindings(local: any[], live: any[], events: any[], excluded: Set<string> = new Set()) {
 const findings: Finding[] = [], remote = new Map(live.map(x => [String(x.ebay_listing_id), x]));
 const groups = new Map<string, any[]>();
 for (const row of local) {
  const current = remote.get(String(row.ebay_listing_id));
  // Absence from an active-list response is not proof of a zero quantity.
  if (!current) { findings.push({key:`absent:${row.id}`,kind:'verify_listing',listing_id:row.id,title:row.title,evidence:{appQuantity:row.ebay_quantity,ebayListingId:row.ebay_listing_id},recommendation:'Verify this listing directly on eBay. Do not assume it ended from its absence in this scan.',actionable:false}); continue; }
  if (!Number.isInteger(current.ebay_quantity) || current.ebay_quantity < 0) throw new Error('Invalid eBay quantity; scan rejected');
  if (row.ebay_quantity !== current.ebay_quantity) findings.push({key:`quantity:${row.id}`,kind:'quantity_mismatch',listing_id:row.id,title:row.title,evidence:{appQuantity:row.ebay_quantity,ebayQuantity:current.ebay_quantity,appUpdatedAt:row.updated_at,ebayListingId:row.ebay_listing_id},recommendation:`Update the app quantity from ${row.ebay_quantity} to ${current.ebay_quantity} after approval and a fresh eBay check. Keep all physical SKU records.`,actionable:true});
  const available = (row.physical_skus || []).filter((s:any)=>s.status==='available');
  const allocated = (row.physical_skus || []).filter((s:any)=>s.status==='allocated');
  if (available.length < current.ebay_quantity || available.some((s:any)=>!s.sku?.trim()||!s.location_label?.trim())) findings.push({key:`sku:${row.id}`,kind:'missing_location',listing_id:row.id,title:row.title,evidence:{ebayQuantity:current.ebay_quantity,availableLocations:available.length,allocatedLocations:allocated.length},recommendation:'Inspect the bins and pending CSV intake. Allocated cards are reserved for orders. Never invent locations or reduce eBay quantity from this finding.',actionable:false});
  if (row.match_key) groups.set(row.match_key,[...(groups.get(row.match_key)||[]),row]);
 }
 const ids = new Set(local.map(x=>String(x.ebay_listing_id)));
 for(const row of live) if(!ids.has(String(row.ebay_listing_id))) findings.push({key:`import:${row.ebay_listing_id}`,kind:'missing_app_listing',title:row.title,evidence:{ebayListingId:row.ebay_listing_id,ebayQuantity:row.ebay_quantity},recommendation:'Review the existing catalog import to add this listing and verify its physical locations.',actionable:false});
 for(const [key,rows] of groups) if(rows.length>1 && !excluded.has(`duplicate-ignore:${rows.map(x=>String(x.ebay_listing_id)).sort().join('-')}`)) findings.push({key:`duplicate:${key}`,kind:'duplicate_candidate',title:rows[0].title,evidence:{listingIds:rows.map(x=>x.ebay_listing_id),matchKey:key},recommendation:'Review these candidates in Duplicate Center. Preserve language, finish, condition, reprint and parallel distinctions. No automatic merge.',actionable:false});
 for(const event of events) if(event.status==='failed'||(['pending','processing'].includes(event.status)&&Date.now()-Date.parse(event.received_at)>10*60000)) findings.push({key:`event:${event.id}`,kind:'webhook_problem',title:`${event.source}: ${event.event_type}`,evidence:{eventId:event.id,status:event.status,attempts:event.attempts,error:event.error_message},recommendation:'Review the event error and worker heartbeat in Operations Center. The existing worker handles retries; this agent does not replay events.',actionable:false});
 return findings;
}
