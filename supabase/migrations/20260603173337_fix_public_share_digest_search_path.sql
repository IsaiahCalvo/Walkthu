-- The hardened public-share RPCs intentionally pin search_path. The pgcrypto
-- digest() function lives in Supabase's extensions schema, so include it for
-- the already-applied remote function definitions.
alter function public.resolve_share_link(text)
  set search_path = pg_catalog, public, extensions;

alter function public.get_public_share_walkthrough(text)
  set search_path = pg_catalog, public, extensions, pg_temp;
