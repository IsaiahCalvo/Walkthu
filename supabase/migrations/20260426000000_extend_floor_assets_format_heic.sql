-- Phase 02 (web-viewer-shell-format-support) — extend floor_assets.format to accept 'heic'.
-- Approved waiver of the Phase 02 DO NOT CHANGE rule on supabase/migrations/ (see 02-CONTEXT.md
-- ## Waivers). Required to unlock FMT-02 (HEIC upload) without leaving the DB returning
-- silent CHECK constraint violations on every iPhone HEIC photo.

alter table public.floor_assets drop constraint if exists floor_assets_format_check;
alter table public.floor_assets
  add constraint floor_assets_format_check
  check (format in ('pdf','png','jpeg','webp','heic'));
