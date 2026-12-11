import { timingSafeEqual } from 'node:crypto';
import { db,dbAll } from '@/lib/supabase';
import { parsePull,matches } from '@/lib/tcg-pull';
import { getStrictLiveListingQuantity,reviseListingQuantity,endListing } from '@/lib/ebay';
import { manaPoolSyncEnabled,setManaPoolInventory,manaPoolVariantPriceKey } from '@/lib/manapool';
export const dynamic='force-dynamic'; export const maxDuration=300;
function auth(r:Request){const a=Buffer.from(r.headers.get('authorization')||''),b=Buffer.from('Bearer '+(process.env.AI_INVENTORY_ADMIN_TOKEN||''));return b.length>=39&&a.length===b.length&&timingSafeEqual(a,b);}
const patch=(id:string,body:any)=>db(`tcg_picklists?id=eq.${id}`,{method:'PATCH',body:JSON.stringify(body)});
const rpc=(name:string,body:any)=>db('rpc/'+name,{method:'POST',body:JSON.stringify(body)});
const fail=(e:unknown)=>Response.json({error:e instanceof Error?e.message:String(e)},{status:409});
export async function GET(r:Request){if(!auth(r))return Response.json({error:'Unauthorized'},{status:401});try{return Response.json(await db('tcg_picklists?select=*&order=created_at.desc&limit=50'));}catch(e){return fail(e);}}
export async function POST(r:Request){if(!auth(r))return Response.json({error:'Unauthorized'},{status:401});try{const raw:unknown=await r.json();if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid request');const body=raw as Record<string,unknown>;if(body.action==='confirm'){if(typeof body.id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.id))throw Error('Invalid batch');await rpc('tcg_confirm',{p_batch:body.id});return Response.json({ok:true});}
if(body.action!=='upload'||typeof body.csv!=='string'||body.csv.length>1000000)throw Error('Invalid CSV');const {cards,orders}=parsePull(body.csv);
const listings=await dbAll('marketplace_listings?select=*,physical_skus(id,sku,location_label,status)&ebay_status=eq.active&order=id.asc');
const batch=await rpc('tcg_claim',{p_orders:orders});const rows:any[]=[];const groups=new Map<string,{listing:any,cards:any[],qty:number}>();
for(const c of cards){const found=listings.filter(l=>matches(c,l));if(found.length!==1){rows.push({...c,status:'review',message:found.length?'Multiple exact listings':'No verified exact listing'});continue;}const l=found[0];const g=groups.get(l.id)||{listing:l,cards:[],qty:0};g.cards.push(c);g.qty+=c.qty;groups.set(l.id,g);}
await patch(batch,{rows});
for(const g of groups.values()){const l=g.listing;const locs=(l.physical_skus||[]).filter((s:any)=>s.status==='available').sort((a:any,b:any)=>String(a.location_label).localeCompare(String(b.location_label),undefined,{numeric:true}));const start=rows.length;let reserved=false;try{
if(locs.length<g.qty||Number(l.ebay_quantity)<g.qty)throw Error('Insufficient verified stock');
if(l.game==='magic'&&(!manaPoolSyncEnabled()||!l.scryfall_id||!l.language_id||!l.finish_id||!l.condition_id))throw Error('Mana Pool mapping or live sync unavailable');
if(l.game==='magic'&&listings.filter(x=>x.game==='magic'&&x.scryfall_id&&manaPoolVariantPriceKey(x)===manaPoolVariantPriceKey(l)).length!==1)throw Error('Duplicate Mana Pool variant');
const live=await getStrictLiveListingQuantity(String(l.ebay_listing_id));if(live!==Number(l.ebay_quantity))throw Error('Live eBay quantity differs; synchronize first');const target=live-g.qty;
let offset=0;for(const c of g.cards){const selected=locs.slice(offset,offset+c.qty);offset+=c.qty;for(const s of selected)rows.push({...c,qty:1,sku:s.sku,location:s.location_label,status:'reserved',ebay:'pending',manapool:l.game==='magic'?'pending':'N/A'});}
await rpc('tcg_reserve',{p_batch:batch,p_listing:l.id,p_ids:locs.slice(0,g.qty).map((s:any)=>s.id),p_expected:live,p_rows:rows});reserved=true;
if(await getStrictLiveListingQuantity(String(l.ebay_listing_id))!==live)throw Error('Live quantity changed after reservation; manual reconciliation required');
if(target===0)await endListing(String(l.ebay_listing_id));else await reviseListingQuantity(String(l.ebay_listing_id),target);
for(const row of rows.slice(start))row.ebay='updated';await patch(batch,{rows});
await db(`marketplace_listings?id=eq.${l.id}`,{method:'PATCH',body:JSON.stringify({ebay_quantity:target,ebay_status:target?'active':'inactive',updated_at:new Date().toISOString()})});
if(l.game==='magic'){await setManaPoolInventory([{scryfall_id:l.scryfall_id,language_id:l.language_id,finish_id:l.finish_id,condition_id:l.condition_id,price_cents:null,quantity:target,custom_external_id:String(l.ebay_listing_id)}]);for(const row of rows.slice(start))row.manapool='updated';await db(`marketplace_listings?id=eq.${l.id}`,{method:'PATCH',body:JSON.stringify({manapool_quantity:target,last_manapool_sync_at:new Date().toISOString()})});}
for(const row of rows.slice(start))row.status='matched';
}catch(e){const message=e instanceof Error?e.message:String(e);if(!reserved){rows.splice(start);for(const c of g.cards)rows.push({...c,status:'review',message});}else for(const row of rows.slice(start)){row.status='sync error';row.message=message;}}
await patch(batch,{rows});}
await patch(batch,{rows,status:rows.some(x=>x.status==='sync error')?'review':'ready'});return Response.json({id:batch});
}catch(e){return fail(e);}}
