-- Add pause/resume state for the one master walkthrough recording.
alter table public.audio_recordings
  add column if not exists paused_at timestamptz,
  add column if not exists paused_duration_ms integer not null default 0
    check (paused_duration_ms >= 0);
