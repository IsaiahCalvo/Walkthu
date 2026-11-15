-- KAL-586 / KAL-587: groundwork for the Walkthru -> Survey hand-off.
--
-- Additive only. Every new column is nullable, so old web and phone clients
-- that never send these fields keep working.
--
--   nodes.suite_device_id  One device's shared id across Walkthru, Plot and
--                          Survey. Set to the node's own id the first time it
--                          has a Category, then never changes. Page copies keep
--                          it because the copy RPC copies every column.
--   nodes.location         Room or area, set per node.
--   nodes.building/wing/floor_label
--                          Always the values of the node's page. A trigger
--                          fills them; clients cannot set them directly.
--   page_locations         Building, Wing and Floor for one page, keyed by the
--                          page identity (floor_id, page_index) the viewer
--                          already uses.
begin;

alter table public.nodes
  add column if not exists suite_device_id uuid,
  add column if not exists building text check (building is null or char_length(building) <= 120),
  add column if not exists wing text check (wing is null or char_length(wing) <= 120),
  add column if not exists floor_label text check (floor_label is null or char_length(floor_label) <= 120),
  add column if not exists location text check (location is null or char_length(location) <= 200);

create index if not exists nodes_suite_device_id_idx
  on public.nodes (suite_device_id)
  where suite_device_id is not null;

create table if not exists public.page_locations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null references public.floors(id) on delete cascade,
  page_index integer not null check (page_index >= 0 and page_index <= 1000000),
  building text check (building is null or char_length(building) <= 120),
  wing text check (wing is null or char_length(wing) <= 120),
  floor_label text check (floor_label is null or char_length(floor_label) <= 120),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (floor_id, page_index)
);

create index if not exists page_locations_walkthrough_idx
  on public.page_locations (walkthrough_id);

alter table public.page_locations enable row level security;

drop policy if exists page_locations_read on public.page_locations;
create policy page_locations_read on public.page_locations
  for select to authenticated
  using (
    private.current_user_can_write_walkthrough(walkthrough_id)
    or private.current_user_can_read_walkthrough(walkthrough_id)
  );

drop policy if exists page_locations_insert on public.page_locations;
create policy page_locations_insert on public.page_locations
  for insert to authenticated
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists page_locations_update on public.page_locations;
create policy page_locations_update on public.page_locations
  for update to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists page_locations_delete on public.page_locations;
create policy page_locations_delete on public.page_locations
  for delete to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id));

grant select, insert, update, delete on public.page_locations to authenticated;

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.page_locations;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.page_locations
  for each row execute function private.enforce_row_owner_can_write_walkthrough();

drop trigger if exists set_page_locations_updated_at on public.page_locations;
create trigger set_page_locations_updated_at
  before update on public.page_locations
  for each row execute function app_private.set_updated_at();

-- The page must belong to the row's walkthrough.
create or replace function private.check_page_location_floor()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if not exists (
    select 1 from public.floors f
    where f.id = new.floor_id and f.walkthrough_id = new.walkthrough_id
  ) then
    raise exception 'page does not belong to this walkthrough' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE'
     and (new.floor_id is distinct from old.floor_id
          or new.page_index is distinct from old.page_index) then
    raise exception 'page identity is immutable' using errcode = '42501';
  end if;
  new.building := nullif(btrim(new.building), '');
  new.wing := nullif(btrim(new.wing), '');
  new.floor_label := nullif(btrim(new.floor_label), '');
  return new;
end;
$$;

drop trigger if exists check_page_location_floor on public.page_locations;
create trigger check_page_location_floor
  before insert or update on public.page_locations
  for each row execute function private.check_page_location_floor();

-- Nodes: Category scope, shared id, page location copy. Runs for the web
-- server actions, the page copy RPC, and the phone outbox, which writes rows
-- straight to the table.
create or replace function private.apply_node_suite_fields()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_organization_id uuid;
  v_walkthrough_owner_id uuid;
  v_page public.page_locations%rowtype;
begin
  if new.node_type_id is not null
     and (tg_op = 'INSERT' or new.node_type_id is distinct from old.node_type_id) then
    select w.organization_id, w.owner_id into v_organization_id, v_walkthrough_owner_id
    from public.walkthroughs w
    where w.id = new.walkthrough_id;

    -- Same scope as create_node_with_auto_name, plus the walkthrough owner's
    -- own Categories so a collaborator's page copy keeps working.
    if not exists (
      select 1 from public.node_types nt
      where nt.id = new.node_type_id
        and (
          nt.owner_id = new.owner_id
          or nt.owner_id = v_walkthrough_owner_id
          or (v_organization_id is not null and nt.organization_id = v_organization_id)
        )
        and nt.deleted_at is null
        and (nt.walkthrough_id is null or nt.walkthrough_id = new.walkthrough_id)
    ) then
      raise exception 'Node type not found' using errcode = '42501';
    end if;
  end if;

  -- Once set, the shared id never changes, even if the Category is removed.
  if tg_op = 'UPDATE' and old.suite_device_id is not null then
    new.suite_device_id := old.suite_device_id;
  elsif new.suite_device_id is null and new.node_type_id is not null then
    new.suite_device_id := new.id;
  end if;

  new.location := nullif(btrim(new.location), '');

  if tg_op = 'INSERT'
     or new.floor_id is distinct from old.floor_id
     or new.page_index is distinct from old.page_index
     or new.building is distinct from old.building
     or new.wing is distinct from old.wing
     or new.floor_label is distinct from old.floor_label then
    select * into v_page from public.page_locations p
    where p.floor_id = new.floor_id and p.page_index = new.page_index;
    new.building := v_page.building;
    new.wing := v_page.wing;
    new.floor_label := v_page.floor_label;
  end if;

  return new;
end;
$$;

drop trigger if exists apply_node_suite_fields on public.nodes;
create trigger apply_node_suite_fields
  before insert or update on public.nodes
  for each row execute function private.apply_node_suite_fields();

-- Copy a page's Building, Wing and Floor onto every node on it.
create or replace function private.push_page_location_to_nodes()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  update public.nodes n
  set building = new.building, wing = new.wing, floor_label = new.floor_label
  where n.floor_id = new.floor_id
    and n.page_index = new.page_index
    and n.walkthrough_id = new.walkthrough_id
    and (n.building is distinct from new.building
         or n.wing is distinct from new.wing
         or n.floor_label is distinct from new.floor_label);
  return null;
end;
$$;

drop trigger if exists push_page_location_to_nodes on public.page_locations;
create trigger push_page_location_to_nodes
  after insert or update on public.page_locations
  for each row execute function private.push_page_location_to_nodes();

revoke all on function private.check_page_location_floor() from public, anon, authenticated;
revoke all on function private.apply_node_suite_fields() from public, anon, authenticated;
revoke all on function private.push_page_location_to_nodes() from public, anon, authenticated;

-- Existing nodes that already have a Category get their shared id now.
-- Replica mode skips the row triggers: no signed-in actor runs a migration,
-- and this fill must not bump updated_at (the phone uses it to spot conflicts).
set local session_replication_role = replica;
update public.nodes
set suite_device_id = id
where suite_device_id is null and node_type_id is not null;
set local session_replication_role = origin;

commit;
