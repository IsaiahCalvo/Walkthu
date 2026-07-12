alter table public.ai_jobs
  drop constraint if exists ai_jobs_surface_check;

alter table public.ai_jobs
  add constraint ai_jobs_surface_check
  check (surface in ('transcription', 'transcript_cleaning', 'meeting_notes', 'tts'));

alter table public.ai_job_attempts
  drop constraint if exists ai_job_attempts_surface_check;

alter table public.ai_job_attempts
  add constraint ai_job_attempts_surface_check
  check (surface in ('transcription', 'transcript_cleaning', 'meeting_notes', 'tts'));
