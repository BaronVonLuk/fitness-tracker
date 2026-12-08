-- Fitness Tracker sync schema. Paste this whole file into Supabase → SQL Editor → New query → Run.
-- Safe to run more than once.

-- One table holds every record from the app (sessions, goals, goal logs, exercises, templates, notes).
create table if not exists public.records (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  store      text    not null,
  id         text    not null,
  data       jsonb   not null,
  updated_at bigint  not null,           -- device time of the last edit (ms); newest edit wins
  deleted    boolean not null default false,
  synced_at  timestamptz not null default now(),  -- server time; devices pull everything after their last pull
  primary key (user_id, store, id)
);

create index if not exists records_user_synced on public.records (user_id, synced_at);

-- Newer Supabase projects don't grant table access to signed-in users automatically.
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.records to authenticated;

-- Only you can see and change your own rows.
alter table public.records enable row level security;

drop policy if exists "own rows" on public.records;
create policy "own rows" on public.records
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Push: insert or update many rows, but never overwrite a newer edit with an older one.
create or replace function public.sync_push(rows jsonb)
returns integer
language plpgsql
security invoker
as $$
declare
  n integer;
begin
  insert into public.records (user_id, store, id, data, updated_at, deleted, synced_at)
  select auth.uid(), r->>'store', r->>'id', r->'data', (r->>'updated_at')::bigint,
         coalesce((r->>'deleted')::boolean, false), clock_timestamp()
  from jsonb_array_elements(rows) as r
  on conflict (user_id, store, id) do update
    set data = excluded.data,
        updated_at = excluded.updated_at,
        deleted = excluded.deleted,
        synced_at = clock_timestamp()
    where public.records.updated_at < excluded.updated_at;
  get diagnostics n = row_count;
  return n;
end;
$$;

grant execute on function public.sync_push(jsonb) to authenticated;
