-- Partial-erase support for canvas annotations ("cookie-cutter" eraser).
--
-- erase_annotation_strokes atomically replaces annotation rows with their
-- surviving fragments: for each requested erasure it soft-deletes the
-- original stroke row and inserts 0..N fragment rows that inherit the
-- original's owner/walkthrough/floor/page/kind. The whole batch (one eraser
-- drag sweep) runs in a single transaction — either every replacement lands
-- or none do — which supabase-js cannot express with sequential queries.
--
-- SECURITY INVOKER on purpose: the function runs as the calling role so the
-- owner-scoped RLS policies on public.annotations keep applying to the
-- select/update/insert inside. Ownership is ALSO checked explicitly against
-- auth.uid() so behavior does not silently change if policies are edited.
--
-- Fragment stroke JSONB is validated strictly in the server action
-- (apps/web/src/app/actions/annotation-actions.ts); the function re-checks
-- shape basics (array-ness, counts, points array present) as a backstop.

create or replace function public.erase_annotation_strokes(
  p_walkthrough_id uuid,
  p_erasures jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid;
  v_erasure jsonb;
  v_annotation public.annotations%rowtype;
  v_fragment jsonb;
  v_fragments jsonb;
  v_inserted jsonb;
  v_row record;
  v_results jsonb := '[]'::jsonb;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception 'erase_annotation_strokes: not authenticated';
  end if;

  if p_walkthrough_id is null then
    raise exception 'erase_annotation_strokes: missing walkthrough id';
  end if;

  if p_erasures is null or jsonb_typeof(p_erasures) <> 'array' then
    raise exception 'erase_annotation_strokes: erasures must be a json array';
  end if;

  if jsonb_array_length(p_erasures) > 100 then
    raise exception 'erase_annotation_strokes: too many erasures (max 100)';
  end if;

  for v_erasure in select * from jsonb_array_elements(p_erasures) loop
    if jsonb_typeof(v_erasure) <> 'object'
       or v_erasure->>'annotation_id' is null then
      raise exception 'erase_annotation_strokes: malformed erasure entry';
    end if;

    v_fragments := coalesce(v_erasure->'fragments', '[]'::jsonb);
    if jsonb_typeof(v_fragments) <> 'array' then
      raise exception 'erase_annotation_strokes: fragments must be a json array';
    end if;
    if jsonb_array_length(v_fragments) > 64 then
      raise exception 'erase_annotation_strokes: too many fragments (max 64)';
    end if;

    -- Lock the source row so a concurrent erase of the same stroke can't
    -- double-insert fragments.
    select * into v_annotation
      from public.annotations
      where id = (v_erasure->>'annotation_id')::uuid
        and walkthrough_id = p_walkthrough_id
        and owner_id = v_uid
        and deleted_at is null
      for update;

    if not found then
      v_results := v_results || jsonb_build_object(
        'annotation_id', v_erasure->>'annotation_id',
        'status', 'missing',
        'fragments', '[]'::jsonb
      );
      continue;
    end if;

    update public.annotations
      set deleted_at = now(), updated_at = now()
      where id = v_annotation.id;

    v_inserted := '[]'::jsonb;
    for v_fragment in select * from jsonb_array_elements(v_fragments) loop
      if jsonb_typeof(v_fragment) <> 'object'
         or jsonb_typeof(v_fragment->'points') <> 'array'
         or jsonb_array_length(v_fragment->'points') = 0 then
        raise exception 'erase_annotation_strokes: malformed fragment stroke';
      end if;

      insert into public.annotations
        (owner_id, walkthrough_id, floor_id, page_index, kind, stroke, client_id)
      values
        (v_annotation.owner_id,
         v_annotation.walkthrough_id,
         v_annotation.floor_id,
         v_annotation.page_index,
         v_annotation.kind,
         v_fragment,
         gen_random_uuid())
      returning id, walkthrough_id, floor_id, page_index, kind, stroke, updated_at
        into v_row;

      v_inserted := v_inserted || jsonb_build_object(
        'id', v_row.id,
        'walkthrough_id', v_row.walkthrough_id,
        'floor_id', v_row.floor_id,
        'page_index', v_row.page_index,
        'kind', v_row.kind,
        'stroke', v_row.stroke,
        'updated_at', v_row.updated_at
      );
    end loop;

    v_results := v_results || jsonb_build_object(
      'annotation_id', v_annotation.id,
      'status', 'replaced',
      'fragments', v_inserted
    );
  end loop;

  return v_results;
end;
$$;

-- Server-side callers only (server actions run with the user's JWT under the
-- authenticated role). No anon access: the readonly share surface never
-- mutates annotations.
revoke all on function public.erase_annotation_strokes(uuid, jsonb) from public;
revoke all on function public.erase_annotation_strokes(uuid, jsonb) from anon;
grant execute on function public.erase_annotation_strokes(uuid, jsonb) to authenticated;
grant execute on function public.erase_annotation_strokes(uuid, jsonb) to service_role;
