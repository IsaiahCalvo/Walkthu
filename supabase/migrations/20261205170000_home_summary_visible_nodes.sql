-- KAL-893: Home must hide nodes on deleted pages and count them again after Undo.
-- The page order keeps deleted pages so Undo can restore the page and its nodes.
-- A hidden page only applies to the active source of its floor.

-- The shared database gets the walkthru schema version from Survey.

create or replace function public.get_walkthrough_home_summary(
  p_limit integer default 51,
  p_before_updated_at timestamptz default null,
  p_before_id uuid default null
)
returns table (
  id uuid,
  name text,
  address text,
  status text,
  updated_at timestamptz,
  owner_id uuid,
  floors_count integer,
  nodes_count integer,
  notes_count integer,
  photos_count integer,
  audio_ms bigint,
  file_format text,
  thumbnail_asset_id uuid,
  thumbnail_asset_kind text,
  thumbnail_asset_format text,
  thumbnail_asset_storage_path text,
  thumbnail_asset_original_filename text,
  thumbnail_asset_width integer,
  thumbnail_asset_height integer
)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with page_bounds as (
    select least(greatest(coalesce(p_limit, 51), 1), 101) as row_limit
  ),
  visible_walkthroughs as (
    select w.id, w.name, w.address, w.status, w.updated_at, w.owner_id
    from public.walkthroughs w
    where w.deleted_at is null
      and (
        (p_before_updated_at is null and p_before_id is null)
        or (
          p_before_updated_at is not null
          and p_before_id is not null
          and (
            w.updated_at < p_before_updated_at
            or (
              w.updated_at = p_before_updated_at
              and w.id < p_before_id
            )
          )
        )
      )
    order by w.updated_at desc, w.id desc
    limit (select row_limit from page_bounds)
  ),
  floor_counts as (
    select f.walkthrough_id, count(*)::integer as floors_count
    from public.floors f
    join visible_walkthroughs vw on vw.id = f.walkthrough_id
    where f.deleted_at is null
    group by f.walkthrough_id
  ),
  hidden_pages as (
    select vw.id as walkthrough_id, f.id as floor_id, page -> 'pageIndex' as page_index
    from visible_walkthroughs vw
    join public.walkthroughs w on w.id = vw.id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(w.page_order) = 'array' then w.page_order else '[]'::jsonb end
    ) as page
    join public.floors f on f.walkthrough_id = vw.id
      and f.id::text = lower(page ->> 'floorId')
      and f.active_asset_id::text = lower(page ->> 'assetId')
      and f.deleted_at is null
    where page -> 'hidden' = 'true'::jsonb
  ),
  node_counts as (
    select n.walkthrough_id, count(*)::integer as nodes_count
    from public.nodes n
    join visible_walkthroughs vw on vw.id = n.walkthrough_id
    where n.deleted_at is null
      and not exists (
        select 1
        from hidden_pages hp
        where hp.walkthrough_id = n.walkthrough_id
          and hp.floor_id = n.floor_id
          and hp.page_index = to_jsonb(coalesce(n.page_index, 0))
      )
    group by n.walkthrough_id
  ),
  note_counts as (
    select n.walkthrough_id, count(*)::integer as notes_count
    from public.notes n
    join visible_walkthroughs vw on vw.id = n.walkthrough_id
    where n.deleted_at is null
    group by n.walkthrough_id
  ),
  photo_counts as (
    select m.walkthrough_id, count(*)::integer as photos_count
    from public.media_assets m
    join visible_walkthroughs vw on vw.id = m.walkthrough_id
    where m.deleted_at is null
      and m.kind = 'photo'
    group by m.walkthrough_id
  ),
  audio_totals as (
    select
      a.walkthrough_id,
      coalesce(sum(a.duration_ms), 0)::bigint as audio_ms
    from public.audio_recordings a
    join visible_walkthroughs vw on vw.id = a.walkthrough_id
    where a.deleted_at is null
      and a.ended_at is not null
    group by a.walkthrough_id
  ),
  thumbnail_candidates as (
    select
      f.walkthrough_id,
      fa.id,
      fa.kind,
      fa.format,
      fa.storage_path,
      fa.original_filename,
      fa.width,
      fa.height,
      row_number() over (
        partition by f.walkthrough_id
        order by
          f.level_index asc,
          f.created_at asc,
          f.id asc,
          case when fa.id = f.active_asset_id then 0 else 1 end,
          fa.created_at asc,
          fa.id asc
      ) as asset_rank
    from public.floors f
    join visible_walkthroughs vw on vw.id = f.walkthrough_id
    join public.floor_assets fa on fa.floor_id = f.id
    where f.deleted_at is null
      and fa.deleted_at is null
  )
  select
    vw.id,
    vw.name,
    vw.address,
    vw.status,
    vw.updated_at,
    vw.owner_id,
    coalesce(fc.floors_count, 0) as floors_count,
    coalesce(nc.nodes_count, 0) as nodes_count,
    coalesce(ntc.notes_count, 0) as notes_count,
    coalesce(pc.photos_count, 0) as photos_count,
    coalesce(aud.audio_ms, 0) as audio_ms,
    tc.format as file_format,
    tc.id as thumbnail_asset_id,
    tc.kind as thumbnail_asset_kind,
    tc.format as thumbnail_asset_format,
    tc.storage_path as thumbnail_asset_storage_path,
    tc.original_filename as thumbnail_asset_original_filename,
    tc.width as thumbnail_asset_width,
    tc.height as thumbnail_asset_height
  from visible_walkthroughs vw
  left join floor_counts fc on fc.walkthrough_id = vw.id
  left join node_counts nc on nc.walkthrough_id = vw.id
  left join note_counts ntc on ntc.walkthrough_id = vw.id
  left join photo_counts pc on pc.walkthrough_id = vw.id
  left join audio_totals aud on aud.walkthrough_id = vw.id
  left join thumbnail_candidates tc
    on tc.walkthrough_id = vw.id
   and tc.asset_rank = 1
  order by vw.updated_at desc, vw.id desc;
$$;
