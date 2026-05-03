-- Node-type glyph: optional 1-2 character text shown inside the colored ring
-- when the user hasn't uploaded a custom icon image. Falls back to the first
-- letter of the category name when null at render time.
alter table public.node_types
  add column if not exists glyph text;
