-- CONC-02: RLS performance rewrite for shared-walkthrough policies.
--
-- Background: Supabase advisor flagged `walkthroughs_shared_select` and
-- `walkthrough_shares_invitee_select` with auth_rls_initplan warnings because
-- bare auth.uid() / auth.jwt() calls in a policy expression are re-evaluated
-- per row. Wrapping each call in (select ...) forces Postgres to evaluate
-- once per query (the planner caches the scalar result) and yields
-- substantially better plans on tables with many rows.
--
-- Earlier migrations (20260425162708, 20260425162838) already wrapped these
-- calls. This migration re-asserts the wrapped form (idempotent drop+create)
-- as the canonical Phase 6 baseline AND adds a covering composite index for
-- the lookup pattern used inside walkthroughs_shared_select's EXISTS clause:
--   shares.walkthrough_id = walkthroughs.id
--   AND shares.invitee_user_id = (select auth.uid())
--   AND shares.revoked_at IS NULL
-- The order (walkthrough_id, invitee_user_id) matches the access path: the
-- planner first narrows by walkthrough_id (set by the outer table's row),
-- then probes by invitee_user_id (the per-query auth.uid scalar).

-- ============================================================
-- 1. Re-create RLS policies with auth.* wrapped in (select ...)
-- ============================================================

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
          or lower(shares.invitee_email::text) = lower((select (auth.jwt() ->> 'email')))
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
      or lower(invitee_email::text) = lower((select (auth.jwt() ->> 'email')))
    )
  );

-- ============================================================
-- 2. Composite covering index for the share-lookup hot path.
-- (walkthrough_id, invitee_user_id) — outer-table id first, then auth scalar.
-- Partial on revoked_at IS NULL keeps the index small (most shares stay
-- live; revoked rows are dead weight for this lookup).
-- ============================================================
create index if not exists walkthrough_shares_lookup_idx
  on public.walkthrough_shares (walkthrough_id, invitee_user_id)
  where revoked_at is null;
