-- Harden cross-tenant write boundaries. Browser clients can call Supabase
-- directly with their session token, so parent ownership must be enforced in
-- RLS and as table invariants, not only in server actions.

alter function private.is_org_member(uuid) set search_path = pg_catalog, public;
alter function private.org_role(uuid) set search_path = pg_catalog, public;
alter function private.can_manage_org(uuid) set search_path = pg_catalog, public;
alter function private.can_manage_org_billing(uuid) set search_path = pg_catalog, public;

create or replace function private.user_can_write_walkthrough(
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
        )
    );
$$;

create or replace function private.current_user_can_write_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select private.user_can_write_walkthrough((select auth.uid()), p_walkthrough_id);
$$;

create or replace function private.user_owns_walkthrough(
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
        and w.owner_id = p_user_id
        and w.deleted_at is null
    );
$$;

create or replace function private.current_user_owns_walkthrough(
  p_walkthrough_id uuid
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select private.user_owns_walkthrough((select auth.uid()), p_walkthrough_id);
$$;

revoke all on function private.user_can_write_walkthrough(uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.current_user_can_write_walkthrough(uuid) to authenticated;
revoke all on function private.user_owns_walkthrough(uuid, uuid)
  from public, anon, authenticated;
grant execute on function private.current_user_owns_walkthrough(uuid) to authenticated;

create or replace function private.enforce_share_owner_owns_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.revoked_at is not null then
    return new;
  end if;

  if not private.user_owns_walkthrough(new.owner_id, new.walkthrough_id) then
    raise exception 'share owner must own parent walkthrough' using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function private.enforce_row_owner_can_write_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
  if new.walkthrough_id is null then
    return new;
  end if;

  if new.deleted_at is not null then
    return new;
  end if;

  if not private.user_can_write_walkthrough(new.owner_id, new.walkthrough_id) then
    raise exception 'row owner cannot write parent walkthrough' using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_share_owner_owns_walkthrough()
  from public, anon, authenticated;
revoke all on function private.enforce_row_owner_can_write_walkthrough()
  from public, anon, authenticated;

update public.walkthrough_shares shares
set revoked_at = coalesce(shares.revoked_at, now())
where shares.revoked_at is null
  and not private.user_owns_walkthrough(shares.owner_id, shares.walkthrough_id);

update public.share_links links
set revoked_at = coalesce(links.revoked_at, now())
where links.revoked_at is null
  and not private.user_owns_walkthrough(links.owner_id, links.walkthrough_id);

update public.floors r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.floor_assets r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.node_types r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and r.walkthrough_id is not null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.nodes r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.notes r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.note_links r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.media_assets r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.audio_recordings r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.audio_ranges r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.transcripts r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.action_items r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.movement_paths r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.annotations r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.transcript_cues r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.transcript_insights r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);
update public.tts_assets r set deleted_at = coalesce(r.deleted_at, now())
where r.deleted_at is null and not private.user_can_write_walkthrough(r.owner_id, r.walkthrough_id);

drop trigger if exists enforce_share_owner_owns_walkthrough on public.walkthrough_shares;
create trigger enforce_share_owner_owns_walkthrough
  before insert or update on public.walkthrough_shares
  for each row execute function private.enforce_share_owner_owns_walkthrough();

drop trigger if exists enforce_share_owner_owns_walkthrough on public.share_links;
create trigger enforce_share_owner_owns_walkthrough
  before insert or update on public.share_links
  for each row execute function private.enforce_share_owner_owns_walkthrough();

drop trigger if exists enforce_row_owner_can_write_walkthrough on public.floors;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.floors
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.floor_assets;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.floor_assets
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.node_types;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.node_types
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.nodes;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.nodes
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.notes;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.notes
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.note_links;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.note_links
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.media_assets;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.media_assets
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.audio_recordings;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.audio_recordings
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.audio_ranges;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.audio_ranges
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.transcripts;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.transcripts
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.action_items;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.action_items
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.movement_paths;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.movement_paths
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.annotations;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.annotations
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.transcript_cues;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.transcript_cues
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.transcript_insights;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.transcript_insights
  for each row execute function private.enforce_row_owner_can_write_walkthrough();
drop trigger if exists enforce_row_owner_can_write_walkthrough on public.tts_assets;
create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.tts_assets
  for each row execute function private.enforce_row_owner_can_write_walkthrough();

drop policy if exists walkthroughs_shared_select on public.walkthroughs;
create policy walkthroughs_shared_select on public.walkthroughs
  for select to authenticated
  using (
    exists (
      select 1
      from public.walkthrough_shares shares
      where shares.walkthrough_id = walkthroughs.id
        and shares.revoked_at is null
        and private.user_owns_walkthrough(shares.owner_id, shares.walkthrough_id)
        and (
          shares.invitee_user_id = (select auth.uid())
          or lower(shares.invitee_email::text) = lower((select (auth.jwt() ->> 'email')))
        )
    )
  );

drop policy if exists walkthrough_shares_owner_all on public.walkthrough_shares;
create policy walkthrough_shares_owner_all on public.walkthrough_shares
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    and private.current_user_owns_walkthrough(walkthrough_id)
  )
  with check (
    owner_id = (select auth.uid())
    and private.current_user_owns_walkthrough(walkthrough_id)
  );

drop policy if exists share_links_owner_all on public.share_links;
create policy share_links_owner_all on public.share_links
  for all to authenticated
  using (
    owner_id = (select auth.uid())
    and private.current_user_owns_walkthrough(walkthrough_id)
  )
  with check (
    owner_id = (select auth.uid())
    and private.current_user_owns_walkthrough(walkthrough_id)
  );

drop policy if exists organization_members_insert_admin on public.organization_members;
create policy organization_members_insert_admin on public.organization_members
  for insert to authenticated
  with check (
    private.can_manage_org(organization_id)
    and role in ('admin', 'member')
    and status = 'active'
  );

drop policy if exists organization_members_update_admin on public.organization_members;
create policy organization_members_update_admin on public.organization_members
  for update to authenticated
  using (private.can_manage_org(organization_id) and role <> 'owner')
  with check (
    private.can_manage_org(organization_id)
    and role <> 'owner'
    and status in ('active', 'removed')
  );

drop policy if exists organization_invites_update_admin_or_self on public.organization_invites;
create policy organization_invites_update_admin on public.organization_invites
  for update to authenticated
  using (private.can_manage_org(organization_id))
  with check (
    private.can_manage_org(organization_id)
    and role in ('admin', 'member')
  );

revoke insert, update, delete on public.walkthrough_shares from authenticated;
revoke insert, update, delete on public.share_links from authenticated;
revoke insert, update, delete on public.organization_members from authenticated;
revoke insert, update, delete on public.organization_invites from authenticated;
grant select on public.walkthrough_shares to authenticated;
grant select on public.share_links to authenticated;
grant select on public.organization_members to authenticated;
grant select on public.organization_invites to authenticated;

drop policy if exists floors_owner_all on public.floors;
drop policy if exists floors_owner_or_org_all on public.floors;
create policy floors_owner_or_org_all on public.floors
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists floor_assets_owner_all on public.floor_assets;
drop policy if exists floor_assets_owner_or_org_all on public.floor_assets;
create policy floor_assets_owner_or_org_all on public.floor_assets
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists node_types_owner_all on public.node_types;
drop policy if exists node_types_owner_or_org_all on public.node_types;
create policy node_types_owner_or_org_all on public.node_types
  for all to authenticated
  using (
    (
      walkthrough_id is not null
      and private.current_user_can_write_walkthrough(walkthrough_id)
    )
    or (
      walkthrough_id is null
      and (
        owner_id = (select auth.uid())
        or (organization_id is not null and private.is_org_member(organization_id))
      )
    )
  )
  with check (
    (
      walkthrough_id is not null
      and private.current_user_can_write_walkthrough(walkthrough_id)
    )
    or (
      walkthrough_id is null
      and (
        owner_id = (select auth.uid())
        or (organization_id is not null and private.is_org_member(organization_id))
      )
    )
  );

drop policy if exists nodes_owner_all on public.nodes;
drop policy if exists nodes_owner_or_org_all on public.nodes;
create policy nodes_owner_or_org_all on public.nodes
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists notes_owner_all on public.notes;
drop policy if exists notes_owner_or_org_all on public.notes;
create policy notes_owner_or_org_all on public.notes
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists note_links_owner_all on public.note_links;
drop policy if exists note_links_owner_or_org_all on public.note_links;
create policy note_links_owner_or_org_all on public.note_links
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists media_assets_owner_all on public.media_assets;
drop policy if exists media_assets_owner_or_org_all on public.media_assets;
create policy media_assets_owner_or_org_all on public.media_assets
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists audio_recordings_owner_all on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_all on public.audio_recordings;
create policy audio_recordings_owner_or_org_all on public.audio_recordings
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists audio_ranges_owner_all on public.audio_ranges;
drop policy if exists audio_ranges_owner_or_org_all on public.audio_ranges;
create policy audio_ranges_owner_or_org_all on public.audio_ranges
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists transcripts_owner_all on public.transcripts;
drop policy if exists transcripts_owner_or_org_all on public.transcripts;
create policy transcripts_owner_or_org_all on public.transcripts
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists action_items_owner_all on public.action_items;
drop policy if exists action_items_owner_or_org_all on public.action_items;
create policy action_items_owner_or_org_all on public.action_items
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists movement_paths_owner_all on public.movement_paths;
drop policy if exists movement_paths_owner_or_org_all on public.movement_paths;
create policy movement_paths_owner_or_org_all on public.movement_paths
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists annotations_owner_select on public.annotations;
drop policy if exists annotations_owner_insert on public.annotations;
drop policy if exists annotations_owner_update on public.annotations;
drop policy if exists annotations_owner_or_org_all on public.annotations;
create policy annotations_owner_or_org_all on public.annotations
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists transcript_cues_owner_all on public.transcript_cues;
drop policy if exists transcript_cues_owner_or_org_all on public.transcript_cues;
create policy transcript_cues_owner_or_org_all on public.transcript_cues
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists transcript_insights_owner_all on public.transcript_insights;
drop policy if exists transcript_insights_owner_or_org_all on public.transcript_insights;
create policy transcript_insights_owner_or_org_all on public.transcript_insights
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

drop policy if exists tts_assets_owner_or_org_all on public.tts_assets;
create policy tts_assets_owner_or_org_all on public.tts_assets
  for all to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));
