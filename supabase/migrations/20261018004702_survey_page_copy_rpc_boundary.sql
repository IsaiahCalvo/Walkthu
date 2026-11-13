begin;

-- Match the existing annotation RPC boundary: the exposed entry point runs
-- as the caller; authorized multi-table copying stays in the private schema.
alter function public.copy_walkthrough_pages(uuid, integer, jsonb, jsonb)
  set schema private;
alter function private.copy_walkthrough_pages(uuid, integer, jsonb, jsonb)
  rename to copy_walkthrough_pages_internal;

revoke all on function private.copy_walkthrough_pages_internal(uuid, integer, jsonb, jsonb)
  from public, anon, service_role;
grant execute on function private.copy_walkthrough_pages_internal(uuid, integer, jsonb, jsonb)
  to authenticated;

create function public.copy_walkthrough_pages(
  p_walkthrough_id uuid,
  p_expected_revision integer,
  p_order jsonb,
  p_copies jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.copy_walkthrough_pages_internal(
    p_walkthrough_id, p_expected_revision, p_order, p_copies
  );
$$;

revoke all on function public.copy_walkthrough_pages(uuid, integer, jsonb, jsonb)
  from public, anon, service_role;
grant execute on function public.copy_walkthrough_pages(uuid, integer, jsonb, jsonb)
  to authenticated;

notify pgrst, 'reload schema';
commit;
