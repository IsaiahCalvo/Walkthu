-- KAL-187 enforcement phase. Apply manually only after:
--   1. the expand migration is present in production;
--   2. the RPC-based web build is healthy;
--   3. old browser/mobile capabilities are outside the supported grace window;
--   4. the KAL-321 scheduler invokes the shared cleanup worker.

do $$
begin
  if to_regprocedure('public.delete_node_with_cleanup(uuid)') is null
    or to_regprocedure('public.upsert_node_note(uuid,text,text,text)') is null
    or to_regprocedure('public.delete_floor_with_cleanup(uuid)') is null
    or to_regprocedure('public.delete_walkthroughs_with_cleanup(uuid[])') is null
  then
    raise exception 'KAL-187 expand phase is missing' using errcode = '55000';
  end if;
end;
$$;

create or replace function private.enforce_node_deletion_boundary()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := (select auth.uid());
begin
  if old.deleted_at is null
    and new.deleted_at is not null
    and v_actor_id is not null
    and not private.in_node_deletion_context(new.id, v_actor_id)
  then
    raise exception 'node deletion must use the cleanup boundary'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.enforce_node_deletion_boundary()
  from public, anon, authenticated, service_role;

drop trigger if exists enforce_node_deletion_boundary on public.nodes;
create trigger enforce_node_deletion_boundary
  before update of deleted_at on public.nodes
  for each row execute function private.enforce_node_deletion_boundary();

-- Hard deletes destroy offline tombstones and bypass dependent cleanup. Soft
-- child removal remains available to the row author and is queue-backed by the
-- expand-phase triggers.
revoke delete on public.nodes from public, anon, authenticated;
revoke delete on public.notes from public, anon, authenticated;
revoke delete on public.media_assets from public, anon, authenticated;
revoke delete on public.note_links from public, anon, authenticated;
revoke delete on public.audio_ranges from public, anon, authenticated;
revoke delete on public.annotations from public, anon, authenticated;
revoke delete on public.floors from public, anon, authenticated;
revoke delete on public.walkthroughs from public, anon, authenticated;
