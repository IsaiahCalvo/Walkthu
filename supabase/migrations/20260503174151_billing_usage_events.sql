create table if not exists public.billing_usage_events (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  feature text not null,
  quantity integer not null check (quantity >= 0),
  unit text not null,
  source_id uuid,
  source_table text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists billing_usage_events_owner_feature_created_idx
  on public.billing_usage_events(owner_id, feature, created_at desc);

alter table public.billing_usage_events enable row level security;

drop policy if exists "billing_usage_events_select_own" on public.billing_usage_events;
create policy "billing_usage_events_select_own"
  on public.billing_usage_events
  for select
  to authenticated
  using (owner_id = auth.uid());

drop policy if exists "billing_usage_events_insert_own" on public.billing_usage_events;
create policy "billing_usage_events_insert_own"
  on public.billing_usage_events
  for insert
  to authenticated
  with check (owner_id = auth.uid());

revoke all on public.billing_usage_events from anon;
grant select on public.billing_usage_events to authenticated;
grant insert on public.billing_usage_events to authenticated;
