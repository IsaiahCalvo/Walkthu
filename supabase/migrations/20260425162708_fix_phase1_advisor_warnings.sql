alter function app_private.set_updated_at() set search_path = '';

alter extension citext set schema extensions;

drop policy if exists walkthroughs_shared_select on public.walkthroughs;
create policy walkthroughs_shared_select on public.walkthroughs
  for select to authenticated
  using (
    exists (
      select 1
      from public.walkthrough_shares shares
      where shares.walkthrough_id = walkthroughs.id
        and shares.revoked_at is null
        and (
          shares.invitee_user_id = (select auth.uid())
          or lower(shares.invitee_email::text) = lower((select auth.jwt() ->> 'email'))
        )
    )
  );

drop policy if exists walkthrough_shares_invitee_select on public.walkthrough_shares;
create policy walkthrough_shares_invitee_select on public.walkthrough_shares
  for select to authenticated
  using (
    revoked_at is null
    and (
      invitee_user_id = (select auth.uid())
      or lower(invitee_email::text) = lower((select auth.jwt() ->> 'email'))
    )
  );
