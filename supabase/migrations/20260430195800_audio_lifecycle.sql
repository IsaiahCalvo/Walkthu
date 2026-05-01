-- Phase 5 Plan 01 — Audio lifecycle scaffolding (AUD-01, AUD-02, AUD-04).
--
-- Phase 1's `20260425153252_phase1_capture_schema.sql` already defines
-- `audio_recordings` and `audio_ranges`. That schema was modeled on the
-- *post-upload* state (master m4a in Storage, ranges with known end_ms). The
-- Phase 5 lifecycle, however, creates the recording row at "Start walkthrough"
-- BEFORE any bytes exist, and lets ranges open with start_ms only — end_ms is
-- filled in when the user moves to the next pin (or stops recording).
--
-- This migration relaxes three Phase 1 constraints so the lifecycle rows are
-- representable without changing any column NAMES (the ORM mapping in
-- packages/shared/src/types.ts and apps/web/src/lib/walkthroughs.ts stays
-- valid). New tables are NOT created.
--
-- Changes (all NON-DESTRUCTIVE — existing rows continue to satisfy the new,
-- looser constraints):
--   1. `audio_recordings.storage_path` made nullable. The unique index on
--      `storage_path` is preserved — Postgres unique indexes ignore NULLs by
--      default (each lifecycle row contributes a NULL, so they don't collide).
--   2. `audio_recordings.client_id` default added so the web Server Action
--      doesn't have to invent one for each web-originated recording.
--      (Mobile-originated rows still pass their own client_id.)
--   3. `audio_ranges.end_ms` made nullable; the existing
--      `check (end_ms > start_ms)` is replaced with
--      `check (end_ms is null or end_ms >= start_ms)` so an open range with
--      start_ms == end_ms (zero-length) is also valid as a degenerate case.
--   4. `audio_ranges.duration_ms` was a generated stored column — Postgres
--      requires generation expressions to be IMMUTABLE on non-null inputs,
--      and `end_ms - start_ms` evaluating to NULL when end_ms is NULL is
--      fine, but we drop the GENERATED clause and re-add the column as a
--      plain nullable bigint to keep the math explicit (and to allow Phase 5
--      mobile to pre-fill it from device wall-clock if it disagrees with
--      `end_ms - start_ms` due to clock drift).
--   5. The `(node_id is not null or media_asset_id is not null)` check on
--      `audio_ranges` is dropped so a range can be opened *while* the user is
--      still at a pin — node_id is set when the pin is selected; until then,
--      the range floats. Phase 5 mobile will tighten this back up via a
--      pre-sync trigger if needed.
--
-- RLS: existing `audio_recordings_owner_all` and `audio_ranges_owner_all`
-- policies cover the new lifecycle states with no change. Shared-viewer
-- select policies are also unchanged.

alter table public.audio_recordings
  alter column storage_path drop not null;

alter table public.audio_recordings
  alter column client_id set default gen_random_uuid()::text;

-- Phase 1 declared `start_ms integer not null check (start_ms >= 0)` and
-- `end_ms integer not null check (end_ms > start_ms)`. We relax `end_ms`.
-- The old check is named implicitly; locate and drop it via its conkey.
do $$
declare
  ck_name text;
begin
  select conname into ck_name
  from pg_constraint
  where conrelid = 'public.audio_ranges'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%end_ms > start_ms%';
  if ck_name is not null then
    execute format('alter table public.audio_ranges drop constraint %I', ck_name);
  end if;
end $$;

alter table public.audio_ranges
  alter column end_ms drop not null;

alter table public.audio_ranges
  add constraint audio_ranges_valid_range
  check (end_ms is null or end_ms >= start_ms);

-- Drop the generated `duration_ms` stored column and re-add as plain bigint.
-- `if exists` keeps the migration idempotent if a future re-run finds the
-- column already replaced.
alter table public.audio_ranges
  drop column if exists duration_ms;

alter table public.audio_ranges
  add column duration_ms bigint;

-- Drop the `(node_id is not null or media_asset_id is not null)` check.
do $$
declare
  ck_name text;
begin
  select conname into ck_name
  from pg_constraint
  where conrelid = 'public.audio_ranges'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%node_id is not null%';
  if ck_name is not null then
    execute format('alter table public.audio_ranges drop constraint %I', ck_name);
  end if;
end $$;
