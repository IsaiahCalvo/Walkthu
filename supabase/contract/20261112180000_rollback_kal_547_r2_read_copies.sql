-- Rollback for 20261112180000_kal_547_r2_read_copies.sql. Set R2_READS off
-- first; the app then reads every file from Supabase Storage as before. The
-- R2 bucket's copies are not deleted by this; empty the bucket in Cloudflare.
drop trigger if exists queue_r2_object_delete on storage.objects;
drop function if exists public.queue_r2_object_delete();
drop function if exists public.r2_read_status(text[]);
drop function if exists public.r2_finish_copy(text, boolean, text, bigint);
drop function if exists public.r2_claim_copy(text, bigint, bigint);
drop function if exists public.r2_reserve(bigint, bigint);
drop function if exists public.r2_limits();
drop table if exists public.r2_usage_daily;
drop table if exists public.r2_object_deletes;
drop table if exists public.r2_object_copies;
