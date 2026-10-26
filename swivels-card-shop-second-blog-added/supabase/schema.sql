-- Run in a NEW standalone Supabase project for the public website.
create extension if not exists pgcrypto;
create table if not exists public.submissions (
 id uuid primary key default gen_random_uuid(), public_id text unique not null, type text not null check(type in('bulk','trade')), customer_name text not null, email text not null, paypal_email text, notes text, status text not null default 'Submitted', public_note text, estimated_payout numeric(10,2), common_qty int default 0, holo_qty int default 0, vex_qty int default 0, energy_qty int default 0, requested_product text, offered_items text, created_at timestamptz default now(), updated_at timestamptz default now()
);
alter table public.submissions enable row level security;
-- Admin-only direct table access. Public uses security-definer RPCs below.
create policy "admins can read" on public.submissions for select to authenticated using (true);
create policy "admins can update" on public.submissions for update to authenticated using (true) with check (true);
create or replace function public.next_public_id(prefix text) returns text language plpgsql security definer set search_path=public as $$
declare n bigint; begin select count(*)+1 into n from submissions; return prefix||'-'||lpad(n::text,6,'0'); end $$;
create or replace function public.create_bulk_submission(p_name text,p_email text,p_paypal_email text,p_notes text,p_common int,p_holo int,p_vex int,p_energy int) returns text language plpgsql security definer set search_path=public as $$
declare pid text; est numeric; begin pid:=next_public_id('SWB'); est:=round((p_common*15+p_holo*35+p_vex*350+p_energy*5)/1000.0,2); insert into submissions(public_id,type,customer_name,email,paypal_email,notes,estimated_payout,common_qty,holo_qty,vex_qty,energy_qty) values(pid,'bulk',p_name,lower(p_email),lower(p_paypal_email),p_notes,est,p_common,p_holo,p_vex,p_energy); return pid; end $$;
create or replace function public.create_trade_submission(p_name text,p_email text,p_product text,p_offer text,p_notes text) returns text language plpgsql security definer set search_path=public as $$
declare pid text; begin pid:=next_public_id('SWT'); insert into submissions(public_id,type,customer_name,email,requested_product,offered_items,notes) values(pid,'trade',p_name,lower(p_email),p_product,p_offer,p_notes); return pid; end $$;
create or replace function public.track_submission(p_public_id text,p_email text) returns table(public_id text,status text,public_note text,updated_at timestamptz) language sql security definer set search_path=public as $$ select s.public_id,s.status,s.public_note,s.updated_at from submissions s where s.public_id=upper(p_public_id) and s.email=lower(p_email) limit 1 $$;
grant execute on function public.create_bulk_submission(text,text,text,text,int,int,int,int) to anon,authenticated;
grant execute on function public.create_trade_submission(text,text,text,text,text) to anon,authenticated;
grant execute on function public.track_submission(text,text) to anon,authenticated;
