-- 03.5-09 — Widen `media_assets.captured_at_ms` from `integer` to `bigint`.
--
-- Bug: server inserts `captured_at_ms = Date.now()` (13-digit ms-epoch ~1.78e12)
-- but the column was declared `integer` (int4 max 2,147,483,647), so every
-- photo/video/audio insert returned:
--     value "1777554980325" is out of range for type integer
--
-- Fix: ALTER COLUMN ... TYPE bigint. The existing CHECK (captured_at_ms >= 0)
-- is preserved and remains valid (bigint range is +/-9.2e18).
--
-- This widens ONLY the column that stores a wall-clock ms-epoch. The sibling
-- `_ms` columns (`audio_start_ms`, `audio_end_ms`, `duration_ms`,
-- `audio_ranges.start_ms`/`end_ms`/`duration_ms`,
-- `audio_recordings.duration_ms`) all hold relative offsets that fit in int4
-- (max ~24 days of audio); they can be widened later if Phase 5 starts using
-- them as epochs.

alter table public.media_assets
  alter column captured_at_ms type bigint using captured_at_ms::bigint;
