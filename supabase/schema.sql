-- Emballage To Go Library — database schema
-- One shared team account signs in with the team password; only signed-in users can read or write.

create table if not exists public.clients (
  id          text primary key,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- explicit grants (the project does not grant API access to new tables automatically)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
revoke all on public.clients from anon;

alter table public.clients enable row level security;

drop policy if exists "team can read clients"   on public.clients;
drop policy if exists "team can insert clients" on public.clients;
drop policy if exists "team can update clients" on public.clients;
drop policy if exists "team can delete clients" on public.clients;
create policy "team can read clients"   on public.clients for select to authenticated using (true);
create policy "team can insert clients" on public.clients for insert to authenticated with check (true);
create policy "team can update clients" on public.clients for update to authenticated using (true) with check (true);
create policy "team can delete clients" on public.clients for delete to authenticated using (true);

-- live updates between team members
do $$ begin
  alter publication supabase_realtime add table public.clients;
exception when duplicate_object then null; end $$;

-- files bucket (cliché images, AI/PDF/DXF files, logos).
-- Files are served by unguessable random paths; only the team can upload, change or delete them.
insert into storage.buckets (id, name, public, file_size_limit)
values ('files', 'files', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists "team can upload files" on storage.objects;
drop policy if exists "team can update files" on storage.objects;
drop policy if exists "team can delete files" on storage.objects;
create policy "team can upload files" on storage.objects for insert to authenticated with check (bucket_id = 'files');
create policy "team can update files" on storage.objects for update to authenticated using (bucket_id = 'files');
create policy "team can delete files" on storage.objects for delete to authenticated using (bucket_id = 'files');
