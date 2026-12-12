'use client';
import {useEffect,useState} from 'react';
import {FileUp,Store,Check,AlertTriangle} from 'lucide-react';
type Row={name:string;set:string;number:string;condition:string;qty:number;location?:string;sku?:string;status:string;message?:string;ebay?:string;manapool?:string;sourceIndex?:number};
type Batch={id:string;created_at:string;status:string;orders:string[];rows:Row[]};
async function call(body?:Record<string,unknown>):Promise<unknown>{
 const r=await fetch('/api/tcg-picklist',{method:body?'POST':'GET',credentials:'same-origin',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const data:unknown=await r.json();
 if(!r.ok)throw Error(data&&typeof data==='object'&&'error' in data?String(data.error):'Request failed');return data;
}
export default function TcgPicklist(){
 const [history,setHistory]=useState<Batch[]>([]),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const batch=history.find(x=>x.id===selected);
 const rows=[...(batch?.rows||[])].sort((a,b)=>(a.sourceIndex??0)-(b.sourceIndex??0));
 async function run(body?:Record<string,unknown>){setBusy(true);setError('');setNotice('');try{
 const result=body?await call(body):null;const h=await call();if(!Array.isArray(h))throw Error('Invalid picklist history response');setHistory(h);
 if(result&&typeof result==='object'&&'reopened' in result&&result.reopened===true)setNotice('Existing picklist reopened. No inventory deducted. Use Retry Unmatched Cards to process unresolved cards.');
 const id=result&&typeof result==='object'&&'id' in result&&typeof result.id==='string'?result.id:'';setSelected(old=>id||old||h[0]?.id||'');
 }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
 useEffect(()=>{void run();},[]);
 const total=rows.reduce((s,r)=>s+r.qty,0),matched=rows.filter(r=>['matched','located'].includes(r.status)).reduce((s,r)=>s+r.qty,0);
 return <div className="stack"><div className="intro"><div><h2>TCGplayer Picklist</h2><p>Upload a new TCGplayer pull sheet. Inventory updates only when you confirm picking. Cards appear in CSV order.</p></div></div>
 <label className="upload"><FileUp/><b>{busy?'Processing picklist…':'Choose TCGplayer CSV'}</b><small>New orders locate cards without changing inventory. Previously imported orders reopen their saved picklist.</small><input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(f){try{await run({action:'upload',csv:await f.text()});}catch(err){setError(String(err));}}}}/></label>
 {notice&&<section className="panel" role="status">{notice}</section>}
 {error&&<div className="warning" role="alert"><AlertTriangle/><div><b>Picklist error</b><p>{error}</p></div></div>}
 {history.length>0&&<section className="panel"><label>Picklist history <select value={selected} onChange={e=>setSelected(e.target.value)}>{history.map(x=><option key={x.id} value={x.id}>{new Date(x.created_at).toLocaleString()} — {x.status}</option>)}</select></label></section>}
 {batch&&<><div className="metrics intake-metrics">{[[total,'Total cards'],[matched,'Matched'],[total-matched,'Review required']].map(([n,t])=><article key={t}><Store/><div><small>{t}</small><b>{n}</b></div></article>)}</div>
 <section className="panel"><h3>Pull sheet</h3><p className="bodycopy">Orders: {batch.orders.join(' | ')}</p>{rows.some(r=>r.sourceIndex===undefined)&&<p className="bodycopy">Older import: original CSV order may not be available.</p>}
 <div className="tablebox"><table><thead><tr><th>Card</th><th>Qty</th><th>Marketplace status</th><th style={{textAlign:'right'}}>Location / SKU</th></tr></thead><tbody>{rows.map((r,i)=><tr key={i}><td><strong>{r.name}</strong><br/><small>{r.set} · #{r.number} · {r.condition}</small></td><td style={{fontWeight:700}}>{r.qty}</td><td>{r.status}<br/><small>{r.message||`eBay: ${r.ebay} · Mana Pool: ${r.manapool}`}</small></td><td style={{textAlign:'right',fontWeight:700}}>{r.location||'Not matched'}<br/><small>{r.sku}</small></td></tr>)}</tbody></table></div>
 <div className="intake-actions">{rows.some(r=>['review','located'].includes(r.status))&&rows.every(r=>['review','matched','located'].includes(r.status))&&['ready','review'].includes(batch.status)&&<button type="button" className="primary" disabled={busy} onClick={()=>run({action:'retry',id:batch.id})}>Refresh Card Locations</button>}<button className="primary" disabled={busy||batch.status!=='ready'||rows.some(r=>!['matched','located'].includes(r.status))} onClick={()=>run({action:'confirm',id:batch.id})}><Check/>{batch.status==='completed'?'Picking completed':'Confirm Picking Completed'}</button></div>{batch.status==='review'&&<p>Resolve unmatched cards or reconcile failed marketplace updates before completing.</p>}</section></>}
 </div>;
}
