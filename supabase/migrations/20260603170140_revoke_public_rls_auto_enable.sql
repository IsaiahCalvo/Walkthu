-- The remote project retained an old SECURITY DEFINER helper that Supabase
-- advisors report as executable by public API roles. It is not part of the app
-- runtime, so public execution should be revoked when the function exists.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    execute 'revoke all on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end $$;
