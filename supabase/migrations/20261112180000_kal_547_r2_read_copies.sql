-- KAL-547: serve audio recordings and PDFs from a Cloudflare R2 copy
-- (docs/R2-STORAGE.md). Ported from Survey's 20261028090000_pdf_r2_mirror.sql.
--
-- Supabase Storage stays the home of every file, the only place uploads go,
-- and the access check. The web server copies an audio file or PDF into R2 the
-- first time it is read, then hands out short-lived R2 links (downloads from
-- R2 are free) only after the user's own Supabase signing has succeeded.
-- Everything here is service_role only.

begin;
set local lock_timeout = '5s';

-- 1. Copies. A row is made (with the bytes it will hold) when a copy is
-- claimed, and gets src_etag when the copy has landed. A copy is served only
-- while src_etag and size still match storage.objects, so a file rewritten in
-- place is never served stale.
create table if not exists public.r2_object_copies (
  path text primary key,
  size bigint not null check (size >= 0),
  src_etag text,
  claimed_at timestamptz,
  copied_at timestamptz
);
alter table public.r2_object_copies enable row level security;
revoke all on public.r2_object_copies from anon, authenticated;
comment on table public.r2_object_copies is
  'Cloudflare R2 copies of walkthrough-assets objects (KAL-547). size counts against the free-tier cap in r2_claim_copy. service_role only.';

-- 2. Copies to remove. When an object with a copy is deleted or moved, its
-- path lands here and the daily cron deletes the R2 key. A copy waiting here
-- is never served: an R2 link is only signed after the user's Supabase signing
-- of that same path succeeds, which fails for a deleted object.
create table if not exists public.r2_object_deletes (
  path text primary key,
  queued_at timestamptz not null default now()
);
alter table public.r2_object_deletes enable row level security;
revoke all on public.r2_object_deletes from anon, authenticated;
comment on table public.r2_object_deletes is
  'walkthrough-assets paths whose R2 copy must be removed. Filled by a trigger on storage.objects; drained by /api/internal/audio-cleanup. service_role only.';

create or replace function public.queue_r2_object_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.bucket_id is distinct from 'walkthrough-assets' then
    return null;
  end if;
  if tg_op = 'UPDATE'
     and new.name is not distinct from old.name
     and new.bucket_id is not distinct from old.bucket_id then
    return null;
  end if;
  if not exists (select 1 from public.r2_object_copies c where c.path = old.name) then
    return null;
  end if;
  insert into public.r2_object_deletes (path) values (old.name)
  on conflict (path) do update set queued_at = excluded.queued_at;
  return null;
end;
$$;
revoke all on function public.queue_r2_object_delete() from public, anon, authenticated;

drop trigger if exists queue_r2_object_delete on storage.objects;
create trigger queue_r2_object_delete
  after delete or update of name, bucket_id on storage.objects
  for each row execute function public.queue_r2_object_delete();

-- 3. Never past Cloudflare's free tier. R2 bills the card on file past 10 GB
-- stored, 1M Class A (writes) and 10M Class B (reads) operations a month and
-- has no spending cap. Every R2 operation is reserved here first and refused
-- at 80% of each allowance; a refusal makes the server hand out the Supabase
-- link as before. Operations count over a rolling 31 days so the cap holds
-- whatever day Cloudflare's billing month starts.
create table if not exists public.r2_usage_daily (
  day date primary key,
  class_a bigint not null default 0,
  class_b bigint not null default 0
);
alter table public.r2_usage_daily enable row level security;
revoke all on public.r2_usage_daily from anon, authenticated;
comment on table public.r2_usage_daily is
  'Cloudflare R2 operations Walkthru made (or, for signed links, at most caused) each UTC day. service_role only.';

create or replace function public.r2_limits()
returns table (max_bytes bigint, max_class_a bigint, max_class_b bigint)
language sql
immutable
set search_path = ''
as $$
  -- 80% of the free tier: 10 GB (decimal, the smaller reading), 1M Class A, 10M Class B.
  select 8000000000::bigint, 800000::bigint, 8000000::bigint;
$$;

-- Reserves operations if they stay under the caps. false = refused, nothing recorded.
-- Negative amounts refund a reservation the server timed out on and never used.
create or replace function public.r2_reserve(p_class_a bigint, p_class_b bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits record;
  v_a bigint;
  v_b bigint;
  v_day date := (now() at time zone 'utc')::date;
  v_a_delta bigint := coalesce(p_class_a, 0);
  v_b_delta bigint := coalesce(p_class_b, 0);
begin
  if (v_a_delta < 0 and v_b_delta > 0) or (v_a_delta > 0 and v_b_delta < 0) then
    raise exception 'r2_reserve: mixed signs';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.r2_reserve'));
  if v_a_delta >= 0 and v_b_delta >= 0 then
    select * into v_limits from public.r2_limits();
    select coalesce(sum(class_a), 0), coalesce(sum(class_b), 0) into v_a, v_b
      from public.r2_usage_daily where day > v_day - 31;
    if v_a + v_a_delta > v_limits.max_class_a
       or v_b + v_b_delta > v_limits.max_class_b then
      return false;
    end if;
  end if;
  insert into public.r2_usage_daily (day, class_a, class_b)
    values (v_day, v_a_delta, v_b_delta)
    on conflict (day) do update set
      class_a = public.r2_usage_daily.class_a + excluded.class_a,
      class_b = public.r2_usage_daily.class_b + excluded.class_b;
  return true;
end;
$$;

-- Claims one copy: refused when another copy of the path started less than
-- 15 minutes ago (so two servers never copy the same file), or when its bytes
-- or writes would pass the caps. Otherwise records both and returns true. A
-- replacement clears src_etag so the old copy is not served while R2 is
-- overwritten.
create or replace function public.r2_claim_copy(p_path text, p_bytes bigint, p_class_a bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limits record;
  v_a bigint;
  v_bytes bigint;
  v_row public.r2_object_copies%rowtype;
  v_day date := (now() at time zone 'utc')::date;
begin
  if p_path is null or coalesce(p_bytes, -1) < 0 or coalesce(p_class_a, -1) < 0 then
    raise exception 'r2_claim_copy: bad arguments';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.r2_reserve'));
  select * into v_row from public.r2_object_copies where path = p_path;
  if found and v_row.claimed_at is not null and v_row.claimed_at > now() - interval '15 minutes' then
    return false;
  end if;
  select * into v_limits from public.r2_limits();
  select coalesce(sum(class_a), 0) into v_a
    from public.r2_usage_daily where day > v_day - 31;
  select coalesce(sum(size), 0) into v_bytes from public.r2_object_copies;
  if v_a + p_class_a > v_limits.max_class_a
     or v_bytes - coalesce(v_row.size, 0) + p_bytes > v_limits.max_bytes then
    return false;
  end if;
  insert into public.r2_usage_daily (day, class_a, class_b)
    values (v_day, p_class_a, 0)
    on conflict (day) do update set class_a = public.r2_usage_daily.class_a + excluded.class_a;
  insert into public.r2_object_copies (path, size, claimed_at)
    values (p_path, p_bytes, now())
    on conflict (path) do update set
      size = greatest(public.r2_object_copies.size, excluded.size),
      src_etag = null,
      claimed_at = excluded.claimed_at;
  return true;
end;
$$;

-- Ends a claim. Success records the copy's source ETag and true size. A failed
-- first copy leaves nothing in R2, so its row (and reserved bytes) goes away;
-- a failed replacement keeps the older row (copied_at already set) with
-- src_etag still cleared, so it is never served until a later copy finishes.
create or replace function public.r2_finish_copy(p_path text, p_ok boolean, p_etag text, p_size bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_ok then
    update public.r2_object_copies
       set src_etag = p_etag, size = p_size, copied_at = now(), claimed_at = null
     where path = p_path;
  else
    delete from public.r2_object_copies where path = p_path and copied_at is null;
    update public.r2_object_copies set claimed_at = null where path = p_path;
  end if;
end;
$$;

-- What the server needs to decide per path, in one round trip: the object's
-- current ETag and size in Storage, whether the R2 copy matches them, and
-- whether a copy is being made right now.
create or replace function public.r2_read_status(p_paths text[])
returns table (
  path text,
  storage_etag text,
  storage_size bigint,
  copy_ready boolean,
  copy_claimed boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with wanted as (
    select distinct unnest(p_paths) as path
  ),
  objects as (
    select
      w.path,
      nullif(btrim(regexp_replace(coalesce(o.metadata->>'eTag', ''), '^W/', ''), '"'), '') as etag,
      case when (o.metadata->>'size') ~ '^[0-9]+$' then (o.metadata->>'size')::bigint end as size
    from wanted w
    left join storage.objects o
      on o.bucket_id = 'walkthrough-assets' and o.name = w.path
  )
  select
    ob.path,
    ob.etag,
    ob.size,
    coalesce(c.src_etag is not null and c.src_etag = ob.etag and c.size = ob.size, false),
    coalesce(c.claimed_at is not null and c.claimed_at > now() - interval '15 minutes', false)
  from objects ob
  left join public.r2_object_copies c on c.path = ob.path;
$$;

revoke all on function public.r2_limits() from public, anon, authenticated;
revoke all on function public.r2_reserve(bigint, bigint) from public, anon, authenticated;
revoke all on function public.r2_claim_copy(text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.r2_finish_copy(text, boolean, text, bigint) from public, anon, authenticated;
revoke all on function public.r2_read_status(text[]) from public, anon, authenticated;
grant execute on function public.r2_limits() to service_role;
grant execute on function public.r2_reserve(bigint, bigint) to service_role;
grant execute on function public.r2_claim_copy(text, bigint, bigint) to service_role;
grant execute on function public.r2_finish_copy(text, boolean, text, bigint) to service_role;
grant execute on function public.r2_read_status(text[]) to service_role;

commit;
