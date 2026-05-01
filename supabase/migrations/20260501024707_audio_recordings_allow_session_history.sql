-- Allow a walkthrough to keep many completed recording sessions while still
-- preventing two live recordings from running at the same time.
drop index if exists public.audio_recordings_one_master_per_walkthrough_idx;

create unique index if not exists audio_recordings_one_active_per_walkthrough_idx
  on public.audio_recordings(walkthrough_id)
  where deleted_at is null and ended_at is null;
