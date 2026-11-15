-- KAL-587: the suite's shared device id and where a device sits.
--
-- suite_id: one device keeps one id across Walkthru, Plot and Survey. A node
-- made here takes its own id. An insert that already carries a suite_id (a
-- copy coming from another app) keeps it, unless that id is already used in
-- this walkthrough: then the row is a second device (Duplicate page copies
-- whole rows), so it takes its own id. Once set it never changes.
--
-- location: the room or area of one node.
--
-- page_places: Building, Wing and Floor of one page (plan + page index). Every
-- node on the page carries them; they are read through the page, not copied
-- onto each node, so changing a page moves all its nodes at once.

begin;

alter table public.nodes
  add column if not exists suite_id uuid,
  add column if not exists location text
    check (location is null or char_length(location) <= 200);

-- Backfill with the row triggers off: updated_at must not move (phones compare
-- it to spot conflicts), and the owner check needs a signed-in actor.
alter table public.nodes disable trigger user;
update public.nodes set suite_id = id where suite_id is null;
alter table public.nodes enable trigger user;

create or replace function private.set_node_suite_id()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'UPDATE' then
    new.suite_id := coalesce(old.suite_id, new.suite_id, new.id);
    return new;
  end if;
  if new.suite_id is null
     or new.suite_id is distinct from new.id and exists (
       select 1 from public.nodes n
       where n.walkthrough_id = new.walkthrough_id
         and (n.suite_id = new.suite_id or n.id = new.suite_id)
     ) then
    new.suite_id := new.id;
  end if;
  return new;
end;
$$;

revoke all on function private.set_node_suite_id() from public, anon, authenticated;

drop trigger if exists set_node_suite_id on public.nodes;
create trigger set_node_suite_id
  before insert or update on public.nodes
  for each row execute function private.set_node_suite_id();

create index if not exists nodes_walkthrough_suite_id_idx
  on public.nodes (walkthrough_id, suite_id);

create table if not exists public.page_places (
  floor_id uuid not null references public.floors(id) on delete cascade,
  page_index integer not null check (page_index >= 0),
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  building text check (building is null or char_length(building) <= 120),
  wing text check (wing is null or char_length(wing) <= 120),
  floor_level text check (floor_level is null or char_length(floor_level) <= 120),
  updated_at timestamptz not null default now(),
  primary key (floor_id, page_index)
);

create index if not exists page_places_walkthrough_idx
  on public.page_places (walkthrough_id);

-- The row's walkthrough must be its plan's walkthrough, so write access to one
-- walkthrough can never label another walkthrough's pages.
create or replace function private.enforce_page_place_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1 from public.floors f
    where f.id = new.floor_id and f.walkthrough_id = new.walkthrough_id
  ) then
    raise exception using errcode = '23514', message = 'Page belongs to another walkthrough.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.enforce_page_place_walkthrough() from public, anon, authenticated;

drop trigger if exists enforce_page_place_walkthrough on public.page_places;
create trigger enforce_page_place_walkthrough
  before insert or update on public.page_places
  for each row execute function private.enforce_page_place_walkthrough();

alter table public.page_places enable row level security;

drop policy if exists page_places_read on public.page_places;
create policy page_places_read on public.page_places
  for select to authenticated
  using (
    private.current_user_can_write_walkthrough(walkthrough_id)
    or private.current_user_can_read_walkthrough(walkthrough_id)
  );

drop policy if exists page_places_insert on public.page_places;
create policy page_places_insert on public.page_places
  for insert to authenticated
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists page_places_update on public.page_places;
create policy page_places_update on public.page_places
  for update to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists page_places_delete on public.page_places;
create policy page_places_delete on public.page_places
  for delete to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id));

revoke all on table public.page_places from anon;
grant select, insert, update, delete on table public.page_places to authenticated;

notify pgrst, 'reload schema';
commit;
