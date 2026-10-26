import{createClient}from'@supabase/supabase-js';
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase=url&&key?createClient(url,key):null;
export const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n||0);
export const rates={common:15,holo:35,vex:350,energy:5};
export function estimate(q){return Object.entries(rates).reduce((s,[k,r])=>s+(Number(String(q[k]||0).replace(/,/g,''))/1000)*r,0)}
