-- Templates MVP follow-up:
-- - `color` remains the node outer ring color.
-- - `fill_color` controls the node inner circle.
-- - `icon_storage_path` already exists and stores an optional category image.

alter table public.node_types
  add column if not exists fill_color text;
