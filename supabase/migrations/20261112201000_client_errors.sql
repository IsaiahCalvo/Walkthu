-- Crash reports from the web app, the phone app and the server, modeled on
-- Survey's client_errors (Survey 20261021141000 / 20261022050000).
--
-- It holds no personal data: no user id, no email, no walkthrough names or
-- notes. Senders scrub messages before sending and report_client_error clips
-- every field again. Nobody can read the table through the API (no grants,
-- no select policies). Browsers and phones can only call report_client_error,
-- which caps the total rate so a flood cannot fill the table. The daily
-- summary (/api/internal/crash-summary) reads it with the server key and
-- deletes rows older than 30 days.

create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  occurred_at timestamptz,
  kind text not null,
  message text not null,
  stack text,
  route text,
  build text,
  platform text,
  browser text,
  repeats integer not null default 1,
  -- The sender's random id for this report, so a retry stores it once.
  report_id text unique
);

create index if not exists client_errors_received_at_idx
  on public.client_errors (received_at);

alter table public.client_errors enable row level security;
revoke all on table public.client_errors from public, anon, authenticated;
grant all on table public.client_errors to service_role;

create or replace function public.report_client_error(
  p_kind text,
  p_message text,
  p_stack text default null,
  p_route text default null,
  p_build text default null,
  p_platform text default null,
  p_browser text default null,
  p_occurred_at timestamptz default null,
  p_repeats integer default 1,
  p_report_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_kind is null
     or p_kind not in ('react', 'error', 'rejection', 'request', 'server') then
    return false;
  end if;
  -- Flood guard across all senders: at most 600 reports in any 10 minutes.
  if (
    select count(*) from public.client_errors
     where received_at > now() - interval '10 minutes'
  ) >= 600 then
    return false;
  end if;
  insert into public.client_errors (
    occurred_at, kind, message, stack, route, build, platform, browser,
    repeats, report_id
  )
  values (
    least(coalesce(p_occurred_at, now()), now()),
    p_kind,
    left(coalesce(nullif(p_message, ''), 'Unknown error'), 300),
    left(p_stack, 1500),
    left(p_route, 120),
    left(p_build, 64),
    left(p_platform, 24),
    left(p_browser, 32),
    greatest(1, least(coalesce(p_repeats, 1), 1000)),
    left(p_report_id, 40)
  )
  on conflict (report_id) do nothing;
  return true;
end;
$$;

revoke all on function public.report_client_error(
  text, text, text, text, text, text, text, timestamptz, integer, text
) from public;
grant execute on function public.report_client_error(
  text, text, text, text, text, text, text, timestamptz, integer, text
) to anon, authenticated, service_role;
