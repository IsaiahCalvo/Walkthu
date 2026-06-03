-- Public share links are bearer tokens. Before production, require all active
-- links to expire within 30 days and remove broad shared Storage reads that
-- only checked a walkthrough id embedded in the object path.

-- Pin legacy public-share SECURITY DEFINER helpers too. Some existing
-- databases may still retain these functions even though the app now uses the
-- token-bound bundle plus app-level asset proxy.
alter function public.resolve_share_link(text) set search_path = pg_catalog, public;
alter function public.get_walkthrough_for_share(uuid) set search_path = pg_catalog, public;
alter function public.get_public_share_walkthrough(text)
  set search_path = pg_catalog, public, pg_temp;

alter table public.share_links
  add column if not exists token_hash text,
  add column if not exists token_prefix text;

update public.share_links
set
  token_hash = encode(extensions.digest(token, 'sha256'), 'hex'),
  token_prefix = left(token, 8)
where token_hash is null
  and token is not null;

update public.share_links
set revoked_at = coalesce(revoked_at, now())
where token_hash is null;

alter table public.share_links
  alter column token_hash set not null,
  alter column token_prefix set not null,
  alter column token drop not null;

alter table public.share_links
  drop constraint if exists share_links_token_key;

drop index if exists share_links_token_idx;
create unique index if not exists share_links_token_hash_idx
  on public.share_links (token_hash);

update public.share_links
set token = null
where token is not null;

create or replace function public.resolve_share_link(p_token text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_walkthrough_id uuid;
begin
  update public.share_links
     set view_count = view_count + 1,
         last_viewed_at = now()
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and revoked_at is null
     and expires_at > now()
  returning walkthrough_id
  into v_walkthrough_id;

  return v_walkthrough_id;
end;
$$;

revoke all on function public.resolve_share_link(text) from public, anon, authenticated;
grant execute on function public.resolve_share_link(text) to service_role;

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
set search_path = pg_catalog, public, pg_temp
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
   where sl.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and sl.revoked_at is null
     and sl.expires_at > now()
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

revoke all on function public.get_public_share_walkthrough(text) from public, anon, authenticated;
grant execute on function public.get_public_share_walkthrough(text) to service_role;

update public.share_links
set expires_at = created_at + interval '30 days'
where expires_at is null;

update public.share_links
set expires_at = created_at + interval '30 days'
where expires_at > created_at + interval '30 days';

alter table public.share_links
  drop constraint if exists share_links_expires_within_30_days;

alter table public.share_links
  add constraint share_links_expires_within_30_days
  check (
    expires_at is not null
    and expires_at <= created_at + interval '30 days'
  );

create or replace function private.user_can_read_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_user_id is not null
    and p_walkthrough_id is not null
    and exists (
      select 1
      from public.walkthroughs w
      where w.id = p_walkthrough_id
        and w.deleted_at is null
        and (
          w.owner_id = p_user_id
          or (
            w.organization_id is not null
            and exists (
              select 1
              from public.organization_members m
              where m.organization_id = w.organization_id
                and m.user_id = p_user_id
                and m.status = 'active'
            )
          )
          or exists (
            select 1
            from public.walkthrough_shares s
            where s.walkthrough_id = w.id
              and s.revoked_at is null
              and (
                s.invitee_user_id = p_user_id
                or lower(s.invitee_email::text) = lower((select auth.jwt() ->> 'email'))
              )
          )
        )
    );
$$;

create or replace function private.current_user_can_read_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select private.user_can_read_walkthrough((select auth.uid()), p_walkthrough_id);
$$;

revoke all on function private.user_can_read_walkthrough(uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.current_user_can_read_walkthrough(uuid) to authenticated;

create or replace function private.current_user_can_read_walkthrough_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select p_storage_path is not null
    and (
      exists (
        select 1
        from public.floor_assets fa
        where fa.storage_path = p_storage_path
          and fa.deleted_at is null
          and private.user_can_read_walkthrough((select auth.uid()), fa.walkthrough_id)
      )
      or exists (
        select 1
        from public.media_assets ma
        where ma.storage_path = p_storage_path
          and ma.deleted_at is null
          and private.user_can_read_walkthrough((select auth.uid()), ma.walkthrough_id)
      )
      or exists (
        select 1
        from public.audio_recordings ar
        where ar.storage_path = p_storage_path
          and ar.deleted_at is null
          and private.user_can_read_walkthrough((select auth.uid()), ar.walkthrough_id)
      )
    );
$$;

grant execute on function private.current_user_can_read_walkthrough_storage_object(text)
  to authenticated;

drop policy if exists walkthrough_assets_shared_select on storage.objects;

create policy walkthrough_assets_shared_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and private.current_user_can_read_walkthrough_storage_object(storage.objects.name)
  );
