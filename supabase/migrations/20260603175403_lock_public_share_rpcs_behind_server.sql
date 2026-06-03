-- Public share pages now call these token-bound RPCs only from the Next.js
-- server using the Supabase service-role client. Anonymous browsers should
-- never call SECURITY DEFINER functions directly through PostgREST.

revoke all on function public.resolve_share_link(text) from public, anon, authenticated;
grant execute on function public.resolve_share_link(text) to service_role;

revoke all on function public.get_public_share_walkthrough(text) from public, anon, authenticated;
grant execute on function public.get_public_share_walkthrough(text) to service_role;
