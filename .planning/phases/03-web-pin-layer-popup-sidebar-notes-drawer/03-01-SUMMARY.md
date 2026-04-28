---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "01"
subsystem: database-schema
tags: [supabase, migration, postgres, rpc, types, schema]
dependency_graph:
  requires: []
  provides:
    - "public.nodes.page_index/x_pct/y_pct columns"
    - "public.create_node_with_auto_name RPC"
    - "media_assets.kind CHECK extended to include 'audio'"
    - "nodes_walkthrough_page_idx partial index"
    - "MediaKind union extended to include 'audio'"
  affects:
    - plans: [03-02, 03-03, 03-04, 03-05, 03-06, 03-07, 03-08, 03-09]
      reason: "All Phase 3 plans unblocked once nodes has page_index/x_pct/y_pct and the RPC exists"
tech_stack:
  added: []
  patterns:
    - "drop constraint if exists + add constraint idiom for CHECK changes (from Phase 2 precedent)"
    - "SECURITY INVOKER + pinned search_path for RPC (supabase-postgres-best-practices)"
    - "Partial index (where deleted_at is null) for soft-delete tables"
key_files:
  created:
    - supabase/migrations/20260428101257_phase3_node_coord_shape_and_audio_kind.sql
  modified:
    - packages/shared/src/types.ts
decisions:
  - "Migration uses supabase migration new to generate timestamp (not hand-typed)"
  - "Backfill uses safe CASE normalization: values >1 treated as percentages, <=1 as fractions"
  - "Legacy x/y columns kept (NOT NULL dropped only); CONC-04 owns Phase 6 cleanup"
  - "SECURITY INVOKER chosen (not DEFINER) so nodes_owner_all RLS policy still scopes inserts"
  - "count + insert in one PL/pgSQL block (no explicit transaction needed — PL/pgSQL is implicit)"
metrics:
  duration_seconds: 126
  completed_date: "2026-04-28"
  tasks_completed: 3
  tasks_total: 3
  files_created: 1
  files_modified: 1
status: DONE
---

# Phase 3 Plan 01: Schema Migration — Node Coord Shape & Audio Kind Summary

**One-liner:** Phase 3 Postgres migration adds `page_index/x_pct/y_pct` to `nodes`, creates `create_node_with_auto_name` RPC with walkthrough-wide auto-numbering, extends `media_assets.kind` CHECK to `'photo'|'video'|'audio'`, and mirrors the change in the shared `MediaKind` TypeScript union. Migration applied to the linked Supabase project and verified.

## Objective

Land the Phase 3 schema migration and the matching shared-types update so downstream Phase 3 plans (03-02 through 03-09) can ship Server Actions, persist tap-to-place coordinates across multi-page PDFs, and store per-pin audio uploads. This plan owns BOTH waivers acknowledged by the user during discuss-phase (D-43 / 03-CONTEXT.md `<waivers>` 2026-04-27): coord-shape migration AND `media_assets.kind` extension.

## Status

**DONE.** All three tasks complete. Migration applied to the linked Supabase project on 2026-04-28; all four verification queries returned the expected results.

## What Shipped

### Migration file: `supabase/migrations/20260428101257_phase3_node_coord_shape_and_audio_kind.sql`

Six DDL chunks in order:

1. `ALTER TABLE public.nodes ADD COLUMN IF NOT EXISTS page_index/x_pct/y_pct` (NOT NULL, default 0)
2. `UPDATE public.nodes` backfill from legacy `x`/`y` with CASE normalization (values >1 treated as percentages, <=1 as fractions; both clamped to [0, 1])
3. `ALTER COLUMN x DROP NOT NULL` / `ALTER COLUMN y DROP NOT NULL` (columns retained for Phase 6 CONC-04)
4. `DROP CONSTRAINT IF EXISTS media_assets_kind_check` + `ADD CONSTRAINT` with `'photo','video','audio'`
5. `CREATE OR REPLACE FUNCTION public.create_node_with_auto_name(...)` — SECURITY INVOKER, pinned `search_path = public, pg_temp`, GRANT execute to `authenticated`
6. `CREATE INDEX IF NOT EXISTS nodes_walkthrough_page_idx ON public.nodes(walkthrough_id, page_index) WHERE deleted_at IS NULL`

Header cites both Phase 3 schema waivers (D-01 coord shape; D-27 audio kind), both approved 2026-04-27.

### Type extension: `packages/shared/src/types.ts` line 62

```
Before: export type MediaKind = "photo" | "video";
After:  export type MediaKind = "photo" | "video" | "audio";
```

`tsc --noEmit` on `packages/shared` exits 0.

## Tasks Completed

| # | Name | Commit | Files |
|---|------|--------|-------|
| 1 | Create Phase 3 schema migration | `85eaf83` | `supabase/migrations/20260428101257_phase3_node_coord_shape_and_audio_kind.sql` |
| 2 | Extend MediaKind union | `5a51141` | `packages/shared/src/types.ts` |
| 3 | Apply migration via `supabase db push --linked` | (user-run; not a code commit) | (live linked Supabase DB) |

## Verification Evidence (Task 3, 2026-04-28)

User ran `supabase db push --linked` successfully against the linked project. All four verification queries returned the expected results:

**1. nodes coord-shape columns present:**
- `page_index integer NO`
- `x_pct numeric NO`
- `y_pct numeric NO`

**2. media_assets.kind CHECK extended:**
- `CHECK ((kind = ANY (ARRAY['photo'::text, 'video'::text, 'audio'::text])))`

**3. RPC `create_node_with_auto_name` exists:**
- 1 row in `pg_proc` with `proname = 'create_node_with_auto_name'`

**4. Index `nodes_walkthrough_page_idx` exists:**
- 1 row in `pg_indexes` with `indexname = 'nodes_walkthrough_page_idx'`

## Decisions Made

- **Migration timestamp generated by `supabase migration new`** (not hand-typed) per supabase skill guidance.
- **Backfill uses safe CASE normalization** so legacy data in either fraction or percent shape converts cleanly without manual inspection.
- **Legacy `x` / `y` columns kept**, NOT NULL dropped only — CONC-04 (Phase 6) owns the final cleanup. Avoids a destructive change in Phase 3.
- **`SECURITY INVOKER` chosen for the RPC** (not DEFINER) so the existing `nodes_owner_all` RLS policy still scopes inserts to `auth.uid()`. Matches supabase-postgres-best-practices guidance.
- **count + insert in one PL/pgSQL block** — PL/pgSQL bodies are implicitly transactional, so no explicit `BEGIN`/`COMMIT` is needed. Single round-trip from the client.
- **Partial index `WHERE deleted_at IS NULL`** keeps the count() in the RPC fast at scale and avoids indexing soft-deleted rows. Mitigates T-03-01-05.

## Deviations from Plan

None — plan executed exactly as written.

## Known Stubs

None. This plan is schema-only; no UI components or data-binding stubs were introduced.

## Threat Flags

No new network endpoints, auth paths, file access patterns, or schema changes beyond those covered by the plan's `<threat_model>` were introduced. The `create_node_with_auto_name` RPC is covered by T-03-01-01 through T-03-01-06 in the plan's threat register, all mitigated or accepted as documented.

## Self-Check: PASSED

- File `supabase/migrations/20260428101257_phase3_node_coord_shape_and_audio_kind.sql` exists.
- File `packages/shared/src/types.ts` modified (MediaKind line confirmed).
- Commit `85eaf83` exists in `git log`.
- Commit `5a51141` exists in `git log`.
- Live DB schema verified by user-run queries (evidence above).

## Unblocks

Plans 03-02 through 03-09 are now unblocked:
- 03-02 can install TipTap + Floating UI and run Phase 2 sweeps.
- 03-03 can write Server Actions that call `create_node_with_auto_name` and write `page_index/x_pct/y_pct`.
- 03-04 can render pin overlays using `page_index/x_pct/y_pct` directly.
- 03-08 can upload per-pin audio assets via `media_assets` rows with `kind = 'audio'`.
