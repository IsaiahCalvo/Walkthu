-- Survey, Walkthru and Plot share one Cloudflare account, and R2's free tier
-- (10 GB stored, 1M Class A, 10M Class B a month) is per account. The 80% cap
-- is split so the three apps together stay under the tier: Survey 5 GB /
-- 500,000 / 5,000,000, Walkthru and Plot 1.5 GB / 150,000 / 1,500,000 each.
create or replace function public.r2_limits()
returns table (max_bytes bigint, max_class_a bigint, max_class_b bigint)
language sql
immutable
set search_path = ''
as $$
  -- Walkthru's share of 80% of the account-wide R2 free tier, shared with Survey and Plot.
  select 1500000000::bigint, 150000::bigint, 1500000::bigint;
$$;

revoke all on function public.r2_limits() from public, anon, authenticated;
grant execute on function public.r2_limits() to service_role;
