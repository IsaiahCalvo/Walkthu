-- Suite projects always link to walkthru.walkthroughs, even when an API client
-- defaults to public. Keep both inserts in the same database transaction.
do $migration$
begin
  -- The standalone Walkthru database has no suite project catalog.
  if to_regclass('public.project_walkthroughs') is null
     or to_regclass('walkthru.walkthroughs') is null then
    return;
  end if;

  create or replace function public.create_project_walkthrough(
    p_project_id uuid,
    p_active_walkthrough_limit integer
  )
  returns uuid
  language plpgsql
  security invoker
  set search_path = ''
  as $function$
  declare
    v_actor_id uuid := auth.uid();
    v_walkthrough_id uuid := gen_random_uuid();
  begin
    if v_actor_id is null
       or auth.jwt() -> 'is_anonymous' = 'true'::jsonb
       or not coalesce(public.user_can_access_project(p_project_id, 'editor'), false) then
      raise sqlstate 'PT403' using message = 'Project edit access is required';
    end if;

    if p_active_walkthrough_limit is not null then
      perform pg_advisory_xact_lock(hashtextextended('project_walkthrough:' || v_actor_id::text, 0));
      if (
        select count(*)
        from walkthru.walkthroughs w
        where w.owner_id = v_actor_id
          and w.deleted_at is null
          -- The document archive migration can land before or after this one.
          and to_jsonb(w) ->> 'archived_at' is null
      ) >= p_active_walkthrough_limit then
        raise sqlstate 'PT409' using message = 'Active walkthrough limit reached';
      end if;
    end if;

    insert into walkthru.walkthroughs (id, owner_id, client_id, name)
    values (v_walkthrough_id, v_actor_id, v_walkthrough_id::text, 'Untitled walkthrough');

    insert into public.project_walkthroughs (project_id, walkthrough_id, added_by)
    values (p_project_id, v_walkthrough_id, v_actor_id);

    return v_walkthrough_id;
  end;
  $function$;

  revoke all on function public.create_project_walkthrough(uuid, integer) from public, anon;
  grant execute on function public.create_project_walkthrough(uuid, integer) to authenticated;
end;
$migration$;
