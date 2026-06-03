create table if not exists public.template_share_invites (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_email extensions.citext,
  recipient_email extensions.citext not null,
  kind text not null check (kind in ('template', 'category')),
  source_template_id uuid references public.templates(id) on delete set null,
  source_node_type_id uuid references public.node_types(id) on delete set null,
  payload jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists template_share_invites_sender_idx
  on public.template_share_invites(sender_id, created_at desc);

create index if not exists template_share_invites_recipient_status_idx
  on public.template_share_invites(recipient_email, status, created_at desc);

create index if not exists template_share_invites_source_template_idx
  on public.template_share_invites(source_template_id)
  where source_template_id is not null;

create index if not exists template_share_invites_source_node_type_idx
  on public.template_share_invites(source_node_type_id)
  where source_node_type_id is not null;

drop trigger if exists set_template_share_invites_updated_at
  on public.template_share_invites;
create trigger set_template_share_invites_updated_at
  before update on public.template_share_invites
  for each row execute function app_private.set_updated_at();

alter table public.template_share_invites enable row level security;

revoke all on public.template_share_invites from anon;
grant select, insert, update on public.template_share_invites to authenticated;

drop policy if exists template_share_invites_sender_select
  on public.template_share_invites;
create policy template_share_invites_sender_select
  on public.template_share_invites
  for select to authenticated
  using (sender_id = (select auth.uid()));

drop policy if exists template_share_invites_recipient_select
  on public.template_share_invites;
create policy template_share_invites_recipient_select
  on public.template_share_invites
  for select to authenticated
  using (lower(recipient_email::text) = lower((select auth.jwt() ->> 'email')));

drop policy if exists template_share_invites_sender_insert
  on public.template_share_invites;
create policy template_share_invites_sender_insert
  on public.template_share_invites
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and status = 'pending'
  );

drop policy if exists template_share_invites_sender_update
  on public.template_share_invites;
create policy template_share_invites_sender_update
  on public.template_share_invites
  for update to authenticated
  using (sender_id = (select auth.uid()))
  with check (sender_id = (select auth.uid()));

drop policy if exists template_share_invites_recipient_update
  on public.template_share_invites;
create policy template_share_invites_recipient_update
  on public.template_share_invites
  for update to authenticated
  using (
    status = 'pending'
    and lower(recipient_email::text) = lower((select auth.jwt() ->> 'email'))
  )
  with check (
    lower(recipient_email::text) = lower((select auth.jwt() ->> 'email'))
    and accepted_by = (select auth.uid())
  );

drop policy if exists walkthrough_assets_template_share_source_select
  on storage.objects;
create policy walkthrough_assets_template_share_source_select
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'walkthrough-assets'
    and exists (
      select 1
      from public.template_share_invites invite
      where invite.status = 'pending'
        and lower(invite.recipient_email::text) = lower((select auth.jwt() ->> 'email'))
        and (
          invite.payload #>> '{nodeType,icon_storage_path}' = storage.objects.name
          or exists (
            select 1
            from jsonb_array_elements(coalesce(invite.payload -> 'nodeTypes', '[]'::jsonb)) as node_type
            where node_type ->> 'icon_storage_path' = storage.objects.name
          )
        )
    )
  );
