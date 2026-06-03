-- The shared walkthrough SELECT policy is evaluated during nested RLS checks,
-- including floor asset finalization. Do not call the arbitrary-user ownership
-- helper from that policy; it is intentionally not executable by authenticated
-- clients. Use a current-user helper that runs as a definer instead.
create or replace function private.current_user_has_active_walkthrough_share(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_walkthrough_id is not null
    and exists (
      select 1
      from public.walkthrough_shares shares
      join public.walkthroughs owner_walkthrough
        on owner_walkthrough.id = shares.walkthrough_id
       and owner_walkthrough.owner_id = shares.owner_id
       and owner_walkthrough.deleted_at is null
      where shares.walkthrough_id = p_walkthrough_id
        and shares.revoked_at is null
        and (
          shares.invitee_user_id = (select auth.uid())
          or lower(shares.invitee_email::text) = lower((select auth.jwt() ->> 'email'))
        )
    );
$$;

revoke all on function private.current_user_has_active_walkthrough_share(uuid)
  from public, anon;
grant execute on function private.current_user_has_active_walkthrough_share(uuid)
  to authenticated;

drop policy if exists walkthroughs_shared_select on public.walkthroughs;
create policy walkthroughs_shared_select on public.walkthroughs
  for select to authenticated
  using (private.current_user_has_active_walkthrough_share(id));
