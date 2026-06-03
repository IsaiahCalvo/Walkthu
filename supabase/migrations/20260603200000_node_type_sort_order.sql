alter table public.node_types
  add column if not exists sort_order integer;

with ranked as (
  select
    id,
    row_number() over (
      partition by template_id, walkthrough_id
      order by created_at asc, id asc
    ) - 1 as next_sort_order
  from public.node_types
  where sort_order is null
)
update public.node_types nt
set sort_order = ranked.next_sort_order
from ranked
where nt.id = ranked.id;

update public.node_types
set sort_order = 0
where sort_order is null;

alter table public.node_types
  alter column sort_order set default 0,
  alter column sort_order set not null;

create index if not exists node_types_template_sort_active_idx
  on public.node_types(template_id, sort_order, created_at)
  where deleted_at is null and template_id is not null;

create index if not exists node_types_walkthrough_sort_active_idx
  on public.node_types(walkthrough_id, sort_order, created_at)
  where deleted_at is null and walkthrough_id is not null;
