-- LIFE IN SPACE cloud storage foundation
-- Run this once in Supabase Dashboard > SQL Editor.

create table if not exists public.life_records (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  world text not null check (world in ('past', 'future', 'void')),
  record_type text not null check (record_type in ('journal-entry', 'folder', 'file', 'planet-position')),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists life_records_user_world_idx
  on public.life_records (user_id, world);

alter table public.life_records enable row level security;

drop policy if exists "Users can read their own life records" on public.life_records;
create policy "Users can read their own life records"
  on public.life_records for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own life records" on public.life_records;
create policy "Users can insert their own life records"
  on public.life_records for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own life records" on public.life_records;
create policy "Users can update their own life records"
  on public.life_records for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own life records" on public.life_records;
create policy "Users can delete their own life records"
  on public.life_records for delete to authenticated
  using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('life-media', 'life-media', false, 52428800, array['image/*', 'video/*'])
on conflict (id) do nothing;

drop policy if exists "Users can view their own media" on storage.objects;
create policy "Users can view their own media"
  on storage.objects for select to authenticated
  using (bucket_id = 'life-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can upload their own media" on storage.objects;
create policy "Users can upload their own media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'life-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can update their own media" on storage.objects;
create policy "Users can update their own media"
  on storage.objects for update to authenticated
  using (bucket_id = 'life-media' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'life-media' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users can delete their own media" on storage.objects;
create policy "Users can delete their own media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'life-media' and (storage.foldername(name))[1] = auth.uid()::text);
