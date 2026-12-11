-- Additive migration. Do not rerun schema.sql (it drops existing tables).
create table if not exists public.ai_inventory_runs (
 id uuid primary key default gen_random_uuid(), status text not null check(status in ('running','completed','failed')),
 started_at timestamptz not null default now(),completed_at timestamptz,summary jsonb,error_message text
);
create unique index if not exists ai_inventory_one_scan on public.ai_inventory_runs ((status)) where status='running';
create table if not exists public.ai_inventory_findings (
 id uuid primary key default gen_random_uuid(),run_id uuid not null references public.ai_inventory_runs(id),
 key text not null,kind text not null,listing_id uuid references public.marketplace_listings(id) on delete set null,title text not null,
 evidence jsonb not null,recommendation text not null,actionable boolean not null default false,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(),approved_at timestamptz,unique(run_id,key)
);
create table if not exists public.ai_inventory_corrections (
 id uuid primary key default gen_random_uuid(),finding_id uuid references public.ai_inventory_findings(id),
 correction text not null check(length(correction) between 1 and 2000),created_at timestamptz not null default now()
);
create table if not exists public.ai_inventory_chat_budget(day date primary key,calls integer not null default 0,last_call timestamptz);
alter table public.ai_inventory_runs enable row level security;
alter table public.ai_inventory_findings enable row level security;
alter table public.ai_inventory_corrections enable row level security;
alter table public.ai_inventory_chat_budget enable row level security;
create or replace function public.claim_ai_chat() returns void language plpgsql security definer set search_path=public as $$
declare b ai_inventory_chat_budget;
begin
 insert into ai_inventory_chat_budget(day) values(current_date) on conflict do nothing;
 select * into b from ai_inventory_chat_budget where day=current_date for update;
 if b.calls>=100 or b.last_call>now()-interval '5 seconds' then raise exception 'AI quota reached. Wait before asking again (100 calls per UTC day).';end if;
 update ai_inventory_chat_budget set calls=calls+1,last_call=now() where day=current_date;
end;$$;
create or replace function public.approve_ai_quantity(finding_id uuid,live_quantity integer) returns jsonb language plpgsql security definer set search_path=public as $$
declare f ai_inventory_findings; l marketplace_listings;
begin
 select * into f from ai_inventory_findings where id=finding_id for update;
 if not found or f.status<>'pending' or f.kind<>'quantity_mismatch' or not f.actionable or f.created_at<now()-interval '15 minutes' then raise exception 'Recommendation expired or already handled';end if;
 if not exists(select 1 from ai_inventory_runs where id=f.run_id and status='completed') then raise exception 'Scan is incomplete';end if;
 select * into l from marketplace_listings where id=f.listing_id for update;
 if not found or l.ebay_status<>'active' or l.ebay_listing_id<>f.evidence->>'ebayListingId' or l.ebay_quantity<>(f.evidence->>'appQuantity')::integer or l.updated_at<>(f.evidence->>'appUpdatedAt')::timestamptz or live_quantity is null or live_quantity<0 or live_quantity<>(f.evidence->>'ebayQuantity')::integer then raise exception 'Inventory changed; run a fresh scan';end if;
 update marketplace_listings set ebay_quantity=live_quantity,ebay_status=case when live_quantity>0 then 'active' else 'inactive' end,last_ebay_sync_at=now(),updated_at=now() where id=l.id;
 insert into inventory_events(listing_id,event_type,source,quantity_delta,details) values(l.id,'ai_quantity_approved','ai-inventory',live_quantity-l.ebay_quantity,jsonb_build_object('finding_id',f.id,'before',l.ebay_quantity,'after',live_quantity,'approved',true));
 update ai_inventory_findings set status='approved',approved_at=now() where id=f.id;
 return jsonb_build_object('before',l.ebay_quantity,'after',live_quantity);
end;$$;
revoke all on function public.approve_ai_quantity(uuid,integer) from public;
revoke all on function public.claim_ai_chat() from public;
grant execute on function public.approve_ai_quantity(uuid,integer) to service_role;
grant execute on function public.claim_ai_chat() to service_role;
