-- Fix for Plan 03-01 RPC `create_node_with_auto_name`.
--
-- Surfaced during Plan 03-09 manual verification (Checkpoint 1):
-- placing a pin returned `column reference "walkthrough_id" is ambiguous`.
--
-- Root cause: PL/pgSQL exposes RETURNS TABLE column names as variables inside
-- the function body. The WHERE clause `where walkthrough_id = p_walkthrough_id`
-- and the INSERT's column list both have a `walkthrough_id` identifier that
-- could resolve to either `public.nodes.walkthrough_id` or the OUT column.
--
-- Fix: qualify every column reference with a table alias inside the function.
-- No signature change, no behavior change for callers.

create or replace function public.create_node_with_auto_name(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_owner_id uuid,
  p_client_id text,
  p_page_index integer,
  p_x_pct numeric,
  p_y_pct numeric
) returns table (
  id uuid,
  title text,
  page_index integer,
  x_pct numeric,
  y_pct numeric,
  floor_id uuid,
  walkthrough_id uuid,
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
  select count(*) + 1 into v_count
    from public.nodes n
    where n.walkthrough_id = p_walkthrough_id
      and n.deleted_at is null;
  v_title := 'Node ' || v_count::text;

  insert into public.nodes as n (
    owner_id, walkthrough_id, floor_id, client_id, title,
    page_index, x_pct, y_pct
  ) values (
    p_owner_id, p_walkthrough_id, p_floor_id, p_client_id, v_title,
    p_page_index, p_x_pct, p_y_pct
  )
  returning n.* into v_inserted;

  return query select
    v_inserted.id, v_inserted.title, v_inserted.page_index,
    v_inserted.x_pct, v_inserted.y_pct, v_inserted.floor_id,
    v_inserted.walkthrough_id, v_inserted.updated_at;
end;
$$;
