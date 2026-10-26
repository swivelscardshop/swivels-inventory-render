-- Run in Supabase SQL Editor for Swivels Card Shop v2.0.5.
-- Only the shop owner account below can create/edit/delete posts.
create table if not exists public.blog_posts (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(title) between 1 and 180),
 slug text unique,
 excerpt text not null default '' check (length(excerpt) <= 350),
 body text not null check (length(body) > 0),
 published boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.blog_posts enable row level security;
drop policy if exists "Public reads published posts" on public.blog_posts;
create policy "Public reads published posts" on public.blog_posts for select to anon using (published = true);
drop policy if exists "Owner reads all posts" on public.blog_posts;
create policy "Owner reads all posts" on public.blog_posts for select to authenticated using (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid);
drop policy if exists "Owner inserts posts" on public.blog_posts;
create policy "Owner inserts posts" on public.blog_posts for insert to authenticated with check (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid);
drop policy if exists "Owner updates posts" on public.blog_posts;
create policy "Owner updates posts" on public.blog_posts for update to authenticated using (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid) with check (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid);
drop policy if exists "Owner deletes posts" on public.blog_posts;
create policy "Owner deletes posts" on public.blog_posts for delete to authenticated using (auth.uid() = '5cb41baf-dde4-4b58-bfcb-20ee7ca12975'::uuid);
