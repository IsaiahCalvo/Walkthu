create extension if not exists "pgcrypto";
create extension if not exists "citext";

create schema if not exists app_private;

create or replace function app_private.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function app_private.create_profile_for_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do update set
    email = excluded.email,
    updated_at = now();

  return new;
end;
$$;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email citext unique,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.walkthroughs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  name text not null check (length(trim(name)) > 0),
  address text,
  status text not null default 'draft' check (status in ('draft', 'field-ready', 'capturing', 'review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.walkthrough_shares (
  id uuid primary key default gen_random_uuid(),
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  invitee_user_id uuid references auth.users(id) on delete cascade,
  invitee_email citext not null,
  role text not null default 'viewer' check (role = 'viewer'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (walkthrough_id, invitee_email)
);

create table public.floors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  name text not null,
  level_index integer not null default 0,
  active_asset_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.floor_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null references public.floors(id) on delete cascade,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  kind text not null check (kind in ('source', 'raster', 'overhead')),
  format text not null check (format in ('pdf', 'png', 'jpeg', 'webp')),
  storage_path text not null unique,
  original_filename text not null,
  width integer,
  height integer,
  source_asset_id uuid references public.floor_assets(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.floors
  add constraint floors_active_asset_id_fkey
  foreign key (active_asset_id)
  references public.floor_assets(id)
  on delete set null
  deferrable initially deferred;

create table public.node_types (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid references public.walkthroughs(id) on delete cascade,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  name text not null,
  color text,
  icon_storage_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.nodes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null references public.floors(id) on delete cascade,
  node_type_id uuid references public.node_types(id) on delete set null,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  title text not null,
  x numeric(12, 4) not null,
  y numeric(12, 4) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  floor_id uuid references public.floors(id) on delete set null,
  node_id uuid references public.nodes(id) on delete set null,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  input_kind text not null check (input_kind in ('typed', 'freehand')),
  text text,
  drawing_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.note_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  note_id uuid not null references public.notes(id) on delete cascade,
  node_id uuid not null references public.nodes(id) on delete cascade,
  selection jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  floor_id uuid references public.floors(id) on delete set null,
  node_id uuid references public.nodes(id) on delete set null,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  kind text not null check (kind in ('photo', 'video')),
  storage_path text not null unique,
  local_path text,
  captured_at_ms integer not null check (captured_at_ms >= 0),
  audio_start_ms integer check (audio_start_ms >= 0),
  audio_end_ms integer check (audio_end_ms >= 0),
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (audio_start_ms is null or audio_end_ms is null or audio_end_ms >= audio_start_ms)
);

create table public.audio_recordings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  client_id text not null,
  version integer not null default 1 check (version > 0),
  storage_path text not null unique,
  local_path text,
  duration_ms integer check (duration_ms is null or duration_ms >= 0),
  started_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.audio_ranges (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  recording_id uuid not null references public.audio_recordings(id) on delete cascade,
  node_id uuid references public.nodes(id) on delete cascade,
  media_asset_id uuid references public.media_assets(id) on delete cascade,
  start_ms integer not null check (start_ms >= 0),
  end_ms integer not null check (end_ms > start_ms),
  duration_ms integer generated always as (end_ms - start_ms) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (node_id is not null or media_asset_id is not null)
);

create table public.sync_operations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid references public.walkthroughs(id) on delete cascade,
  entity text not null,
  entity_id uuid not null,
  operation text not null check (operation in ('insert', 'update', 'delete', 'upload')),
  payload jsonb not null default '{}'::jsonb,
  local_version integer not null check (local_version > 0),
  status text not null default 'queued' check (status in ('queued', 'syncing', 'synced', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid references public.walkthroughs(id) on delete cascade,
  entity text not null,
  entity_id uuid not null,
  local_version integer not null,
  remote_version integer not null,
  local_snapshot jsonb not null,
  remote_snapshot jsonb not null,
  status text not null default 'unresolved' check (status in ('unresolved', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.transcripts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  recording_id uuid references public.audio_recordings(id) on delete set null,
  kind text not null check (kind in ('raw', 'cleaned')),
  storage_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.action_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  transcript_id uuid references public.transcripts(id) on delete set null,
  title text not null,
  status text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.movement_paths (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  floor_id uuid not null references public.floors(id) on delete cascade,
  anchor_node_id uuid references public.nodes(id) on delete set null,
  path_storage_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index walkthroughs_owner_id_idx on public.walkthroughs(owner_id);
create index walkthrough_shares_walkthrough_id_idx on public.walkthrough_shares(walkthrough_id);
create index walkthrough_shares_invitee_user_id_idx on public.walkthrough_shares(invitee_user_id);
create index walkthrough_shares_invitee_email_idx on public.walkthrough_shares(invitee_email);
create index floors_walkthrough_id_idx on public.floors(walkthrough_id);
create index floors_owner_id_idx on public.floors(owner_id);
create index floor_assets_walkthrough_id_idx on public.floor_assets(walkthrough_id);
create index floor_assets_floor_id_idx on public.floor_assets(floor_id);
create index floor_assets_source_asset_id_idx on public.floor_assets(source_asset_id);
create index node_types_walkthrough_id_idx on public.node_types(walkthrough_id);
create index node_types_owner_id_idx on public.node_types(owner_id);
create index nodes_walkthrough_id_idx on public.nodes(walkthrough_id);
create index nodes_floor_id_idx on public.nodes(floor_id);
create index nodes_node_type_id_idx on public.nodes(node_type_id);
create index notes_walkthrough_id_idx on public.notes(walkthrough_id);
create index notes_floor_id_idx on public.notes(floor_id);
create index notes_node_id_idx on public.notes(node_id);
create index note_links_walkthrough_id_idx on public.note_links(walkthrough_id);
create index note_links_note_id_idx on public.note_links(note_id);
create index note_links_node_id_idx on public.note_links(node_id);
create index media_assets_walkthrough_id_idx on public.media_assets(walkthrough_id);
create index media_assets_floor_id_idx on public.media_assets(floor_id);
create index media_assets_node_id_idx on public.media_assets(node_id);
create index audio_recordings_walkthrough_id_idx on public.audio_recordings(walkthrough_id);
create unique index audio_recordings_one_master_per_walkthrough_idx
  on public.audio_recordings(walkthrough_id)
  where deleted_at is null;
create index audio_ranges_walkthrough_id_idx on public.audio_ranges(walkthrough_id);
create index audio_ranges_recording_id_idx on public.audio_ranges(recording_id);
create index audio_ranges_node_id_idx on public.audio_ranges(node_id);
create index audio_ranges_media_asset_id_idx on public.audio_ranges(media_asset_id);
create index sync_operations_owner_id_idx on public.sync_operations(owner_id);
create index sync_operations_walkthrough_id_idx on public.sync_operations(walkthrough_id);
create index sync_conflicts_owner_id_idx on public.sync_conflicts(owner_id);
create index sync_conflicts_walkthrough_id_idx on public.sync_conflicts(walkthrough_id);
create index transcripts_walkthrough_id_idx on public.transcripts(walkthrough_id);
create index action_items_walkthrough_id_idx on public.action_items(walkthrough_id);
create index movement_paths_walkthrough_id_idx on public.movement_paths(walkthrough_id);
create index movement_paths_floor_id_idx on public.movement_paths(floor_id);
create index templates_owner_id_idx on public.templates(owner_id);

create trigger set_profiles_updated_at before update on public.profiles
  for each row execute function app_private.set_updated_at();
create trigger set_walkthroughs_updated_at before update on public.walkthroughs
  for each row execute function app_private.set_updated_at();
create trigger set_walkthrough_shares_updated_at before update on public.walkthrough_shares
  for each row execute function app_private.set_updated_at();
create trigger set_floors_updated_at before update on public.floors
  for each row execute function app_private.set_updated_at();
create trigger set_floor_assets_updated_at before update on public.floor_assets
  for each row execute function app_private.set_updated_at();
create trigger set_node_types_updated_at before update on public.node_types
  for each row execute function app_private.set_updated_at();
create trigger set_nodes_updated_at before update on public.nodes
  for each row execute function app_private.set_updated_at();
create trigger set_notes_updated_at before update on public.notes
  for each row execute function app_private.set_updated_at();
create trigger set_note_links_updated_at before update on public.note_links
  for each row execute function app_private.set_updated_at();
create trigger set_media_assets_updated_at before update on public.media_assets
  for each row execute function app_private.set_updated_at();
create trigger set_audio_recordings_updated_at before update on public.audio_recordings
  for each row execute function app_private.set_updated_at();
create trigger set_audio_ranges_updated_at before update on public.audio_ranges
  for each row execute function app_private.set_updated_at();
create trigger set_sync_operations_updated_at before update on public.sync_operations
  for each row execute function app_private.set_updated_at();
create trigger set_transcripts_updated_at before update on public.transcripts
  for each row execute function app_private.set_updated_at();
create trigger set_action_items_updated_at before update on public.action_items
  for each row execute function app_private.set_updated_at();
create trigger set_movement_paths_updated_at before update on public.movement_paths
  for each row execute function app_private.set_updated_at();
create trigger set_templates_updated_at before update on public.templates
  for each row execute function app_private.set_updated_at();

drop trigger if exists create_profile_for_user on auth.users;
create trigger create_profile_for_user
  after insert or update of email, raw_user_meta_data on auth.users
  for each row execute function app_private.create_profile_for_user();

alter table public.profiles enable row level security;
alter table public.walkthroughs enable row level security;
alter table public.walkthrough_shares enable row level security;
alter table public.floors enable row level security;
alter table public.floor_assets enable row level security;
alter table public.node_types enable row level security;
alter table public.nodes enable row level security;
alter table public.notes enable row level security;
alter table public.note_links enable row level security;
alter table public.media_assets enable row level security;
alter table public.audio_recordings enable row level security;
alter table public.audio_ranges enable row level security;
alter table public.sync_operations enable row level security;
alter table public.sync_conflicts enable row level security;
alter table public.transcripts enable row level security;
alter table public.action_items enable row level security;
alter table public.movement_paths enable row level security;
alter table public.templates enable row level security;

create policy profiles_owner_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_owner_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy walkthroughs_owner_all on public.walkthroughs
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy walkthroughs_shared_select on public.walkthroughs
  for select to authenticated
  using (
    exists (
      select 1
      from public.walkthrough_shares shares
      where shares.walkthrough_id = walkthroughs.id
        and shares.revoked_at is null
        and (
          shares.invitee_user_id = (select auth.uid())
          or lower(shares.invitee_email::text) = lower((select auth.jwt() ->> 'email'))
        )
    )
  );

create policy walkthrough_shares_owner_all on public.walkthrough_shares
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy walkthrough_shares_invitee_select on public.walkthrough_shares
  for select to authenticated
  using (
    revoked_at is null
    and (
      invitee_user_id = (select auth.uid())
      or lower(invitee_email::text) = lower((select auth.jwt() ->> 'email'))
    )
  );

create policy floors_owner_all on public.floors
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy floor_assets_owner_all on public.floor_assets
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy node_types_owner_all on public.node_types
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy nodes_owner_all on public.nodes
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy notes_owner_all on public.notes
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy note_links_owner_all on public.note_links
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy media_assets_owner_all on public.media_assets
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy audio_recordings_owner_all on public.audio_recordings
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy audio_ranges_owner_all on public.audio_ranges
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy sync_operations_owner_all on public.sync_operations
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy sync_conflicts_owner_all on public.sync_conflicts
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy transcripts_owner_all on public.transcripts
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy action_items_owner_all on public.action_items
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy movement_paths_owner_all on public.movement_paths
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy templates_owner_all on public.templates
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy floors_shared_select on public.floors
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = floors.walkthrough_id));
create policy floor_assets_shared_select on public.floor_assets
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = floor_assets.walkthrough_id));
create policy node_types_shared_select on public.node_types
  for select to authenticated
  using (walkthrough_id is not null and exists (select 1 from public.walkthroughs w where w.id = node_types.walkthrough_id));
create policy nodes_shared_select on public.nodes
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = nodes.walkthrough_id));
create policy notes_shared_select on public.notes
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = notes.walkthrough_id));
create policy note_links_shared_select on public.note_links
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = note_links.walkthrough_id));
create policy media_assets_shared_select on public.media_assets
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = media_assets.walkthrough_id));
create policy audio_recordings_shared_select on public.audio_recordings
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = audio_recordings.walkthrough_id));
create policy audio_ranges_shared_select on public.audio_ranges
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = audio_ranges.walkthrough_id));
create policy transcripts_shared_select on public.transcripts
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = transcripts.walkthrough_id));
create policy action_items_shared_select on public.action_items
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = action_items.walkthrough_id));
create policy movement_paths_shared_select on public.movement_paths
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = movement_paths.walkthrough_id));

insert into storage.buckets (id, name, public, file_size_limit)
values ('walkthrough-assets', 'walkthrough-assets', false, 1073741824)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit;

create policy walkthrough_assets_owner_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy walkthrough_assets_shared_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and exists (
      select 1
      from public.walkthroughs w
      where w.id::text = (storage.foldername(name))[2]
    )
  );

create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy walkthrough_assets_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
