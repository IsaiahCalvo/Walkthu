drop policy if exists "billing_usage_events_select_own" on public.billing_usage_events;
create policy "billing_usage_events_select_own"
  on public.billing_usage_events
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "billing_usage_events_insert_own" on public.billing_usage_events;
create policy "billing_usage_events_insert_own"
  on public.billing_usage_events
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));
