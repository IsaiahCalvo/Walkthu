create table if not exists public.billing_plan_requirements (
  plan text primary key,
  minimum_seats integer not null default 1 check (minimum_seats >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.billing_plan_requirements (plan, minimum_seats)
values
  ('free', 1),
  ('pro', 1),
  ('enterprise', 3),
  ('developer', 1)
on conflict (plan) do update
set
  minimum_seats = excluded.minimum_seats,
  updated_at = now();

alter table public.billing_plan_requirements enable row level security;

drop policy if exists "billing_plan_requirements_public_read" on public.billing_plan_requirements;
create policy "billing_plan_requirements_public_read"
  on public.billing_plan_requirements
  for select
  to authenticated
  using (true);

revoke all on public.billing_plan_requirements from anon;
grant select on public.billing_plan_requirements to authenticated;
