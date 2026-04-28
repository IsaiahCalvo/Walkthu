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
  tasks_completed: 2
  tasks_total: 3
  files_created: 1
  files_modified: 1
status: AWAITING_HUMAN_ACTION
---

# Phase 3 Plan 01: Schema Migration — Node Coord Shape & Audio Kind Summary

**One-liner:** Phase 3 Postgres migration adds `page_index/x_pct/y_pct` to `nodes`, creates `create_node_with_auto_name` RPC with walkthrough-wide auto-numbering, extends `media_assets.kind` CHECK to `'photo'|'video'|'audio'`, and mirrors the change in the shared `MediaKind` TypeScript union.

## Status

**PAUSED at Task 3 (human-action checkpoint).** Tasks 1 and 2 are committed. Task 3 (`supabase db push --linked`) requires the user to run the command interactively.

## Tasks Completed

| # | Name | Commit | Files |
|---|------|--------|-------|
| 1 | Create Phase 3 schema migration | `85eaf83` | `supabase/migrations/20260428101257_phase3_node_coord_shape_and_audio_kind.sql` |
| 2 | Extend MediaKind union | `5a51141` | `packages/shared/src/types.ts` |

## Tasks Pending (awaiting human)

| # | Name | Blocker |
|---|------|---------|
| 3 | Apply migration via `supabase db push --linked` | Requires user's interactive terminal auth |

## Migration File Contents

`supabase/migrations/20260428101257_phase3_node_coord_shape_and_audio_kind.sql` contains six DDL chunks in order:

1. `ALTER TABLE public.nodes ADD COLUMN IF NOT EXISTS page_index/x_pct/y_pct` (NOT NULL, default 0)
2. `UPDATE public.nodes` backfill from legacy `x`/`y` with CASE normalization
3. `ALTER COLUMN x DROP NOT NULL` / `ALTER COLUMN y DROP NOT NULL` (columns retained for Phase 6)
4. `DROP CONSTRAINT IF EXISTS media_assets_kind_check` + `ADD CONSTRAINT` with `'photo','video','audio'`
5. `CREATE OR REPLACE FUNCTION public.create_node_with_auto_name(...)` — SECURITY INVOKER, pinned search_path, GRANT to authenticated
6. `CREATE INDEX IF NOT EXISTS nodes_walkthrough_page_idx ON public.nodes(walkthrough_id, page_index) WHERE deleted_at IS NULL`

Header cites both Phase 3 schema waivers (D-01 coord shape; D-27 audio kind), both approved 2026-04-27.

## Type Change

`packages/shared/src/types.ts` line 62:
```
Before: export type MediaKind = "photo" | "video";
After:  export type MediaKind = "photo" | "video" | "audio";
```

`pnpm tsc --noEmit` on `packages/shared` exits 0.

## Deviations from Plan

None — plan executed exactly as written for Tasks 1 and 2.

## Known Stubs

None. This plan is schema-only; no UI components or data-binding stubs were introduced.

## Threat Flags

No new network endpoints, auth paths, file access patterns, or schema changes beyond those covered by the plan's `<threat_model>` were introduced. The `create_node_with_auto_name` RPC is covered by T-03-01-01 through T-03-01-06 in the plan's threat register.

## Self-Check

**Pending** — will be completed by the continuation agent after `supabase db push --linked` succeeds.

## What Happens Next

After `supabase db push --linked` succeeds, the continuation agent should:
1. Run the four verification queries from Task 3's `<how-to-verify>` section.
2. Mark this SUMMARY as `status: DONE`.
3. Update STATE.md and ROADMAP.md.
4. Commit the metadata files.
