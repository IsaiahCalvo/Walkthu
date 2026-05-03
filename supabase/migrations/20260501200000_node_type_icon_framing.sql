-- Icon framing + form-factor for node-type categories.
-- - icon_mode = 'inset' (default): icon renders inside the colored ring;
--               'fullbleed': icon replaces the ring entirely, sized to the
--               same diameter every other node uses.
-- - icon_offset_x/y: pan offset in [-1, 1] units (-1 = full left/up, 0 =
--   centered, 1 = full right/down). Applied via CSS transform to the
--   inner <img>; lets users center crop the icon visually.
-- - icon_scale: multiplier in [0.1, 4]. 1.0 = covers the circle; >1 zooms in.
-- All fields ignored at render time when icon_storage_path is null.
alter table public.node_types
  add column if not exists icon_mode text default 'inset',
  add column if not exists icon_offset_x real default 0,
  add column if not exists icon_offset_y real default 0,
  add column if not exists icon_scale real default 1;

alter table public.node_types
  drop constraint if exists node_types_icon_mode_check;

alter table public.node_types
  add constraint node_types_icon_mode_check
    check (icon_mode in ('inset', 'fullbleed'));
