import { timingSafeEqual } from 'node:crypto';
import { db } from '@/lib/supabase';
import { scanAIInventory, approveQuantity, explainAI } from '@/lib/ai-inventory';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export const maxDuration=300;
function authorized(request:Request){
 const expected=process.env.AI_INVENTORY_ADMIN_TOKEN||'',actual=(request.headers.get('authorization')||'').replace(/^Bearer /,'');
 return expected.length>=32&&Buffer.byteLength(actual)===Buffer.byteLength(expected)&&timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
export async function GET(request:Request){
 if(!authorized(request))return Response.json({error:'Enter the AI Inventory admin token. Configure a token of at least 32 characters on Render.'},{status:401});
 try{
 const runs=await db('ai_inventory_runs?select=*&order=started_at.desc&limit=10');
 const latest=runs.find((r:any)=>r.status==='completed');
 const findings=latest?await db(`ai_inventory_findings?select=*&run_id=eq.${latest.id}&order=actionable.desc,kind.asc&limit=1000`):[];
 return Response.json({runs,findings,aiEnabled:!!process.env.OPENAI_API_KEY});
 }catch(error){return failure(error);}
}
export async function POST(request:Request){
 if(!authorized(request))return Response.json({error:'Unauthorized'},{status:401});
 const origin=request.headers.get('origin');
 if(origin&&origin!==new URL(request.url).origin)return Response.json({error:'Invalid origin'},{status:403});
 try{
 const body:any=await request.json();
 if(body.action==='scan')return Response.json(await scanAIInventory());
 if(['approve','reject','correct','explain'].includes(body.action)&&body.id&&!/^[0-9a-f-]{36}$/i.test(body.id))throw new Error('Invalid recommendation ID');
 if(body.action==='approve')return Response.json({result:await approveQuantity(body.id)});
 if(body.action==='reject')return Response.json({result:await db(`ai_inventory_findings?id=eq.${encodeURIComponent(body.id)}&status=eq.pending`,{method:'PATCH',body:JSON.stringify({status:'rejected'})})});
 if(body.action==='correct'){
 const text=String(body.correction||'').trim();if(!text||text.length>2000)throw new Error('Correction must be 1–2000 characters');
 await db('ai_inventory_corrections',{method:'POST',body:JSON.stringify({finding_id:body.id||null,correction:text})});return Response.json({ok:true});
 }
 if(body.action==='chat'||body.action==='explain'){
 const text=String(body.message||'Explain this finding and recommend the next step.').trim();if(text.length>2000)throw new Error('Question is too long');
 // Durable shared quota bounds cost across Render processes, including failed calls.
 await db('rpc/claim_ai_chat',{method:'POST',body:'{}'});
 return Response.json(await explainAI(text,body.id));
 }
 return Response.json({error:'Unsupported action'},{status:400});
 }catch(error){return failure(error);}
}
function failure(error:unknown){return Response.json({error:error instanceof Error?error.message:'AI Inventory failed'},{status:409});}
