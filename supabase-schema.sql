-- TeamSlot — Supabase schema
-- Run this once in the Supabase SQL editor (Dashboard → SQL → New query).
--
-- Stores each user's entire schedule document as one JSONB row, secured so a
-- user can only read/write their own row (Row-Level Security).

create table if not exists public.schedules (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.schedules enable row level security;

-- Table-level privileges. RLS decides WHICH rows; these GRANTs decide whether the
-- role may touch the table at all. Without them PostgREST returns
-- "permission denied for table schedules" even with correct policies.
grant usage on schema public to authenticated, service_role;
grant all on table public.schedules to authenticated, service_role;

-- A user may select their own row.
drop policy if exists "own row - select" on public.schedules;
create policy "own row - select"
  on public.schedules for select
  using (auth.uid() = user_id);

-- A user may insert a row for themselves.
drop policy if exists "own row - insert" on public.schedules;
create policy "own row - insert"
  on public.schedules for insert
  with check (auth.uid() = user_id);

-- A user may update their own row.
drop policy if exists "own row - update" on public.schedules;
create policy "own row - update"
  on public.schedules for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- A user may delete their own row.
drop policy if exists "own row - delete" on public.schedules;
create policy "own row - delete"
  on public.schedules for delete
  using (auth.uid() = user_id);
