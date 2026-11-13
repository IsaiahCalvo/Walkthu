-- Shared (read-only) links show pages in the walkthrough's saved order and
-- leave deleted pages out, the same as the editor. The share function's
-- walkthrough row gains page_order; its access checks, grants and other
-- columns stay as they are.
begin;
do $$
declare
  signature regprocedure;
  definition text;
  rewritten text;
  anchor constant text := '      walkthrough.owner_id' || chr(10) || '    from public.walkthroughs walkthrough';
begin
  signature := to_regprocedure('public.get_public_share_walkthrough(text)');
  if signature is null then
    raise exception 'public.get_public_share_walkthrough(text) is missing';
  end if;
  select pg_get_functiondef(signature) into definition;
  if position('walkthrough.page_order' in definition) > 0 then
    return;
  end if;
  rewritten := replace(
    definition,
    anchor,
    '      walkthrough.owner_id,' || chr(10) || '      walkthrough.page_order' || chr(10) || '    from public.walkthroughs walkthrough'
  );
  if rewritten = definition then
    raise exception 'get_public_share_walkthrough walkthrough columns were not found';
  end if;
  execute rewritten;
end $$;
notify pgrst, 'reload schema';
commit;
