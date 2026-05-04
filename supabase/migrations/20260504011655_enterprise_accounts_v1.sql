create schema if not exists private;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0 and length(name) <= 120),
  slug text not null,
  plan text not null default 'enterprise' check (plan = 'enterprise'),
  billing_status text not null default 'pending'
    check (billing_status in ('pending', 'active', 'past_due', 'cancelled')),
  stripe_customer_id text,
  stripe_subscription_id text,
  seat_count integer not null default 3 check (seat_count >= 1),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists organizations_slug_idx on public.organizations(slug);
create index if not exists organizations_created_by_idx on public.organizations(created_by);
create index if not exists organizations_stripe_customer_idx on public.organizations(stripe_customer_id);
create index if not exists organizations_stripe_subscription_idx on public.organizations(stripe_subscription_id);

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  email extensions.citext,
  role text not null check (role in ('owner', 'admin', 'member')),
  status text not null default 'active' check (status in ('active', 'removed')),
  joined_at timestamptz default now(),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index if not exists organization_members_org_idx on public.organization_members(organization_id);
create index if not exists organization_members_user_idx on public.organization_members(user_id);

create table if not exists public.organization_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  invited_email extensions.citext not null,
  role text not null check (role in ('admin', 'member')),
  token text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  invited_by uuid not null references auth.users(id) on delete cascade,
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, invited_email)
);

create index if not exists organization_invites_org_idx on public.organization_invites(organization_id);
create index if not exists organization_invites_email_idx on public.organization_invites(invited_email);
create index if not exists organization_invites_token_idx on public.organization_invites(token);

create table if not exists public.organization_usage_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  feature text not null,
  quantity integer not null check (quantity >= 0),
  unit text not null,
  source_id uuid,
  source_table text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists organization_usage_events_org_feature_created_idx
  on public.organization_usage_events(organization_id, feature, created_at desc);

alter table public.walkthroughs add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.floors add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.floor_assets add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.node_types add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.nodes add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.notes add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.note_links add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.media_assets add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.audio_recordings add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.audio_ranges add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.transcripts add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.action_items add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.movement_paths add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.templates add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.billing_usage_events add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.annotations add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.transcript_cues add column if not exists organization_id uuid references public.organizations(id) on delete set null;

create index if not exists walkthroughs_organization_id_idx on public.walkthroughs(organization_id);
create index if not exists floors_organization_id_idx on public.floors(organization_id);
create index if not exists floor_assets_organization_id_idx on public.floor_assets(organization_id);
create index if not exists node_types_organization_id_idx on public.node_types(organization_id);
create index if not exists nodes_organization_id_idx on public.nodes(organization_id);
create index if not exists notes_organization_id_idx on public.notes(organization_id);
create index if not exists media_assets_organization_id_idx on public.media_assets(organization_id);
create index if not exists audio_recordings_organization_id_idx on public.audio_recordings(organization_id);
create index if not exists transcripts_organization_id_idx on public.transcripts(organization_id);
create index if not exists action_items_organization_id_idx on public.action_items(organization_id);
create index if not exists templates_organization_id_idx on public.templates(organization_id);
create index if not exists billing_usage_events_organization_id_idx on public.billing_usage_events(organization_id);
create index if not exists annotations_organization_id_idx on public.annotations(organization_id);
create index if not exists transcript_cues_organization_id_idx on public.transcript_cues(organization_id);

create or replace function private.is_org_member(p_organization_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create or replace function private.org_role(p_organization_id uuid)
returns text
language sql
security definer
set search_path = public
stable
as $$
  select m.role
  from public.organization_members m
  where m.organization_id = p_organization_id
    and m.user_id = (select auth.uid())
    and m.status = 'active'
  limit 1;
$$;

create or replace function private.can_manage_org(p_organization_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(private.org_role(p_organization_id) in ('owner', 'admin'), false);
$$;

create or replace function private.can_manage_org_billing(p_organization_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select coalesce(private.org_role(p_organization_id) = 'owner', false);
$$;

revoke all on schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.org_role(uuid) to authenticated;
grant execute on function private.can_manage_org(uuid) to authenticated;
grant execute on function private.can_manage_org_billing(uuid) to authenticated;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_invites enable row level security;
alter table public.organization_usage_events enable row level security;

drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member on public.organizations
  for select to authenticated
  using (created_by = (select auth.uid()) or private.is_org_member(id));

drop policy if exists organizations_insert_creator on public.organizations;
create policy organizations_insert_creator on public.organizations
  for insert to authenticated
  with check (created_by = (select auth.uid()));

drop policy if exists organizations_update_owner on public.organizations;
create policy organizations_update_owner on public.organizations
  for update to authenticated
  using (private.can_manage_org_billing(id))
  with check (private.can_manage_org_billing(id));

drop policy if exists organization_members_select_member on public.organization_members;
create policy organization_members_select_member on public.organization_members
  for select to authenticated
  using (user_id = (select auth.uid()) or private.is_org_member(organization_id));

drop policy if exists organization_members_insert_admin on public.organization_members;
create policy organization_members_insert_admin on public.organization_members
  for insert to authenticated
  with check (private.can_manage_org(organization_id));

drop policy if exists organization_members_update_admin on public.organization_members;
create policy organization_members_update_admin on public.organization_members
  for update to authenticated
  using (private.can_manage_org(organization_id) and role <> 'owner')
  with check (private.can_manage_org(organization_id) and role <> 'owner');

drop policy if exists organization_invites_select_admin_or_self on public.organization_invites;
create policy organization_invites_select_admin_or_self on public.organization_invites
  for select to authenticated
  using (
    private.can_manage_org(organization_id)
    or lower(invited_email::text) = lower((select auth.jwt() ->> 'email'))
  );

drop policy if exists organization_invites_insert_admin on public.organization_invites;
create policy organization_invites_insert_admin on public.organization_invites
  for insert to authenticated
  with check (private.can_manage_org(organization_id) and invited_by = (select auth.uid()));

drop policy if exists organization_invites_update_admin_or_self on public.organization_invites;
create policy organization_invites_update_admin_or_self on public.organization_invites
  for update to authenticated
  using (
    private.can_manage_org(organization_id)
    or lower(invited_email::text) = lower((select auth.jwt() ->> 'email'))
  )
  with check (
    private.can_manage_org(organization_id)
    or lower(invited_email::text) = lower((select auth.jwt() ->> 'email'))
  );

drop policy if exists organization_usage_events_select_member on public.organization_usage_events;
create policy organization_usage_events_select_member on public.organization_usage_events
  for select to authenticated
  using (private.is_org_member(organization_id));

drop policy if exists organization_usage_events_insert_member on public.organization_usage_events;
create policy organization_usage_events_insert_member on public.organization_usage_events
  for insert to authenticated
  with check (private.is_org_member(organization_id));

revoke all on public.organizations from anon;
revoke all on public.organization_members from anon;
revoke all on public.organization_invites from anon;
revoke all on public.organization_usage_events from anon;
grant select, insert, update on public.organizations to authenticated;
grant select, insert, update on public.organization_members to authenticated;
grant select, insert, update on public.organization_invites to authenticated;
grant select, insert on public.organization_usage_events to authenticated;

drop policy if exists walkthroughs_owner_all on public.walkthroughs;
create policy walkthroughs_owner_or_org_all on public.walkthroughs
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists floors_owner_all on public.floors;
create policy floors_owner_or_org_all on public.floors
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists floor_assets_owner_all on public.floor_assets;
create policy floor_assets_owner_or_org_all on public.floor_assets
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists node_types_owner_all on public.node_types;
create policy node_types_owner_or_org_all on public.node_types
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists nodes_owner_all on public.nodes;
create policy nodes_owner_or_org_all on public.nodes
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists notes_owner_all on public.notes;
create policy notes_owner_or_org_all on public.notes
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists note_links_owner_all on public.note_links;
create policy note_links_owner_or_org_all on public.note_links
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists media_assets_owner_all on public.media_assets;
create policy media_assets_owner_or_org_all on public.media_assets
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists audio_recordings_owner_all on public.audio_recordings;
create policy audio_recordings_owner_or_org_all on public.audio_recordings
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists audio_ranges_owner_all on public.audio_ranges;
create policy audio_ranges_owner_or_org_all on public.audio_ranges
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists transcripts_owner_all on public.transcripts;
create policy transcripts_owner_or_org_all on public.transcripts
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists action_items_owner_all on public.action_items;
create policy action_items_owner_or_org_all on public.action_items
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists movement_paths_owner_all on public.movement_paths;
create policy movement_paths_owner_or_org_all on public.movement_paths
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists templates_owner_all on public.templates;
create policy templates_owner_or_org_all on public.templates
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists billing_usage_events_select_own on public.billing_usage_events;
create policy billing_usage_events_select_owner_or_org on public.billing_usage_events
  for select to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists billing_usage_events_insert_own on public.billing_usage_events;
create policy billing_usage_events_insert_owner_or_org on public.billing_usage_events
  for insert to authenticated
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists annotations_owner_select on public.annotations;
drop policy if exists annotations_owner_insert on public.annotations;
drop policy if exists annotations_owner_update on public.annotations;
create policy annotations_owner_or_org_all on public.annotations
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

drop policy if exists transcript_cues_owner_all on public.transcript_cues;
create policy transcript_cues_owner_or_org_all on public.transcript_cues
  for all to authenticated
  using (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)))
  with check (owner_id = (select auth.uid()) or (organization_id is not null and private.is_org_member(organization_id)));

create or replace function public.create_node_with_auto_name(
  p_walkthrough_id uuid,
  p_floor_id uuid,
  p_owner_id uuid,
  p_client_id text,
  p_page_index integer,
  p_x_pct numeric,
  p_y_pct numeric,
  p_node_type_id uuid default null
) returns table (
  id uuid,
  title text,
  page_index integer,
  x_pct numeric,
  y_pct numeric,
  floor_id uuid,
  walkthrough_id uuid,
  node_type_id uuid,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_count integer;
  v_title text;
  v_inserted public.nodes%rowtype;
  v_organization_id uuid;
begin
  select w.organization_id into v_organization_id
  from public.walkthroughs w
  where w.id = p_walkthrough_id
    and w.deleted_at is null;

  if p_node_type_id is not null and not exists (
    select 1
    from public.node_types nt
    where nt.id = p_node_type_id
      and (
        nt.owner_id = p_owner_id
        or (v_organization_id is not null and nt.organization_id = v_organization_id)
      )
      and nt.deleted_at is null
      and (nt.walkthrough_id is null or nt.walkthrough_id = p_walkthrough_id)
  ) then
    raise exception 'Node type not found';
  end if;

  select count(*) + 1 into v_count
    from public.nodes n
    where n.walkthrough_id = p_walkthrough_id
      and n.deleted_at is null;
  v_title := 'Node ' || v_count::text;

  insert into public.nodes as n (
    owner_id, organization_id, walkthrough_id, floor_id, node_type_id, client_id,
    title, page_index, x_pct, y_pct
  ) values (
    p_owner_id, v_organization_id, p_walkthrough_id, p_floor_id, p_node_type_id,
    p_client_id, v_title, p_page_index, p_x_pct, p_y_pct
  )
  returning n.* into v_inserted;

  return query select
    v_inserted.id, v_inserted.title, v_inserted.page_index,
    v_inserted.x_pct, v_inserted.y_pct, v_inserted.floor_id,
    v_inserted.walkthrough_id, v_inserted.node_type_id, v_inserted.updated_at;
end;
$$;
