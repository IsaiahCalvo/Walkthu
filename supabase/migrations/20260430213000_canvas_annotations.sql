-- VIEW-08 / DRAW-01..03 — Floor-plan canvas pen + highlighter annotations.
--
-- Each row is one stroke captured directly on the PDF / image canvas at the
-- per-page level. Strokes are stored as JSONB so we can carry shape + style
-- (color, opacity, widthPx) inline with the points array — different strokes
-- on the same page can have different colors without a normalized table.
--
-- Coordinates use the same canonical (xPct, yPct) percent-of-page math as
-- public.nodes (Phase 1 / Plan 03-03). A stroke's `stroke.points` is an
-- ordered Array<{ xPct: number, yPct: number }> in [0..1]; the renderer
-- fans them out to SVG path `d` at draw time using the wrapper's pixel size.
--
-- Soft-delete via `deleted_at` matches the SyncableEntity convention used by
-- nodes / notes / media_assets so an offline-sync layer (Phase 5) can replay
-- inserts and tombstones uniformly.
--
-- IDEMPOTENT: a parallel-track agent landed an identical schema at
-- 20260430203000 against the same remote DB before this file landed locally
-- (`supabase migration list` showed that timestamp as Remote-only). All
-- statements use `if not exists` / drop-then-create so re-applying is safe.

create table if not exists public.annotations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  floor_id uuid references public.floors(id) on delete cascade,
  page_index int not null,
  kind text not null check (kind in ('pen', 'highlighter')),
  -- Stroke shape: { points: [{xPct, yPct}, ...], color, opacity, widthPx }.
  -- Color + opacity bundled inline so per-stroke style is preserved.
  stroke jsonb not null,
  client_id uuid not null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists annotations_walkthrough_page_idx
  on public.annotations (walkthrough_id, page_index)
  where deleted_at is null;

alter table public.annotations enable row level security;

-- Owner-scoped policies — match the perf-rewritten policy shape used by the
-- 20260430200000_rls_perf_rewrite.sql migration: subquery `(select auth.uid())`
-- so the function evaluates once per query, not once per row.
drop policy if exists annotations_owner_select on public.annotations;
create policy annotations_owner_select on public.annotations
  for select using (owner_id = (select auth.uid()));

drop policy if exists annotations_owner_insert on public.annotations;
create policy annotations_owner_insert on public.annotations
  for insert with check (owner_id = (select auth.uid()));

drop policy if exists annotations_owner_update on public.annotations;
create policy annotations_owner_update on public.annotations
  for update using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
