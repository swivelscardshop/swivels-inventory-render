import { db } from './supabase';
import { scanAIInventory } from './ai-inventory';
const root=globalThis as typeof globalThis & {aiInventoryWorker?:boolean};
export function startAIInventoryWorker(){
 if(root.aiInventoryWorker)return;root.aiInventoryWorker=true;
 async function tick(){try{
  const runs=await db('ai_inventory_runs?select=status,started_at&order=started_at.desc&limit=1');
  if(runs[0]?.status==='running')return;
  if(runs[0]&&Date.now()-Date.parse(runs[0].started_at)<60*60*1000)return;
  await scanAIInventory();
 }catch(e){console.error('AI Inventory check failed',e instanceof Error?e.message:'Unknown error');}}
 setTimeout(tick,90000).unref();setInterval(tick,60*60000).unref();
}
