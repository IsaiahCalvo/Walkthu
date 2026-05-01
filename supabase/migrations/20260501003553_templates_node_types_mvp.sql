-- Templates MVP:
-- - Link reusable node types to templates.
-- - Let node creation save the selected node type.

alter table public.node_types
  add column if not exists template_id uuid references public.templates(id) on delete cascade;

create index if not exists node_types_template_id_idx
  on public.node_types(template_id)
  where deleted_at is null;

drop policy if exists node_types_owner_all on public.node_types;
create policy node_types_owner_all on public.node_types
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid())
    and (
      template_id is null
      or exists (
        select 1
        from public.templates t
        where t.id = node_types.template_id
          and t.owner_id = (select auth.uid())
          and t.deleted_at is null
      )
    )
  );

drop function if exists public.create_node_with_auto_name(
  uuid, uuid, uuid, text, integer, numeric, numeric
);

create or replace function public.create_node_with_auto_name(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_owner_id uuid,
  p_client_id text,
  p_page_index integer,
  p_x_pct numeric,
  p_y_pct numeric,
  p_node_type_id uuid default null
) returns table (
  id uuid,
  title text,
  page_index integer,
  x_pct numeric,
  y_pct numeric,
  floor_id uuid,
  walkthrough_id uuid,
  node_type_id uuid,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_title text;
  v_inserted public.nodes%rowtype;
begin
  if p_node_type_id is not null and not exists (
    select 1
    from public.node_types nt
    where nt.id = p_node_type_id
      and nt.owner_id = p_owner_id
      and nt.deleted_at is null
      and (nt.walkthrough_id is null or nt.walkthrough_id = p_walkthrough_id)
  ) then
    raise exception 'Node type not found';
  end if;

  select count(*) + 1 into v_count
    from public.nodes n
    where n.walkthrough_id = p_walkthrough_id
      and n.deleted_at is null;
  v_title := 'Node ' || v_count::text;

  insert into public.nodes as n (
    owner_id, walkthrough_id, floor_id, node_type_id, client_id, title,
    page_index, x_pct, y_pct
  ) values (
    p_owner_id, p_walkthrough_id, p_floor_id, p_node_type_id, p_client_id, v_title,
    p_page_index, p_x_pct, p_y_pct
  )
  returning n.* into v_inserted;

  return query select
    v_inserted.id, v_inserted.title, v_inserted.page_index,
    v_inserted.x_pct, v_inserted.y_pct, v_inserted.floor_id,
    v_inserted.walkthrough_id, v_inserted.node_type_id, v_inserted.updated_at;
end;
$$;

grant execute on function public.create_node_with_auto_name(
  uuid, uuid, uuid, text, integer, numeric, numeric, uuid
) to authenticated;
