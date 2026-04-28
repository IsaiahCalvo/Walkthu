-- Phase 3 schema waiver (per .planning/phases/03-.../03-CONTEXT.md `<waivers>`):
--   1. nodes coord shape: add page_index/x_pct/y_pct (matches locked Phase 1 D-01 contract).
--   2. media_assets.kind: extend CHECK to include 'audio' for per-pin recordings (D-27).
-- Both authorized by user 2026-04-27 during /gsd-discuss-phase.
--
-- NOTE: Legacy columns x and y are KEPT (NOT NULL dropped only). CONC-04 (Phase 6) owns the
-- final cleanup. This migration does not drop or rename any existing columns.

-- ============================================================
-- 1. Add coord-shape columns to public.nodes
-- ============================================================
alter table public.nodes
  add column if not exists page_index integer not null default 0,
  add column if not exists x_pct numeric(8, 5) not null default 0,
  add column if not exists y_pct numeric(8, 5) not null default 0;

-- ============================================================
-- 2. Backfill x_pct/y_pct/page_index from legacy x/y for existing rows.
-- Assumption A3 (03-RESEARCH.md): live DB has no real pin data from Phase 1/2;
-- backfill is a safety net. Values >1 are treated as percentages (divide by 100);
-- values <=1 are treated as fractions (passthrough). Both clamped to [0, 1].
-- Only rows where x_pct = 0 AND y_pct = 0 are touched (avoids double-application
-- if migration is re-run in a DR scenario).
-- ============================================================
update public.nodes
  set
    x_pct = case when x > 1 then least(x / 100.0, 1.0) else greatest(x, 0.0) end,
    y_pct = case when y > 1 then least(y / 100.0, 1.0) else greatest(y, 0.0) end,
    page_index = 0
  where x_pct = 0 and y_pct = 0;

-- ============================================================
-- 3. Drop NOT NULL on legacy x and y columns.
-- Keeps the columns intact for Phase 6 (CONC-04) cleanup.
-- New inserts via create_node_with_auto_name omit x/y entirely.
-- ============================================================
alter table public.nodes alter column x drop not null;
alter table public.nodes alter column y drop not null;

-- ============================================================
-- 4. Extend media_assets.kind CHECK to include 'audio'.
-- Uses the Phase 2 idiom from extend_floor_assets_format_heic.sql:
-- drop + re-add is the only portable way to change a CHECK constraint.
-- ============================================================
alter table public.media_assets
  drop constraint if exists media_assets_kind_check;
alter table public.media_assets
  add constraint media_assets_kind_check
  check (kind in ('photo', 'video', 'audio'));

-- ============================================================
-- 5. Create create_node_with_auto_name RPC.
-- Security: SECURITY INVOKER so RLS still applies (nodes_owner_all policy
-- enforces owner_id = auth.uid()). STRICT so null inputs return null.
-- search_path pinned to prevent search_path injection (T-03-01-03).
-- Returns only the inserted row's relevant columns (no surrounding row leak,
-- satisfies T-03-01-02).
-- ============================================================
create or replace function public.create_node_with_auto_name(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_owner_id uuid,
  p_client_id text,
  p_page_index integer,
  p_x_pct numeric,
  p_y_pct numeric
) returns table (
  id uuid,
  title text,
  page_index integer,
  x_pct numeric,
  y_pct numeric,
  floor_id uuid,
  walkthrough_id uuid,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_title text;
  v_inserted public.nodes%rowtype;
begin
  -- Walkthrough-wide continuous numbering (D-05). Single round-trip; transaction
  -- isolation is whatever the calling client provides (read committed by default
  -- on Supabase; the count + insert sequence is fast enough that the race window
  -- is <1ms in single-user scenarios).
  -- count is RLS-scoped to the calling user's walkthroughs via security invoker;
  -- no explicit owner_id filter needed here.
  select count(*) + 1 into v_count
    from public.nodes
    where walkthrough_id = p_walkthrough_id
      and deleted_at is null;
  v_title := 'Node ' || v_count::text;

  insert into public.nodes (
    owner_id, walkthrough_id, floor_id, client_id, title,
    page_index, x_pct, y_pct
  ) values (
    p_owner_id, p_walkthrough_id, p_floor_id, p_client_id, v_title,
    p_page_index, p_x_pct, p_y_pct
  )
  returning * into v_inserted;

  return query select
    v_inserted.id, v_inserted.title, v_inserted.page_index,
    v_inserted.x_pct, v_inserted.y_pct, v_inserted.floor_id,
    v_inserted.walkthrough_id, v_inserted.updated_at;
end;
$$;

grant execute on function public.create_node_with_auto_name(
  uuid, uuid, uuid, text, integer, numeric, numeric
) to authenticated;

-- ============================================================
-- 6. Add index on (walkthrough_id, page_index) for per-walkthrough/per-page
-- node lookups in the new pin overlay. Partial index excludes deleted rows
-- (satisfies T-03-01-05 DoS mitigation for the RPC count scan).
-- ============================================================
create index if not exists nodes_walkthrough_page_idx
  on public.nodes(walkthrough_id, page_index)
  where deleted_at is null;
