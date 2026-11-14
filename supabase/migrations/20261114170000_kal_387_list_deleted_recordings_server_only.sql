-- KAL-387 follow-up: the "Recently deleted" list is read by the server after
-- its own read-access check, so signed-in users no longer call it directly
-- (clears the Supabase advisor warning on a security-definer function).
revoke execute on function public.list_walkthrough_deleted_recordings(uuid)
  from authenticated;
