-- CONC-04: Coordinate-convention backfill + version-column backfill.
--
-- Two ops, both idempotent and defensively guarded so this migration can
-- run on branches where Track B's audio_lifecycle migration has or has not
-- landed:
--
--   1. version backfill: any row on a versioned table whose `version` is
--      somehow null gets set to 1. Phase 1 schema declared
--      `version int not null default 1`, so under normal flow there are no
--      nulls — but the backfill is the explicit safety net required by
--      requirement CONC-04.
--
--   2. legacy (50, 50) zero-out: nodes pinned at the old fixed placeholder
--      coordinate (from before Phase 1's pageIndex/xPct/yPct convention)
--      get soft-deleted. Phase 03's migration decoupled x/y from xPct/yPct
--      but left the legacy x/y columns intact for this cleanup.
--
-- All work runs inside DO blocks with information_schema guards so missing
-- columns or missing tables do not abort the migration.

-- ============================================================
-- 1. Version backfill across known versioned tables.
-- ============================================================
do $$
declare
  t text;
  candidates text[] := array[
    'walkthroughs',
    'nodes',
    'notes',
    'media_assets',
    'audio_recordings',
    'audio_ranges'
  ];
begin
  foreach t in array candidates loop
    if exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = t
        and column_name = 'version'
    ) then
      execute format(
        'update public.%I set version = 1 where version is null',
        t
      );
    end if;
  end loop;
end
$$;

-- ============================================================
-- 2. Legacy (50, 50) placeholder zero-out on public.nodes.
--
-- Wrapped in a guard in case x or y was already dropped on this branch
-- (Phase 03 left them; a hypothetical future cleanup might remove them).
-- The WHERE clause is null-defensive — Phase 03 dropped NOT NULL on x/y,
-- so bare `x = 50` is no longer guaranteed to short-circuit.
-- ============================================================
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'nodes'
      and column_name = 'x'
  ) and exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'nodes'
      and column_name = 'y'
  ) then
    update public.nodes
    set deleted_at = now()
    where deleted_at is null
      and x is not null
      and y is not null
      and x = 50
      and y = 50;
  end if;
end
$$;
