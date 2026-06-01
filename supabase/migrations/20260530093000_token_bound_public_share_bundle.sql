-- Public share reads must be token-bound. The previous
-- get_walkthrough_for_share(uuid) RPC was safe only when callers respected the
-- application flow; direct anon/authenticated calls could bypass token checks.

revoke all on function public.get_walkthrough_for_share(uuid) from public;
revoke all on function public.get_walkthrough_for_share(uuid) from anon;
revoke all on function public.get_walkthrough_for_share(uuid) from authenticated;

create or replace function public.get_public_share_walkthrough(p_token text)
returns table (
  link_created_at timestamptz,
  link_expires_at timestamptz,
  walkthrough jsonb,
  floors jsonb,
  nodes jsonb,
  media_assets jsonb,
  notes jsonb,
  audio_recordings jsonb,
  transcripts jsonb,
  action_items jsonb
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_share record;
begin
  if nullif(btrim(p_token), '') is null then
    return;
  end if;

  update public.share_links as sl
     set view_count = sl.view_count + 1,
         last_viewed_at = now()
    from public.walkthroughs as w
   where sl.token = p_token
     and sl.revoked_at is null
     and (sl.expires_at is null or sl.expires_at > now())
     and w.id = sl.walkthrough_id
     and w.deleted_at is null
   returning sl.walkthrough_id, sl.created_at, sl.expires_at
      into v_share;

  if not found then
    return;
  end if;

  return query
  with public_walkthrough as (
    select w.id, w.name, w.address, w.status, w.updated_at, w.owner_id
      from public.walkthroughs as w
     where w.id = v_share.walkthrough_id
       and w.deleted_at is null
  ),
  public_floors as (
    select
      f.id,
      f.name,
      f.level_index,
      f.active_asset_id,
      coalesce(
        (
          select jsonb_agg(to_jsonb(fa_row) order by fa_row.kind, fa_row.id)
            from (
              select
                fa.id,
                fa.kind,
                fa.format,
                fa.storage_path,
                fa.original_filename,
                fa.width,
                fa.height
              from public.floor_assets as fa
              where fa.walkthrough_id = v_share.walkthrough_id
                and fa.floor_id = f.id
                and fa.deleted_at is null
              order by fa.kind, fa.id
            ) as fa_row
        ),
        '[]'::jsonb
      ) as floor_assets
    from public.floors as f
    where f.walkthrough_id = v_share.walkthrough_id
      and f.deleted_at is null
  ),
  public_nodes as (
    select
      n.id,
      n.floor_id,
      n.title,
      n.page_index,
      n.x_pct,
      n.y_pct,
      n.x,
      n.y,
      n.updated_at,
      n.node_type_id,
      n.created_during_recording_id
    from public.nodes as n
    where n.walkthrough_id = v_share.walkthrough_id
      and n.deleted_at is null
  ),
  public_media_assets as (
    select
      ma.id,
      ma.kind,
      ma.node_id,
      ma.captured_at_ms,
      ma.storage_path,
      ma.created_during_recording_id
    from public.media_assets as ma
    where ma.walkthrough_id = v_share.walkthrough_id
      and ma.deleted_at is null
  ),
  public_notes as (
    select
      no.id,
      no.node_id,
      no.floor_id,
      no.walkthrough_id,
      no.input_kind,
      no.text,
      no.updated_at,
      no.created_during_recording_id
    from public.notes as no
    where no.walkthrough_id = v_share.walkthrough_id
      and no.deleted_at is null
  ),
  public_audio_recordings as (
    select
      ar.id,
      ar.duration_ms,
      ar.storage_path,
      ar.started_at,
      ar.ended_at,
      ar.paused_at,
      ar.paused_duration_ms
    from public.audio_recordings as ar
    where ar.walkthrough_id = v_share.walkthrough_id
      and ar.deleted_at is null
  ),
  public_transcripts as (
    select
      t.id,
      t.recording_id,
      t.kind,
      t.storage_path,
      t.created_at
    from public.transcripts as t
    where t.walkthrough_id = v_share.walkthrough_id
      and t.deleted_at is null
  ),
  public_action_items as (
    select
      ai.id,
      ai.transcript_id,
      ai.title,
      ai.status,
      ai.created_at
    from public.action_items as ai
    where ai.walkthrough_id = v_share.walkthrough_id
      and ai.deleted_at is null
  )
  select
    v_share.created_at,
    v_share.expires_at,
    (select to_jsonb(w) from public_walkthrough as w),
    coalesce(
      (select jsonb_agg(to_jsonb(f) order by f.level_index) from public_floors as f),
      '[]'::jsonb
    ),
    coalesce(
      (select jsonb_agg(to_jsonb(n) order by n.updated_at desc) from public_nodes as n),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(ma) order by ma.captured_at_ms asc)
        from public_media_assets as ma
      ),
      '[]'::jsonb
    ),
    coalesce(
      (select jsonb_agg(to_jsonb(no) order by no.updated_at desc) from public_notes as no),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(ar) order by ar.started_at desc)
        from public_audio_recordings as ar
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(t) order by t.created_at desc)
        from public_transcripts as t
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(to_jsonb(ai) order by ai.created_at desc)
        from public_action_items as ai
      ),
      '[]'::jsonb
    );
end;
$$;

revoke all on function public.get_public_share_walkthrough(text) from public;
grant execute on function public.get_public_share_walkthrough(text) to anon, authenticated;
