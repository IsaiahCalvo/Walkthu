begin;

-- KAL-326: one permissive policy per authenticated role/operation. The read
-- predicate is the exact OR of the former write and shared-read policies;
-- write operations retain the KAL-187 canonical write predicate.
do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'action_items',
    'annotations',
    'audio_ranges',
    'floor_assets',
    'floors',
    'media_assets',
    'movement_paths',
    'nodes',
    'note_links',
    'notes',
    'transcript_cues',
    'transcript_insights',
    'transcripts',
    'tts_assets'
  ] loop
    execute format('drop policy if exists %I on public.%I',
      v_table || '_owner_all', v_table);
    execute format('drop policy if exists %I on public.%I',
      v_table || '_owner_or_org_all', v_table);
    execute format('drop policy if exists %I on public.%I',
      v_table || '_shared_select', v_table);
    execute format('drop policy if exists %I on public.%I',
      v_table || '_canonical_read', v_table);
    execute format('drop policy if exists %I on public.%I',
      v_table || '_canonical_insert', v_table);
    execute format('drop policy if exists %I on public.%I',
      v_table || '_canonical_update', v_table);
    execute format('drop policy if exists %I on public.%I',
      v_table || '_canonical_delete', v_table);

    execute format(
      'create policy %I on public.%I for select to authenticated using (private.current_user_can_write_walkthrough(walkthrough_id) or private.current_user_can_read_walkthrough(walkthrough_id))',
      v_table || '_canonical_read', v_table
    );
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.current_user_can_write_walkthrough(walkthrough_id))',
      v_table || '_canonical_insert', v_table
    );
    execute format(
      'create policy %I on public.%I for update to authenticated using (private.current_user_can_write_walkthrough(walkthrough_id)) with check (private.current_user_can_write_walkthrough(walkthrough_id))',
      v_table || '_canonical_update', v_table
    );
    execute format(
      'create policy %I on public.%I for delete to authenticated using (private.current_user_can_write_walkthrough(walkthrough_id))',
      v_table || '_canonical_delete', v_table
    );
  end loop;
end;
$$;

-- KAL-321 deliberately restricts audio recording INSERT attribution and
-- removes client DELETE. Keep that contract while folding shared reads into
-- the one authenticated SELECT policy.
drop policy if exists audio_recordings_owner_all
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_all
  on public.audio_recordings;
drop policy if exists audio_recordings_shared_select
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_select
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_insert
  on public.audio_recordings;
drop policy if exists audio_recordings_owner_or_org_update
  on public.audio_recordings;
drop policy if exists audio_recordings_canonical_read
  on public.audio_recordings;
drop policy if exists audio_recordings_canonical_insert
  on public.audio_recordings;
drop policy if exists audio_recordings_canonical_update
  on public.audio_recordings;
drop policy if exists audio_recordings_canonical_delete
  on public.audio_recordings;

create policy audio_recordings_canonical_read on public.audio_recordings
  for select to authenticated
  using (
    private.current_user_can_write_walkthrough(walkthrough_id)
    or private.current_user_can_read_walkthrough(walkthrough_id)
  );
create policy audio_recordings_canonical_insert on public.audio_recordings
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and private.current_user_can_write_walkthrough(walkthrough_id)
  );
create policy audio_recordings_canonical_update on public.audio_recordings
  for update to authenticated
  using (private.current_user_can_write_walkthrough(walkthrough_id))
  with check (private.current_user_can_write_walkthrough(walkthrough_id));

-- Global node types have no walkthrough_id, so preserve their personal/org
-- predicate while folding shared walkthrough reads into the single SELECT.
drop policy if exists node_types_owner_all on public.node_types;
drop policy if exists node_types_owner_or_org_all on public.node_types;
drop policy if exists node_types_shared_select on public.node_types;
drop policy if exists node_types_canonical_read on public.node_types;
drop policy if exists node_types_canonical_insert on public.node_types;
drop policy if exists node_types_canonical_update on public.node_types;
drop policy if exists node_types_canonical_delete on public.node_types;

create policy node_types_canonical_read on public.node_types
  for select to authenticated
  using (
    (
      walkthrough_id is not null
      and (
        private.current_user_can_write_walkthrough(walkthrough_id)
        or private.current_user_can_read_walkthrough(walkthrough_id)
      )
    )
    or (
      walkthrough_id is null
      and (
        owner_id = (select auth.uid())
        or (
          organization_id is not null
          and private.is_org_member(organization_id)
        )
      )
    )
  );

create policy node_types_canonical_insert on public.node_types
  for insert to authenticated
  with check (
    (
      walkthrough_id is not null
      and private.current_user_can_write_walkthrough(walkthrough_id)
    )
    or (
      walkthrough_id is null
      and (
        owner_id = (select auth.uid())
        or (
          organization_id is not null
          and private.is_org_member(organization_id)
        )
      )
    )
  );

create policy node_types_canonical_update on public.node_types
  for update to authenticated
  using (
    (
      walkthrough_id is not null
      and private.current_user_can_write_walkthrough(walkthrough_id)
    )
    or (
      walkthrough_id is null
      and (
        owner_id = (select auth.uid())
        or (
          organization_id is not null
          and private.is_org_member(organization_id)
        )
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
        or (
          organization_id is not null
          and private.is_org_member(organization_id)
        )
      )
    )
  );

create policy node_types_canonical_delete on public.node_types
  for delete to authenticated
  using (
    (
      walkthrough_id is not null
      and private.current_user_can_write_walkthrough(walkthrough_id)
    )
    or (
      walkthrough_id is null
      and (
        owner_id = (select auth.uid())
        or (
          organization_id is not null
          and private.is_org_member(organization_id)
        )
      )
    )
  );

drop policy if exists walkthrough_shares_owner_all
  on public.walkthrough_shares;
drop policy if exists walkthrough_shares_manager_all
  on public.walkthrough_shares;
drop policy if exists walkthrough_shares_invitee_select
  on public.walkthrough_shares;
drop policy if exists walkthrough_shares_canonical_read
  on public.walkthrough_shares;
drop policy if exists walkthrough_shares_canonical_insert
  on public.walkthrough_shares;
drop policy if exists walkthrough_shares_canonical_update
  on public.walkthrough_shares;
drop policy if exists walkthrough_shares_canonical_delete
  on public.walkthrough_shares;

create policy walkthrough_shares_canonical_read
  on public.walkthrough_shares
  for select to authenticated
  using (
    private.current_user_can_manage_walkthrough(walkthrough_id)
    or (
      revoked_at is null
      and (
        invitee_user_id = (select auth.uid())
        or lower(invitee_email::text) =
          lower((select auth.jwt()) ->> 'email')
      )
    )
  );
create policy walkthrough_shares_canonical_insert
  on public.walkthrough_shares
  for insert to authenticated
  with check (private.current_user_can_manage_walkthrough(walkthrough_id));
create policy walkthrough_shares_canonical_update
  on public.walkthrough_shares
  for update to authenticated
  using (private.current_user_can_manage_walkthrough(walkthrough_id))
  with check (private.current_user_can_manage_walkthrough(walkthrough_id));
create policy walkthrough_shares_canonical_delete
  on public.walkthrough_shares
  for delete to authenticated
  using (private.current_user_can_manage_walkthrough(walkthrough_id));

drop policy if exists template_share_invites_sender_select
  on public.template_share_invites;
drop policy if exists template_share_invites_recipient_select
  on public.template_share_invites;
drop policy if exists template_share_invites_sender_update
  on public.template_share_invites;
drop policy if exists template_share_invites_recipient_update
  on public.template_share_invites;
drop policy if exists template_share_invites_canonical_read
  on public.template_share_invites;
drop policy if exists template_share_invites_canonical_update
  on public.template_share_invites;

create policy template_share_invites_canonical_read
  on public.template_share_invites
  for select to authenticated
  using (
    sender_id = (select auth.uid())
    or lower(recipient_email::text) =
      lower((select auth.jwt()) ->> 'email')
  );
create policy template_share_invites_canonical_update
  on public.template_share_invites
  for update to authenticated
  using (
    sender_id = (select auth.uid())
    or (
      status = 'pending'
      and lower(recipient_email::text) =
        lower((select auth.jwt()) ->> 'email')
    )
  )
  with check (
    sender_id = (select auth.uid())
    or (
      lower(recipient_email::text) =
        lower((select auth.jwt()) ->> 'email')
      and accepted_by = (select auth.uid())
    )
  );

-- The previous form put the JWT extraction inside the subquery. Selecting
-- auth.jwt() first lets the advisor recognize one initialization-plan call.
drop policy if exists organization_invites_select_admin_or_self
  on public.organization_invites;
create policy organization_invites_select_admin_or_self
  on public.organization_invites
  for select to authenticated
  using (
    private.can_manage_org(organization_id)
    or lower(invited_email::text) =
      lower((select auth.jwt()) ->> 'email')
  );

commit;
