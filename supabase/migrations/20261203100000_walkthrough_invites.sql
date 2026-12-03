-- Walkthru invites by email (#645).
--
-- The Share dialog's "Invite by email" only wrote a `walkthrough_shares`
-- row: no email went out, the owner never saw the invite again, and the
-- invitee opened a full editor whose every change failed. This makes an
-- invite a real grant, the way Survey's document invites work:
--   - an invite is Viewer or Editor (`role`);
--   - the owner sees when it was last sent and whether the person has opened
--     it (`last_sent_at`, `send_count`, `accepted_at`);
--   - the invitee claims their invites once signed in with the invited email
--     (`public.claim_my_walkthrough_shares()`);
--   - `public.current_user_walkthrough_share_role(uuid)` tells the app
--     whether the signed-in person reaches a walk through an invite, and as
--     what;
--   - a claimed Editor invite writes like a Company member through both
--     write checks. A Viewer invite still only reads.
--
-- Live Walkthru runs on Survey's database in schema `walkthru`; the live
-- copy of this file is Survey's
-- `supabase/migrations/20261203100000_walkthru_walkthrough_invites.sql`.
begin;

do $walkthrough_invites$
begin
  if to_regclass('public.walkthroughs') is null
     or to_regclass('public.walkthrough_shares') is null
     or to_regclass('public.organization_members') is null
     or to_regclass('public.walkthrough_guests') is null
     or to_regclass('public.walkthrough_guest_links') is null
     or to_regprocedure('private.user_has_live_guest_grant(uuid,uuid)') is null then
    raise notice 'Walkthru invites skipped: walkthrough tables are missing';
    return;
  end if;

  alter table public.walkthrough_shares
    add column if not exists last_sent_at timestamptz,
    add column if not exists send_count integer not null default 0,
    add column if not exists accepted_at timestamptz,
    add column if not exists expires_at timestamptz;

  -- An invite nobody has opened ends after 7 days; sending it again renews
  -- it. Open invites already on file get a fresh 7 days.
  alter table public.walkthrough_shares
    alter column expires_at set default (now() + interval '7 days');
  update public.walkthrough_shares
  set expires_at = now() + interval '7 days'
  where expires_at is null
    and revoked_at is null
    and invitee_user_id is null
    and accepted_at is null;

  alter table public.walkthrough_shares
    drop constraint if exists walkthrough_shares_role_check;
  alter table public.walkthrough_shares
    add constraint walkthrough_shares_role_check
    check (role in ('viewer', 'editor'));

  execute $sql$
create or replace function private.user_has_walkthrough_edit_invite(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $fn$
  select p_user_id is not null
    and p_walkthrough_id is not null
    and exists (
      select 1
      from public.walkthrough_shares s
      where s.walkthrough_id = p_walkthrough_id
        and s.invitee_user_id = p_user_id
        and s.role = 'editor'
        and s.revoked_at is null
    );
$fn$;

revoke all on function private.user_has_walkthrough_edit_invite(uuid, uuid)
  from public, anon, authenticated;

create or replace function private.user_can_write_walkthrough(
  p_user_id uuid,
  p_walkthrough_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $fn$
  select p_user_id is not null
    and p_walkthrough_id is not null
    and exists (
      select 1
      from public.walkthroughs w
      where w.id = p_walkthrough_id
        and w.deleted_at is null
        and (
          (w.organization_id is null and w.owner_id = p_user_id)
          or (w.organization_id is not null and exists (
            select 1
            from public.organization_members m
            where m.organization_id = w.organization_id
              and m.user_id = p_user_id
              and m.status = 'active'
          ))
          or private.user_has_live_guest_grant(p_user_id, w.id)
          or private.user_has_walkthrough_edit_invite(p_user_id, w.id)
        )
    );
$fn$;

create or replace function private.lock_actor_walkthrough_write_access(
  p_actor_id uuid,
  p_walkthrough_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $fn$
declare
  v_owner_id uuid;
  v_organization_id uuid;
begin
  select w.owner_id, w.organization_id
    into v_owner_id, v_organization_id
  from public.walkthroughs w
  where w.id = p_walkthrough_id and w.deleted_at is null
  for share;
  if not found then
    raise exception 'walkthrough write authorization failed'
      using errcode = '42501';
  end if;

  -- A live guest of this walkthrough writes like a member; the link row is
  -- locked so turning it off waits for this write.
  perform 1
  from public.walkthrough_guests g
  join public.walkthrough_guest_links l on l.id = g.link_id
  where g.user_id = p_actor_id
    and g.walkthrough_id = p_walkthrough_id
    and l.walkthrough_id = p_walkthrough_id
    and l.revoked_at is null
    and l.expires_at > now()
  for share of l;
  if found then
    return v_organization_id;
  end if;

  -- A live Editor invite writes like a member too; the invite row is locked
  -- so removing it or making it Viewer waits for this write.
  perform 1
  from public.walkthrough_shares s
  where s.walkthrough_id = p_walkthrough_id
    and s.invitee_user_id = p_actor_id
    and s.role = 'editor'
    and s.revoked_at is null
  for share of s;
  if found then
    return v_organization_id;
  end if;

  if v_organization_id is null then
    if v_owner_id is distinct from p_actor_id then
      raise exception 'walkthrough write authorization failed'
        using errcode = '42501';
    end if;
  else
    perform 1
    from public.organization_members m
    where m.organization_id = v_organization_id
      and m.user_id = p_actor_id
      and m.status = 'active'
    for share;
    if not found then
      raise exception 'walkthrough write authorization failed'
        using errcode = '42501';
    end if;
  end if;

  return v_organization_id;
end;
$fn$;

-- Keep Walkthru's manager guard for both share tables. The claim RPC can
-- complete only this one row transition, and direct updates still use RLS.
create or replace function private.enforce_share_owner_owns_walkthrough()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, pg_temp
as $fn$
declare
  v_actor_id uuid := (select auth.uid());
begin
  if private.is_trusted_audio_server_request() then
    return new;
  end if;
  if exists (
    select 1 from private.walkthrough_upload_scaffolds pending
    where pending.walkthrough_id = new.walkthrough_id
      and pending.status = 'pending'
  ) then
    raise exception 'pending upload scaffold is server-managed'
      using errcode = '42501';
  end if;
  if v_actor_id is null
     or not private.user_can_manage_walkthrough(v_actor_id, new.walkthrough_id) then
    if tg_op = 'UPDATE' and tg_relid = 'public.walkthrough_shares'::regclass then
      if old.invitee_user_id is null
         and old.accepted_at is null
         and old.revoked_at is null
         and old.expires_at > now()
         and new.invitee_user_id = v_actor_id
         and new.accepted_at = now()
         and (to_jsonb(new) - array['invitee_user_id', 'accepted_at'])
             = (to_jsonb(old) - array['invitee_user_id', 'accepted_at'])
         and exists (
           select 1 from auth.users u
           where u.id = v_actor_id
             and u.email_confirmed_at is not null
             and lower(u.email::text) = lower(old.invitee_email::text)
             and lower(u.email::text) = lower(auth.jwt() ->> 'email')
         )
         and exists (
           select 1 from public.walkthroughs w
           where w.id = old.walkthrough_id and w.deleted_at is null
         ) then
        return new;
      end if;
    end if;
    raise exception 'actor cannot manage walkthrough sharing' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if new.owner_id is distinct from v_actor_id then
      raise exception 'share owner must match actor' using errcode = '42501';
    end if;
  elsif new.id is distinct from old.id
     or new.walkthrough_id is distinct from old.walkthrough_id
     or new.owner_id is distinct from old.owner_id then
    raise exception 'share identity is immutable' using errcode = '42501';
  end if;

  return new;
end;
$fn$;

revoke all on function private.enforce_share_owner_owns_walkthrough()
  from public, anon, authenticated;

create or replace function public.claim_my_walkthrough_shares()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(nullif(auth.jwt() ->> 'email', ''));
  v_count integer := 0;
begin
  if v_user_id is null or v_email is null then
    return 0;
  end if;
  -- Only a confirmed email can claim an invite sent to it.
  if not exists (
    select 1 from auth.users u
    where u.id = v_user_id
      and lower(u.email::text) = v_email
      and u.email_confirmed_at is not null
  ) then
    return 0;
  end if;

  update public.walkthrough_shares s
  set invitee_user_id = v_user_id,
      accepted_at = now()
  where s.revoked_at is null
    and lower(s.invitee_email::text) = v_email
    and s.invitee_user_id is null
    and s.accepted_at is null
    and s.expires_at > now()
    and exists (
      select 1 from public.walkthroughs w
      where w.id = s.walkthrough_id and w.deleted_at is null
    );
  get diagnostics v_count = row_count;
  return v_count;
end;
$fn$;

revoke all on function public.claim_my_walkthrough_shares() from public, anon;
grant execute on function public.claim_my_walkthrough_shares() to authenticated;

create or replace function public.current_user_walkthrough_share_role(
  p_walkthrough_id uuid
)
returns text
language sql
stable
security definer
set search_path = ''
as $fn$
  select case
      when bool_or(s.role = 'editor' and s.invitee_user_id = auth.uid()) then 'editor'
      when count(*) > 0 then 'viewer'
      else null
    end
  from public.walkthrough_shares s
  join public.walkthroughs w on w.id = s.walkthrough_id
  where s.walkthrough_id = p_walkthrough_id
    and w.deleted_at is null
    and s.revoked_at is null
    and auth.uid() is not null
    and (
      s.invitee_user_id = auth.uid()
      or (
        s.invitee_user_id is null
        and lower(s.invitee_email::text) = lower(auth.jwt() ->> 'email')
        and coalesce(s.expires_at, '-infinity'::timestamptz) > now()
      )
    );
$fn$;

revoke all on function public.current_user_walkthrough_share_role(uuid) from public, anon;
grant execute on function public.current_user_walkthrough_share_role(uuid) to authenticated;

-- Read access through an invite: a claimed invite, or an open one to the
-- caller's email that has not ended.
create or replace function private.current_user_has_active_walkthrough_share(
  p_walkthrough_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $fn$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.walkthrough_shares s
      join public.walkthroughs w on w.id = s.walkthrough_id
      where s.walkthrough_id = p_walkthrough_id
        and w.deleted_at is null
        and s.revoked_at is null
        and (
          s.invitee_user_id = (select auth.uid())
          or (
            s.invitee_user_id is null
            and lower(s.invitee_email::text) = lower((select auth.jwt() ->> 'email'))
            and coalesce(s.expires_at, '-infinity'::timestamptz) > now()
          )
        )
    );
$fn$;

comment on function public.claim_my_walkthrough_shares() is
  'Walkthru invites: ties live invites sent to the caller''s confirmed email to their account.';
comment on function public.current_user_walkthrough_share_role(uuid) is
  'Walkthru invites: viewer or editor when the caller reaches the walk through an invite, else null. Editor needs a claimed invite.';
  $sql$;
end
$walkthrough_invites$;

notify pgrst, 'reload schema';

commit;
