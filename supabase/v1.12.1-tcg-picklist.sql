-- Additive migration. Do not run schema.sql on an existing database.
create table if not exists tcg_picklists(id uuid primary key default gen_random_uuid(), orders text[] not null, rows jsonb not null default '[]', status text not null default 'processing', created_at timestamptz not null default now(), completed_at timestamptz);
create table if not exists tcg_picklist_orders(order_number text primary key, batch_id uuid not null references tcg_picklists(id));
alter table tcg_picklists enable row level security;
alter table tcg_picklist_orders enable row level security;
create or replace function tcg_claim(p_orders text[]) returns uuid language plpgsql as $$
declare b uuid; begin
 insert into tcg_picklists(orders) values(p_orders) returning id into b;
 insert into tcg_picklist_orders select unnest(p_orders),b;
 return b;
end $$;
create or replace function tcg_reserve(p_batch uuid,p_listing uuid,p_ids uuid[],p_expected integer,p_rows jsonb) returns void language plpgsql as $$
declare n integer; q integer; begin
 perform 1 from tcg_picklists where id=p_batch and status='processing' for update;
 if not found then raise exception 'Batch not processing'; end if;
 select ebay_quantity into q from marketplace_listings where id=p_listing and ebay_status='active' for update;
 if q is distinct from p_expected or q<cardinality(p_ids) then raise exception 'Listing quantity changed'; end if;
 update physical_skus set status='allocated',source_order_id='tcg:'||p_batch::text,updated_at=now() where id=any(p_ids) and listing_id=p_listing and status='available';
 get diagnostics n=row_count;
 if n<>cardinality(p_ids) then raise exception 'SKU availability changed'; end if;
 update tcg_picklists set rows=p_rows where id=p_batch;
end $$;
create or replace function tcg_confirm(p_batch uuid) returns void language plpgsql as $$
begin
 update tcg_picklists set status='completed',completed_at=now() where id=p_batch and status='ready';
 if not found then raise exception 'Batch not ready'; end if;
 update physical_skus set status='sold',updated_at=now() where source_order_id='tcg:'||p_batch::text and status='allocated';
end $$;
revoke all on function tcg_claim(text[]) from public,anon,authenticated;
revoke all on function tcg_reserve(uuid,uuid,uuid[],integer,jsonb) from public,anon,authenticated;
revoke all on function tcg_confirm(uuid) from public,anon,authenticated;
grant execute on function tcg_claim(text[]) to service_role;
grant execute on function tcg_reserve(uuid,uuid,uuid[],integer,jsonb) to service_role;
grant execute on function tcg_confirm(uuid) to service_role;
