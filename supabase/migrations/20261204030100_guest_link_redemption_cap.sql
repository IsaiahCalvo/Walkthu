-- Preserve the existing cap on links already sent.
alter table public.walkthrough_guest_links
  add column max_uses integer not null default 50 check (max_uses > 0);
alter table public.walkthrough_guest_links alter column max_uses set default 1;

create or replace function public.redeem_walkthrough_guest_link(p_token text, p_name text)
returns table (walkthrough_id uuid, walkthrough_name text, role text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public, private, extensions
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_link public.walkthrough_guest_links;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g'));
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 60 then
    raise exception 'Type a name of 1 to 60 letters' using errcode = '22023';
  end if;
  select * into v_link from public.walkthrough_guest_links l
   where l.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and l.revoked_at is null
     and l.expires_at > now()
   for update;
  if v_link.id is null then
    raise exception 'This guest link has ended or was turned off' using errcode = '42501';
  end if;
  if (select count(*) from public.walkthrough_guests g
       where g.link_id = v_link.id and g.user_id <> v_uid) >= v_link.max_uses then
    raise exception 'This guest link is full' using errcode = '42501';
  end if;
  insert into public.walkthrough_guests (link_id, walkthrough_id, user_id, display_name)
  values (v_link.id, v_link.walkthrough_id, v_uid, v_name)
  on conflict (link_id, user_id) do update set display_name = excluded.display_name;
  update public.walkthrough_guest_links
     set use_count = use_count + 1, last_used_at = now()
   where id = v_link.id;
  -- A guest session's name is the one they typed (comments and history show it).
  if private.is_guest_session() then
    update public.profiles set display_name = v_name, updated_at = now()
     where id = v_uid;
  end if;
  return query
  select w.id, w.name::text, v_link.role, v_link.expires_at
  from public.walkthroughs w where w.id = v_link.walkthrough_id;
end;
$$;
