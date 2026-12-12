import { parse } from 'csv-parse/sync';
export const norm=(v:unknown)=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export const numberKey=(v:unknown)=>String(v??'').trim().toLowerCase().split('/')[0].replace(/^0+(?=\d)/,'');
export const nameKey=(v:unknown)=>norm(String(v??'').replace(/\s*\(\d+\)\s*$/,''));
export function condition(v:unknown){return norm(v).replace(/\b(non foil|foil|reverse holo|holofoil|etched|holo|ungraded)\b/g,'').trim().replace(/\s+/g,' ').replace(/^(nm|near mint or better)$/,'near mint').replace(/^(lp|light play)$/,'lightly played').replace(/^(mp|moderate play|moderately play)$/,'moderately played').replace(/^(hp|heavy play)$/,'heavily played');}
export function finish(v:unknown){const s=norm(v);return /reverse/.test(s)?'reverse':/etched/.test(s)?'etched':/non foil|non holo|normal|regular|standard/.test(s)?'normal':/foil|holo/.test(s)?'foil':'';}
export function parsePull(csv:string){const rows:any[]=parse(csv,{bom:true,columns:true,skip_empty_lines:true,trim:true});const orders:string[]=[];const cards:any[]=[];for(const r of rows){if(r['Product Line']==='Orders Contained in Pull Sheet:'){orders.push(...String(r['Product Name']).split('|').map(x=>x.trim()).filter(Boolean));continue;}const game=norm(r['Product Line']);const qty=Number(r.Quantity);if(!['magic','pokemon'].includes(game)||!r['Product Name']||!r.Set||!r.Condition||!Number.isSafeInteger(qty)||qty<1||qty>1000)throw Error('Invalid or unsupported pull sheet row');cards.push({game,name:r['Product Name'],number:r.Number??'',set:r.Set,condition:r.Condition,qty});}if(!cards.length||!orders.length||new Set(orders).size!==orders.length||orders.some(x=>! /^[a-z0-9-]{5,100}$/i.test(x)))throw Error('Pull sheet must contain cards and unique order numbers');return {cards,orders};}
export function matches(c:any,l:any){
 const f=finish(c.condition)||'normal';
 const lf=finish(l.finish)||(l.finish_id==='NF'?'normal':l.finish_id==='FO'?'foil':l.finish_id==='EF'?'etched':'');
 const lang=norm(l.language)||norm(l.language_id);
 if(c.game!==l.game || (lang&&!['english','en'].includes(lang)) || (lf&&f!==lf))return false;
 const cn=condition(c.condition), lc=condition(l.condition_name);
 if(lc&&cn!==lc)return false;
 const suffix=String(c.name).match(/\s*\((\d+)\)\s*$/);
 const requestedNumber=numberKey(c.number)||numberKey(suffix?.[1]);
 if(suffix&&numberKey(suffix[1])!==requestedNumber)return false;
 if(requestedNumber&&numberKey(l.card_number)&&requestedNumber!==numberKey(l.card_number))return false;
 const structured=nameKey(c.name)===nameKey(l.card_name)&&norm(c.set)===norm(l.set_name)&&(!requestedNumber||requestedNumber===numberKey(l.card_number))&&cn===lc&&f===lf&&['english','en'].includes(lang);
 if(structured)return true;
 // Card Uploader titles use name, collector number, optional finish, set, game, condition.
 // Compare the entire normalized title, not substrings. Unknown variants remain review-only.
 const title=norm(l.title); const game=c.game==='magic'?['magic the gathering tcg','magic the gathering','mtg']:['pokemon tcg','pokemon'];
 const finishes=f==='normal'?['','non foil','normal','non holo']:f==='foil'?['foil','holo','holofoil']:f==='reverse'?['reverse holo','reverse holofoil']:['etched foil','foil etched','etched'];
 const conditions=cn==='near mint'?['near mint','nm']:cn==='lightly played'?['lightly played','light play','lp']:cn==='moderately played'?['moderately played','moderate play','mp']:cn==='heavily played'?['heavily played','heavy play','hp']:[cn];
 const nums=requestedNumber?[String(c.number||requestedNumber),requestedNumber]:[''];
 // A numberless pull-sheet row can match a title with an optional numeric collector number.
 // The route still requires exactly one matching active listing before allocating stock.
 if(!requestedNumber){const prefix=nameKey(c.name)+' ';if(title.startsWith(prefix)){const candidate=title.slice(prefix.length).match(/^([0-9]+[a-z]?) /);if(candidate)nums.push(candidate[1]);}}
 const names=[nameKey(c.name)];
 if(suffix) names.push(norm(c.name));
 // A numeric name suffix is allowed only when it agrees with the collector number.
 if(/^\d+$/.test(numberKey(c.number))) { for(let width=2;width<=5;width++) names.push(norm(`${nameKey(c.name)} (${numberKey(c.number).padStart(width,'0')})`)); }
 for(const name of names)for(const n of nums)for(const ft of finishes)for(const g of game)for(const co of conditions)for(const language of ['', 'english']){
  if(title===norm([name,n,ft,c.set,g,language,co].join(' ')))return true;
 }
 return false;
}
