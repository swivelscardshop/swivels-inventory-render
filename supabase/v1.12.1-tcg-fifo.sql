-- Additive migration for combined physical locations. Existing sold rows are retained.
create or replace function tcg_expand_locations(p_listing uuid,p_expected integer,p_locations jsonb) returns void language plpgsql as $$
declare q integer; r record; oldrow physical_skus%rowtype; n integer;
begin
 select ebay_quantity into q from marketplace_listings where id=p_listing and ebay_status='active' for update;
 if q is distinct from p_expected or jsonb_array_length(p_locations)<>q then raise exception 'Quantity changed'; end if;
 for r in select distinct (x->>'id')::uuid as id from jsonb_array_elements(p_locations) x where (x->>'combined')::boolean loop
  select * into oldrow from physical_skus where id=r.id and listing_id=p_listing and status='available' for update;
  if not found or position(',' in oldrow.sku)=0 then raise exception 'Combined location changed'; end if;
  update physical_skus set status='removed',updated_at=now() where id=r.id;
  insert into physical_skus(listing_id,sku,location_label,status,source,created_at,updated_at)
  select p_listing,x->>'sku',x->>'location_label','available',oldrow.source,oldrow.created_at,now() from jsonb_array_elements(p_locations) x where (x->>'id')::uuid=r.id;
 end loop;
 select count(*) into n from physical_skus where listing_id=p_listing and status='available';
 if n<>q then raise exception 'Physical quantity changed'; end if;
end $$;
revoke all on function tcg_expand_locations(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function tcg_expand_locations(uuid,integer,jsonb) to service_role;
