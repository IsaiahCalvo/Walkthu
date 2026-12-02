-- Include saved plan annotations in public share bundles (Walkthru #574).
--
-- Public links render saved plan markups read-only from the token-bound
-- get_public_share_walkthrough(text) RPC. Only live annotations belonging to
-- the shared walkthrough and a live floor (or legacy floor_id is null) are
-- returned, without owner-only columns. Walkthrough annotation_layers is also
-- included so the read model hides layers hidden in the owner view.
--
-- Runs across every schema that hosts get_public_share_walkthrough (`public`
-- locally, `walkthru` on the shared Survey database), keeps the existing
-- access checks and service_role-only grant, and is safe to run twice.
begin;
do $migration$
declare
  fn record;
  def text;
  patched text;
  has_layers boolean;
  annotations_cte text;
  annotations_select text;
begin
  for fn in
    select p.oid, n.nspname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where p.prokind = 'f'
      and p.proname = 'get_public_share_walkthrough'
      and oidvectortypes(p.proargtypes) = 'text'
      and n.nspname in ('public', 'walkthru')
      and to_regclass(quote_ident(n.nspname) || '.annotations') is not null
  loop
    def := pg_get_functiondef(fn.oid);
    continue when position('public_annotations' in def) > 0;

    patched := def;

    -- 1. Include walkthrough.annotation_layers when the column exists so
    --    hidden layers stay hidden on public links.
    select exists (
      select 1
      from information_schema.columns
      where table_schema = fn.nspname
        and table_name = 'walkthroughs'
        and column_name = 'annotation_layers'
    ) into has_layers;

    if has_layers and position('walkthrough.annotation_layers' in patched) = 0 then
      if position('walkthrough.page_order' in patched) > 0 then
        patched := regexp_replace(
          patched,
          'walkthrough\.page_order(\s+from\s+' || fn.nspname || '\.walkthroughs)',
          E'walkthrough.page_order,\n      walkthrough.annotation_layers\\1'
        );
      else
        patched := regexp_replace(
          patched,
          'walkthrough\.owner_id(\s+from\s+' || fn.nspname || '\.walkthroughs)',
          E'walkthrough.owner_id,\n      walkthrough.annotation_layers\\1'
        );
      end if;
    end if;

    -- 2. Add `annotations jsonb` to RETURNS TABLE(...).
    patched := regexp_replace(
      patched,
      'imported_pdf_annotation_edits\s+jsonb\s*\)',
      'imported_pdf_annotation_edits jsonb, annotations jsonb)'
    );

    -- 3. Add the public_annotations CTE after public_imported_pdf_annotation_edits.
    annotations_cte := format(
      $cte$limit 10000
  ),
  public_annotations as (
    select
      annotation.id,
      annotation.walkthrough_id,
      annotation.floor_id,
      annotation.page_index,
      annotation.kind,
      annotation.stroke,
      annotation.version,
      annotation.updated_at,
      annotation.created_at
    from %I.annotations annotation
    where annotation.walkthrough_id = v_share.walkthrough_id
      and annotation.deleted_at is null
      and (
        annotation.floor_id is null
        or exists (
          select 1
          from %I.floors floor
          where floor.id = annotation.floor_id
            and floor.walkthrough_id = v_share.walkthrough_id
            and floor.deleted_at is null
        )
      )
    order by annotation.created_at asc, annotation.id asc
    limit 10000
  )
  select$cte$,
      fn.nspname,
      fn.nspname
    );

    patched := regexp_replace(
      patched,
      $re$limit\s+10000\s*\)\s*select$re$,
      annotations_cte
    );

    -- 4. Return aggregated annotations jsonb as the final column.
    annotations_select := $sel$from public_imported_pdf_annotation_edits edit
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', annotation.id,
            'walkthrough_id', annotation.walkthrough_id,
            'floor_id', annotation.floor_id,
            'page_index', annotation.page_index,
            'kind', annotation.kind,
            'stroke', annotation.stroke,
            'version', annotation.version,
            'updated_at', annotation.updated_at
          )
          order by annotation.created_at asc, annotation.id asc
        )
        from public_annotations annotation
      ),
      '[]'::jsonb
    );$sel$;

    patched := regexp_replace(
      patched,
      $re$from\s+public_imported_pdf_annotation_edits\s+edit\s*\),\s*'(\[\])'::jsonb\s*\);$re$,
      annotations_select
    );

    if position('annotations jsonb)' in patched) = 0
       or position('public_annotations as (' in patched) = 0
       or position('from public_annotations annotation' in patched) = 0 then
      raise exception 'could not add annotations to %.get_public_share_walkthrough(text)', fn.nspname;
    end if;

    execute format('drop function %I.get_public_share_walkthrough(text)', fn.nspname);
    execute patched;
    execute format(
      'revoke all on function %I.get_public_share_walkthrough(text) from public, anon, authenticated, service_role',
      fn.nspname
    );
    execute format(
      'grant execute on function %I.get_public_share_walkthrough(text) to service_role',
      fn.nspname
    );
  end loop;
end
$migration$;
notify pgrst, 'reload schema';
commit;
