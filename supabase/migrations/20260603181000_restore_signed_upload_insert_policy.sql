-- Supabase createSignedUploadUrl checks storage.objects insert permission before
-- any file bytes exist, so final object metadata such as size is unavailable at
-- policy-check time. Keep the 100 MB bucket cap from the hardening migration;
-- app preflight and finalize validation continue to enforce plan quotas.
drop policy if exists walkthrough_assets_owner_insert on storage.objects;

create policy walkthrough_assets_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'walkthrough-assets'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
