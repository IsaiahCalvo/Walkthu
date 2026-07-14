-- Production-shaped surfaces not needed by the KAL-321 baseline but required
-- to execute the complete KAL-187 authorization migration in PGlite.

grant usage on schema private to authenticated, service_role;

alter table public.walkthroughs add column address text;

-- Mirror Supabase's JWT role claim even through nested SECURITY DEFINER calls.
create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'role',
    coalesce(
      nullif(current_setting('request.jwt.claim.role', true), ''),
      current_user::text
    ),
    'email', nullif(current_setting('request.jwt.claim.email', true), '')
  );
$$;

create table public.walkthrough_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  walkthrough_id uuid not null,
  invitee_user_id uuid,
  invitee_email text not null,
  role text not null default 'viewer',
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (walkthrough_id, invitee_email)
);

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  walkthrough_id uuid not null,
  token_hash text not null unique,
  token_prefix text,
  expires_at timestamptz,
  revoked_at timestamptz,
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  invited_email text not null
);

create table public.template_share_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null,
  recipient_email text not null,
  status text not null default 'pending',
  accepted_by uuid
);

create or replace function private.is_org_member(p_organization_id uuid)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select exists (
    select 1
    from public.organization_members member
    where member.organization_id = p_organization_id
      and member.user_id = (select auth.uid())
      and member.status = 'active'
  );
$$;

create or replace function private.can_manage_org(p_organization_id uuid)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select exists (
    select 1
    from public.organization_members member
    where member.organization_id = p_organization_id
      and member.user_id = (select auth.uid())
      and member.status = 'active'
      and member.role in ('owner', 'admin')
  );
$$;

alter table public.organization_invites enable row level security;
alter table public.template_share_invites enable row level security;

create policy organization_invites_select_admin_or_self
  on public.organization_invites
  for select to authenticated
  using (
    private.can_manage_org(organization_id)
    or lower(invited_email) = lower((select auth.jwt() ->> 'email'))
  );

create policy template_share_invites_sender_select
  on public.template_share_invites
  for select to authenticated
  using (sender_id = (select auth.uid()));
create policy template_share_invites_recipient_select
  on public.template_share_invites
  for select to authenticated
  using (lower(recipient_email) = lower((select auth.jwt() ->> 'email')));
create policy template_share_invites_sender_insert
  on public.template_share_invites
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and status = 'pending');
create policy template_share_invites_sender_update
  on public.template_share_invites
  for update to authenticated
  using (sender_id = (select auth.uid()))
  with check (sender_id = (select auth.uid()));
create policy template_share_invites_recipient_update
  on public.template_share_invites
  for update to authenticated
  using (
    status = 'pending'
    and lower(recipient_email) = lower((select auth.jwt() ->> 'email'))
  )
  with check (
    lower(recipient_email) = lower((select auth.jwt() ->> 'email'))
    and accepted_by = (select auth.uid())
  );

grant select on public.organization_invites to authenticated;
grant select, insert, update on public.template_share_invites to authenticated;

create table public.floors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  client_id text,
  name text not null default 'Floor',
  level_index integer not null default 0,
  active_asset_id uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.floor_assets
  add column floor_id uuid,
  add column client_id text,
  add column kind text not null default 'source',
  add column format text,
  add column original_filename text,
  add column updated_at timestamptz not null default now();

create table public.nodes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  deleted_at timestamptz
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  deleted_at timestamptz
);

create table public.note_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  deleted_at timestamptz
);

create table public.annotations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  deleted_at timestamptz
);

create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  surface text not null default 'transcription',
  status text not null default 'running',
  source_table text not null default 'audio_recordings',
  source_id uuid not null,
  source_hash text,
  source_revision text,
  source_updated_at timestamptz,
  deleted_at timestamptz
);

create table public.ai_job_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null,
  owner_id uuid not null,
  organization_id uuid,
  walkthrough_id uuid not null,
  surface text not null default 'transcription',
  status text not null default 'running',
  deleted_at timestamptz
);

create table public.sync_operations (
  id uuid primary key default gen_random_uuid(),
  walkthrough_id uuid
);

create table public.sync_conflicts (
  id uuid primary key default gen_random_uuid(),
  walkthrough_id uuid
);

alter table public.transcripts
  add column kind text not null default 'cleaned',
  add column generation_job_id uuid,
  add column provider text,
  add column model text,
  add column provider_profile text,
  add column source_table text,
  add column source_id uuid,
  add column source_hash text,
  add column source_revision text,
  add column source_updated_at timestamptz,
  add column revision integer not null default 1,
  add column is_current boolean not null default true,
  add column stale_at timestamptz,
  add column superseded_at timestamptz,
  add column edited_at timestamptz,
  add column edit_source text;

alter table public.transcript_cues
  add column cue_index integer not null default 0,
  add column start_ms integer not null default 0,
  add column end_ms integer not null default 1,
  add column text text not null default '';

alter table public.transcript_insights
  add column provider text not null default 'fallback',
  add column model text,
  add column summary text not null default '',
  add column talking_points jsonb not null default '[]'::jsonb,
  add column sections jsonb not null default '[]'::jsonb,
  add column next_steps jsonb not null default '[]'::jsonb,
  add column document_json jsonb not null default '{}'::jsonb,
  add column raw_output jsonb not null default '{}'::jsonb,
  add column generation_job_id uuid,
  add column source_transcript_id uuid,
  add column source_transcript_revision integer,
  add column source_hash text,
  add column provider_profile text,
  add column is_current boolean not null default true,
  add column stale_at timestamptz,
  add column superseded_at timestamptz;

alter table public.action_items
  add column title text not null default '',
  add column status text not null default 'open';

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
  select private.current_user_can_write_walkthrough(p_walkthrough_id);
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
  select private.user_can_read_walkthrough(
    (select auth.uid()), p_walkthrough_id
  );
$$;

create or replace function private.current_user_can_read_walkthrough_storage_object(
  p_storage_path text
)
returns boolean
language sql
security definer
set search_path = pg_catalog, public
stable
as $$
  select false;
$$;

create or replace function private.enforce_share_owner_owns_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
begin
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
  return new;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'floors', 'floor_assets', 'node_types', 'nodes', 'notes', 'note_links',
    'media_assets', 'audio_ranges', 'transcripts', 'action_items',
    'movement_paths', 'annotations', 'transcript_cues',
    'transcript_insights', 'tts_assets'
  ] loop
    execute format('alter table public.%I enable row level security', v_table);
    execute format(
      'create policy %I on public.%I for all to authenticated using (private.current_user_can_write_walkthrough(walkthrough_id)) with check (private.current_user_can_write_walkthrough(walkthrough_id))',
      v_table || '_owner_or_org_all', v_table
    );
    execute format(
      'create trigger enforce_row_owner_can_write_walkthrough before insert or update on public.%I for each row execute function private.enforce_row_owner_can_write_walkthrough()',
      v_table
    );
  end loop;
end;
$$;

create trigger enforce_row_owner_can_write_walkthrough
  before insert or update on public.audio_recordings
  for each row execute function private.enforce_row_owner_can_write_walkthrough();

create trigger enforce_share_owner_owns_walkthrough
  before insert or update on public.walkthrough_shares
  for each row execute function private.enforce_share_owner_owns_walkthrough();
create trigger enforce_share_owner_owns_walkthrough
  before insert or update on public.share_links
  for each row execute function private.enforce_share_owner_owns_walkthrough();

alter table public.walkthrough_shares enable row level security;
alter table public.share_links enable row level security;
alter table public.ai_jobs enable row level security;
alter table public.ai_job_attempts enable row level security;

create policy walkthrough_shares_invitee_select on public.walkthrough_shares
  for select to authenticated
  using (invitee_user_id = (select auth.uid()) and revoked_at is null);
create policy walkthrough_shares_owner_all on public.walkthrough_shares
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy share_links_owner_all on public.share_links
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy ai_jobs_owner_or_org_all on public.ai_jobs
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy ai_job_attempts_owner_or_org_all on public.ai_job_attempts
  for all to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

grant execute on function private.current_user_can_read_walkthrough(uuid),
  private.current_user_can_read_walkthrough_storage_object(text)
  to authenticated;
grant select, insert, update, delete on public.walkthrough_shares,
  public.share_links, public.floors, public.floor_assets, public.node_types,
  public.nodes, public.notes, public.note_links, public.media_assets,
  public.audio_ranges, public.transcripts, public.action_items,
  public.movement_paths, public.annotations, public.transcript_cues,
  public.transcript_insights, public.tts_assets, public.ai_jobs,
  public.ai_job_attempts to authenticated;
grant all on all tables in schema public to service_role;
