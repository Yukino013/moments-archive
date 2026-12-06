-- Run this once in the Supabase SQL Editor for your project.
create table if not exists public.moments_archives (
  user_id uuid primary key references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.moments_archives enable row level security;
drop policy if exists "Read own moments archive" on public.moments_archives;
drop policy if exists "Insert own moments archive" on public.moments_archives;
drop policy if exists "Update own moments archive" on public.moments_archives;
create policy "Read own moments archive" on public.moments_archives for select to authenticated using (auth.uid() = user_id);
create policy "Insert own moments archive" on public.moments_archives for insert to authenticated with check (auth.uid() = user_id);
create policy "Update own moments archive" on public.moments_archives for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('moments-media', 'moments-media', false)
on conflict (id) do nothing;

drop policy if exists "Read own moment files" on storage.objects;
drop policy if exists "Upload own moment files" on storage.objects;
drop policy if exists "Delete own moment files" on storage.objects;
create policy "Read own moment files" on storage.objects for select to authenticated
  using (bucket_id = 'moments-media' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Upload own moment files" on storage.objects for insert to authenticated
  with check (bucket_id = 'moments-media' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Delete own moment files" on storage.objects for delete to authenticated
  using (bucket_id = 'moments-media' and (storage.foldername(name))[1] = (select auth.uid()::text));
