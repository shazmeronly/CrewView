begin;
create table if not exists public.crewview_versions (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  slot text not null check (slot ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or slot in
    ('training','theme','calendar','display','times','mc')),
  revision integer not null check (revision > 0),
  change_id uuid not null,
  payload text check (octet_length(payload) <= 4000000),
  saved_at timestamptz not null default now(),
  primary key (owner_id,slot,revision),
  unique (owner_id,change_id)
);
alter table public.crewview_versions enable row level security;
revoke all on public.crewview_versions from public, anon, authenticated;
grant select, insert(owner_id,slot,revision,change_id,payload) on public.crewview_versions to authenticated;
drop policy if exists crewview_owner on public.crewview_versions;
create policy crewview_owner on public.crewview_versions for all to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create or replace view public.crewview_latest with (security_invoker = true) as
  select distinct on (owner_id,slot) owner_id,slot,revision,change_id,payload,saved_at
  from public.crewview_versions order by owner_id,slot,revision desc;
revoke all on public.crewview_latest from public, anon, authenticated;
grant select on public.crewview_latest to authenticated;
notify pgrst, 'reload schema';
commit;
