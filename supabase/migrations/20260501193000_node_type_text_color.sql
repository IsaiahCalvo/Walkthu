-- Optional text color for the glyph rendered inside a node-type's circle.
-- Falls back to the ring color (`color`) at render time when null. Has no
-- effect when an icon image is uploaded — the image takes precedence.
alter table public.node_types
  add column if not exists text_color text;
