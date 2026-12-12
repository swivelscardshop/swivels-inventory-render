export function expandLocation(value:string):string[]{
 const parts=value.split(',').map(x=>x.trim());
 if(parts.length===1)return parts;
 const first=parts[0].match(/^(Box-[A-Za-z]+-)(\d+-\d+)$/i);
 if(!first)throw Error('Unrecognized combined storage location');
 return parts.map((p,i)=>{if(!i)return p;if(/^\d+-\d+$/.test(p))return first[1]+p;if(/^Box-[A-Za-z]+-\d+-\d+$/i.test(p))return p;throw Error('Unrecognized combined storage location');});
}
export function fifoLocations(rows:any[]){
 return rows.flatMap(s=>{const labels=expandLocation(String(s.location_label));const skus=expandLocation(String(s.sku));if(labels.length!==skus.length)throw Error('Combined SKU and location disagree');return labels.map((label,i)=>({...s,location_label:label,sku:skus[i],combined:labels.length>1}));}).sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at))||String(a.location_label).localeCompare(String(b.location_label),undefined,{numeric:true})||String(a.id).localeCompare(String(b.id)));
}
