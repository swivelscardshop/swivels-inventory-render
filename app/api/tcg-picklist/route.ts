import { db,dbAll } from '@/lib/supabase';
import { fifoLocations } from '@/lib/tcg-locations';
import { parsePull,matches } from '@/lib/tcg-pull';
import { getStrictLiveListingQuantity,reviseListingQuantity,endListing,reviseListingSku } from '@/lib/ebay';
import { manaPoolSyncEnabled,setManaPoolInventory,manaPoolVariantPriceKey } from '@/lib/manapool';
export const dynamic='force-dynamic'; export const maxDuration=300;
const patch=(id:string,body:any)=>db(`tcg_picklists?id=eq.${id}`,{method:'PATCH',body:JSON.stringify(body)});
const rpc=(name:string,body:any)=>db('rpc/'+name,{method:'POST',body:JSON.stringify(body)});
const fail=(e:unknown)=>Response.json({error:e instanceof Error?e.message:String(e)},{status:409});
export async function GET(){try{return Response.json(await db('tcg_picklists?select=*&order=created_at.desc&limit=50'));}catch(e){return fail(e);}}
export async function POST(r:Request){try{const raw:unknown=await r.json();if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Invalid request');const body=raw as Record<string,unknown>;let cards:any[], orders:string[], batch:string, rows:any[]=[];
const confirming=body.action==='confirm';
if(body.action==='retry'||confirming){
 if(typeof body.id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.id))throw Error('Invalid batch');
 const old=(await db(`tcg_picklists?id=eq.${body.id}&select=*`))?.[0];
 if(!old||!['ready','review'].includes(old.status)||!old.rows?.length)throw Error('Batch cannot be safely processed');
 if(confirming&&old.rows.some((x:any)=>!['located','matched'].includes(x.status)))throw Error('Resolve unmatched cards first');
 if(!confirming&&(!old.rows.some((x:any)=>['review','located'].includes(x.status))||old.rows.some((x:any)=>!['review','located','matched'].includes(x.status))))throw Error('Batch cannot be safely retried');
 cards=old.rows.filter((x:any)=>confirming?x.status==='located':x.status!=='matched'); rows=old.rows.filter((x:any)=>x.status==='matched'); orders=old.orders; batch=old.id;
 const claimed=await db(`tcg_picklists?id=eq.${batch}&status=eq.${old.status}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status:'processing'})});
 if(!claimed?.length)throw Error('Batch already processing');
}else{
 if(body.action!=='upload'||typeof body.csv!=='string'||body.csv.length>1000000)throw Error('Invalid CSV');
 ({cards,orders}=parsePull(body.csv));
 // An identical order set reopens its existing batch without changing stock.
 // Partial overlaps must never be treated as new sales.
 const existing=await dbAll(`tcg_picklist_orders?select=order_number,batch_id&order=order_number.asc&order_number=in.(${orders.map(encodeURIComponent).join(',')})`);
 if(existing.length){
  const ids=new Set(existing.map(x=>x.batch_id));
  if(existing.length===orders.length&&ids.size===1){
   const id=existing[0].batch_id;
   const previous=(await db(`tcg_picklists?id=eq.${id}&select=id,orders,status`))?.[0];
   if(previous&&previous.orders.length===orders.length&&orders.every(x=>previous.orders.includes(x)))return Response.json({id,reopened:true});
  }
  throw Error('This pull sheet overlaps previously imported orders. Open the existing picklist or export only new orders. No inventory was changed.');
 }
 try{batch=await rpc('tcg_claim',{p_orders:orders});}catch(e){if(String(e).includes('23505'))throw Error('These orders were just imported. Refresh picklist history and open the existing batch. No additional inventory was deducted.');throw e;}
}
const listings=await dbAll('marketplace_listings?select=*,physical_skus(id,sku,location_label,status,created_at)&ebay_status=eq.active&order=id.asc');
const groups=new Map<string,{listing:any,cards:any[],qty:number}>();
for(const [sourceIndex,card] of cards.entries()){const c={...card,sourceIndex:card.sourceIndex??sourceIndex};const found=listings.filter(l=>matches(c,l));if(found.length!==1){rows.push({...c,status:'review',message:found.length?'Multiple exact listings':'No verified exact listing'});continue;}const l=found[0];const g=groups.get(l.id)||{listing:l,cards:[],qty:0};g.cards.push(c);g.qty+=c.qty;groups.set(l.id,g);}
if(confirming&&rows.some(x=>x.status==='review')){await patch(batch,{rows:[...rows,...Array.from(groups.values()).flatMap(g=>g.cards.map(c=>({...c,status:'review',message:'Recheck inventory before confirmation'})))],status:'review'});throw Error('Inventory match changed; retry before confirming');}
await patch(batch,{rows});
for(const g of groups.values()){const l=g.listing;let locs:any[]=[];const start=rows.length;let reserved=false;try{
locs=fifoLocations((l.physical_skus||[]).filter((s:any)=>s.status==='available'));
if(new Set(locs.map(s=>s.sku)).size!==locs.length)throw Error('Duplicate physical locations; reconcile inventory first');
if(locs.some(s=>s.combined)&&locs.length!==Number(l.ebay_quantity))throw Error('Combined locations do not agree with inventory quantity');
if(locs.length<g.qty||Number(l.ebay_quantity)<g.qty)throw Error('Insufficient verified stock');
if(confirming){let offset=0;for(const c of g.cards){const selected=locs.slice(offset,offset+c.qty);offset+=c.qty;if(c.sku!==selected.map((x:any)=>x.sku).join(', '))throw Error('Storage locations changed; retry and verify picked cards');}}
if(!confirming){let offset=0;for(const c of g.cards){const selected=locs.slice(offset,offset+c.qty);offset+=c.qty;rows.push({...c,location:selected.map((x:any)=>x.location_label).join(', '),sku:selected.map((x:any)=>x.sku).join(', '),status:'located',message:'Awaiting picking confirmation'});}await patch(batch,{rows});continue;}

if(locs.some(s=>s.combined)){await rpc('tcg_expand_locations',{p_listing:l.id,p_expected:Number(l.ebay_quantity),p_locations:locs.map(s=>({id:s.id,sku:s.sku,location_label:s.location_label,combined:s.combined}))});const fresh=await dbAll(`physical_skus?select=id,sku,location_label,status,created_at&listing_id=eq.${l.id}&status=eq.available&order=id.asc`);locs=fifoLocations(fresh);}
if(l.game==='magic'&&(!manaPoolSyncEnabled()||!l.scryfall_id||!l.language_id||!l.finish_id||!l.condition_id))throw Error('Mana Pool mapping or live sync unavailable');
if(l.game==='magic'&&listings.filter(x=>x.game==='magic'&&x.scryfall_id&&manaPoolVariantPriceKey(x)===manaPoolVariantPriceKey(l)).length!==1)throw Error('Duplicate Mana Pool variant');
const live=await getStrictLiveListingQuantity(String(l.ebay_listing_id));if(live!==Number(l.ebay_quantity))throw Error('Live eBay quantity differs; synchronize first');const target=live-g.qty;
let offset=0;for(const c of g.cards){const selected=locs.slice(offset,offset+c.qty);offset+=c.qty;for(const s of selected)rows.push({...c,qty:1,sku:s.sku,location:s.location_label,status:'reserved',message:undefined,ebay:'pending',manapool:l.game==='magic'?'pending':'N/A'});}
await rpc('tcg_reserve',{p_batch:batch,p_listing:l.id,p_ids:locs.slice(0,g.qty).map((s:any)=>s.id),p_expected:live,p_rows:rows});reserved=true;
if(await getStrictLiveListingQuantity(String(l.ebay_listing_id))!==live)throw Error('Live quantity changed after reservation; manual reconciliation required');
if(target===0)await endListing(String(l.ebay_listing_id));else {await reviseListingQuantity(String(l.ebay_listing_id),target);if(locs.slice(0,g.qty).some(s=>s.sku===l.ebay_sku)||String(l.ebay_sku||'').includes(','))await reviseListingSku(String(l.ebay_listing_id),locs[g.qty].sku);}
for(const row of rows.slice(start))row.ebay='updated';await patch(batch,{rows});
await db(`marketplace_listings?id=eq.${l.id}`,{method:'PATCH',body:JSON.stringify({ebay_quantity:target,...(target&&(locs.slice(0,g.qty).some(s=>s.sku===l.ebay_sku)||String(l.ebay_sku||'').includes(','))?{ebay_sku:locs[g.qty].sku}:{}),ebay_status:target?'active':'inactive',updated_at:new Date().toISOString()})});
if(l.game==='magic'){await setManaPoolInventory([{scryfall_id:l.scryfall_id,language_id:l.language_id,finish_id:l.finish_id,condition_id:l.condition_id,price_cents:null,quantity:target,custom_external_id:String(l.ebay_listing_id)}]);for(const row of rows.slice(start))row.manapool='updated';await db(`marketplace_listings?id=eq.${l.id}`,{method:'PATCH',body:JSON.stringify({manapool_quantity:target,last_manapool_sync_at:new Date().toISOString()})});}
for(const row of rows.slice(start))row.status='matched';
}catch(e){const message=e instanceof Error?e.message:String(e);if(!reserved){rows.splice(start);let offset=0;for(const c of g.cards){const selected=locs.slice(offset,offset+c.qty);offset+=c.qty;rows.push({...c,status:'review',message,location:selected.map((s:any)=>s.location_label).join(', ')||l.ebay_sku||undefined});}}else for(const row of rows.slice(start)){row.status='sync error';row.message=message;}}
await patch(batch,{rows});}
rows.sort((a,b)=>a.sourceIndex-b.sourceIndex);await patch(batch,{rows,status:rows.some(x=>!['matched','located'].includes(x.status))?'review':'ready'});if(confirming&&rows.every(x=>x.status==='matched'))await rpc('tcg_confirm',{p_batch:batch});return Response.json({id:batch});
}catch(e){return fail(e);}}
