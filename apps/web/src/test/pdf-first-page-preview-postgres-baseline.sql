alter table public.walkthroughs
  add column client_id text;
alter table public.floors
  add column client_id text,
  add column updated_at timestamptz not null default now();
alter table public.floor_assets
  add column client_id text,
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();

alter table public.floors
  add constraint pdf_preview_test_floors_walkthrough_fkey
  foreign key (walkthrough_id) references public.walkthroughs(id)
  on delete cascade;
alter table public.floor_assets
  add constraint pdf_preview_test_assets_walkthrough_fkey
  foreign key (walkthrough_id) references public.walkthroughs(id)
  on delete cascade,
  add constraint pdf_preview_test_assets_floor_fkey
  foreign key (floor_id) references public.floors(id)
  on delete cascade,
  add constraint floor_assets_source_asset_id_fkey
  foreign key (source_asset_id) references public.floor_assets(id)
  on delete set null;

alter table public.floor_assets enable row level security;
grant insert, update, delete on public.floor_assets to authenticated;
create policy floor_assets_owner_or_org_all on public.floor_assets
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

alter table private.walkthrough_upload_scaffolds
  add column floor_id uuid,
  add column asset_id uuid,
  add column actor_id uuid,
  add column storage_path text,
  add column consumed_at timestamptz,
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();

create schema storage;
create table storage.objects(
  id uuid not null default gen_random_uuid(),
  bucket_id text not null,
  name text not null,
  metadata jsonb,
  updated_at timestamptz not null default now(),
  primary key (bucket_id, name)
);

alter table storage.objects enable row level security;

create or replace function storage.foldername(p_name text)
returns text[]
language sql
immutable
set search_path = pg_catalog
as $$
  select regexp_split_to_array(p_name, '/');
$$;

create or replace function private.current_user_can_write_walkthrough_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public, private
stable
as $$
  select exists (
    select 1
    from public.floor_assets asset
    where asset.storage_path = p_storage_path
      and private.user_can_write_walkthrough((select auth.uid()), asset.walkthrough_id)
  );
$$;

create or replace function private.current_user_can_write_unreferenced_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select not exists (
    select 1 from public.floor_assets asset
    where asset.storage_path = p_storage_path
  );
$$;

grant usage on schema storage to authenticated;
grant select, insert, update, delete on storage.objects to authenticated;
grant execute on function private.current_user_can_write_walkthrough_storage_object(text)
  to authenticated;
grant execute on function private.current_user_can_write_unreferenced_storage_object(text)
  to authenticated;

create policy walkthrough_assets_owner_select on storage.objects
  for select to authenticated using (bucket_id = 'walkthrough-assets');
create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'walkthrough-assets');
create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'walkthrough-assets'
    and private.current_user_can_write_walkthrough_storage_object(name)
  );
create policy walkthrough_assets_collaborator_update on storage.objects
  for update to authenticated using (
    bucket_id = 'walkthrough-assets'
    and private.current_user_can_write_walkthrough_storage_object(name)
  ) with check (
    bucket_id = 'walkthrough-assets'
    and private.current_user_can_write_walkthrough_storage_object(name)
  );

create table public.walkthrough_storage_ledger(
  walkthrough_id uuid not null,
  object_name text not null,
  present boolean not null default true
);

create table public.walkthrough_deletion_tombstones(
  walkthrough_id uuid primary key,
  owner_id uuid not null,
  organization_id uuid,
  object_names text[] not null,
  purge_after timestamptz not null,
  status text not null,
  purge_claim_id uuid,
  purge_lease_expires_at timestamptz,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create table public.node_types(walkthrough_id uuid not null);
create table public.note_links(walkthrough_id uuid not null);
create table public.audio_ranges(walkthrough_id uuid not null);
create table public.movement_paths(walkthrough_id uuid not null);
create table public.annotations(walkthrough_id uuid not null);
create table public.transcript_cues(walkthrough_id uuid not null);
create table public.transcript_insights(walkthrough_id uuid not null);
create table public.tts_assets(walkthrough_id uuid not null);
create table public.ai_jobs(walkthrough_id uuid not null);
create table public.ai_job_attempts(walkthrough_id uuid not null);
create table public.walkthrough_shares(walkthrough_id uuid not null);
create table public.audio_upload_reservations(walkthrough_id uuid not null);
create table public.sync_operations(walkthrough_id uuid not null);
create table public.sync_conflicts(walkthrough_id uuid not null);

create or replace function private.is_trusted_audio_server_request()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select true;
$$;

create or replace function public.create_walkthrough_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_organization_id uuid,
  p_walkthrough_client_id text,
  p_floor_client_id text,
  p_asset_client_id text,
  p_name text,
  p_format text,
  p_storage_path text,
  p_original_filename text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  insert into public.walkthroughs(
    id, owner_id, organization_id, client_id, name, status
  ) values (
    p_walkthrough_id, p_actor_id, p_organization_id,
    p_walkthrough_client_id, p_name, 'field-ready'
  );
  insert into public.floors(
    id, owner_id, organization_id, walkthrough_id, client_id, name,
    level_index, active_asset_id
  ) values (
    p_floor_id, p_actor_id, p_organization_id, p_walkthrough_id,
    p_floor_client_id, p_name, 0, null
  );
  insert into public.floor_assets(
    id, owner_id, organization_id, walkthrough_id, floor_id, client_id,
    kind, format, storage_path, original_filename
  ) values (
    p_asset_id, p_actor_id, p_organization_id, p_walkthrough_id, p_floor_id,
    p_asset_client_id, 'source', p_format, p_storage_path,
    p_original_filename
  );
  insert into private.walkthrough_upload_scaffolds(
    walkthrough_id, floor_id, asset_id, actor_id, storage_path, status
  ) values (
    p_walkthrough_id, p_floor_id, p_asset_id, p_actor_id, p_storage_path,
    'pending'
  );
  return true;
end;
$$;

create or replace function public.rebind_walkthrough_upload_scaffold_path(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  update public.floor_assets
  set storage_path = p_storage_path, updated_at = now()
  where id = p_asset_id
    and walkthrough_id = p_walkthrough_id
    and floor_id = p_floor_id
    and owner_id = p_actor_id
    and kind = 'source'
    and deleted_at is null;
  update private.walkthrough_upload_scaffolds
  set storage_path = p_storage_path, updated_at = now()
  where walkthrough_id = p_walkthrough_id;
  return true;
end;
$$;

create or replace function public.finalize_walkthrough_upload_scaffold(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid,
  p_storage_path text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $$
begin
  perform 1
  from private.walkthrough_upload_scaffolds
  where walkthrough_id = p_walkthrough_id
    and floor_id = p_floor_id
    and asset_id = p_asset_id
    and actor_id = p_actor_id
    and storage_path = p_storage_path
    and status = 'pending';
  if not found then
    raise exception 'upload scaffold is not pending';
  end if;
  update public.floors
  set active_asset_id = p_asset_id, updated_at = now()
  where id = p_floor_id and walkthrough_id = p_walkthrough_id;
  update private.walkthrough_upload_scaffolds
  set status = 'finalized', consumed_at = now(), updated_at = now()
  where walkthrough_id = p_walkthrough_id;
  return true;
end;
$$;

create or replace function public.rollback_unfinished_walkthrough_upload(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_asset_id uuid,
  p_actor_id uuid
)
returns text
language sql
security definer
set search_path = pg_catalog
as $$
  select null::text;
$$;
