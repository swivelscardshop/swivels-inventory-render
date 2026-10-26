-- Run once in your EXISTING Swivels Public Website Supabase SQL editor.
-- No existing submissions are deleted.
alter table public.submissions add column if not exists verified_common_qty integer;
alter table public.submissions add column if not exists verified_holo_qty integer;
alter table public.submissions add column if not exists verified_vex_qty integer;
alter table public.submissions add column if not exists verified_energy_qty integer;
alter table public.submissions add column if not exists final_payout numeric(10,2);
alter table public.submissions add column if not exists payment_reference text;
-- Existing admin-only RLS policies must remain restricted to your admin UID.
-- IMPORTANT: The old schema.sql contains permissive authenticated policies; do not rerun it.
-- Restrict table access to the configured Swivels admin user:
drop policy if exists "admins can read" on public.submissions;
drop policy if exists "admins can update" on public.submissions;
drop policy if exists "Swivels admin can view submissions" on public.submissions;
drop policy if exists "Swivels admin can update submissions" on public.submissions;
drop policy if exists "Authenticated users can view submissions" on public.submissions;
drop policy if exists "Authenticated users can update submissions" on public.submissions;
create policy "Swivels admin can view submissions" on public.submissions for select to authenticated using (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid);
create policy "Swivels admin can update submissions" on public.submissions for update to authenticated using (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid) with check (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid);
