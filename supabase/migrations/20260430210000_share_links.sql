-- SHARE-01 / SHARE-02 — Public share links with explicit expiry.
--
-- Adds public.share_links: each row is an unguessable token granting public
-- read access to a single walkthrough until expiry or revocation. Tokens are
-- minted by the owner via createShareLinkAction and resolved at the
-- /shared/<token> route via the SECURITY DEFINER `resolve_share_link` RPC,
-- which deliberately bypasses RLS for unauthenticated callers (anyone with
-- the link is in — that's the design).
--
-- Why SECURITY DEFINER instead of a public SELECT policy: the row contains
-- the owner_id and walkthrough_id. We never want to expose those columns to
-- an anonymous client; a SELECT policy + PostgREST embed would leak the
-- whole row. A function with a fixed return shape (just walkthrough_id) and
-- internal validation is the tighter contract.

create table public.share_links (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz,
  revoked_at timestamptz,
  view_count int not null default 0,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now()
);

create index share_links_token_idx on public.share_links (token)
  where revoked_at is null;
create index share_links_walkthrough_idx on public.share_links (walkthrough_id)
  where revoked_at is null;

alter table public.share_links enable row level security;

-- Owner can manage their own links.
create policy share_links_owner_all on public.share_links
  for all
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- IMPORTANT: there is NO public select policy. Public access goes through
-- public.resolve_share_link below.

-- ---------------------------------------------------------------------------
-- resolve_share_link(token) — SECURITY DEFINER.
-- Returns the walkthrough_id if the token is valid (not revoked, not
-- expired). Increments view_count and stamps last_viewed_at as a side effect.
-- Returns NULL otherwise.
-- ---------------------------------------------------------------------------

create or replace function public.resolve_share_link(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_walkthrough_id uuid;
begin
  update public.share_links
     set view_count = view_count + 1,
         last_viewed_at = now()
   where token = p_token
     and revoked_at is null
     and (expires_at is null or expires_at > now())
  returning walkthrough_id
  into v_walkthrough_id;

  return v_walkthrough_id;
end;
$$;

revoke all on function public.resolve_share_link(text) from public;
grant execute on function public.resolve_share_link(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- get_walkthrough_for_share(walkthrough_id) — SECURITY DEFINER.
-- Returns a stripped-down view of the walkthrough for unauthenticated public
-- share-link viewers. The /shared/<token> server component resolves the
-- token first (above), then calls this with the returned walkthrough_id to
-- bypass the owner-only RLS on `walkthroughs`.
--
-- Returns the same row shape as `walkthroughs` SELECT used by
-- getWalkthroughDetails so the existing WalkthroughViewer can render
-- without per-row column gymnastics. The SECURITY DEFINER function does NOT
-- look at auth.uid() — it trusts the caller already validated the token.
-- ---------------------------------------------------------------------------

create or replace function public.get_walkthrough_for_share(p_walkthrough_id uuid)
returns table (
  id uuid,
  name text,
  address text,
  status text,
  updated_at timestamptz,
  owner_id uuid
)
language sql
security definer
set search_path = public
as $$
  select w.id, w.name, w.address, w.status, w.updated_at, w.owner_id
  from public.walkthroughs w
  where w.id = p_walkthrough_id
    and w.deleted_at is null;
$$;

revoke all on function public.get_walkthrough_for_share(uuid) from public;
grant execute on function public.get_walkthrough_for_share(uuid) to anon, authenticated;
