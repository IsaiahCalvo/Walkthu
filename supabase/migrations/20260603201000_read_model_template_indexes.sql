-- Tighten the remaining template/node-type read paths used by Home and
-- walkthrough details. Existing RLS policies still decide visibility.

create index if not exists node_types_global_sort_active_idx
  on public.node_types(sort_order, created_at)
  where deleted_at is null
    and walkthrough_id is null;

create index if not exists templates_owner_created_active_idx
  on public.templates(owner_id, created_at)
  where deleted_at is null;

create index if not exists templates_organization_created_active_idx
  on public.templates(organization_id, created_at)
  where deleted_at is null
    and organization_id is not null;
