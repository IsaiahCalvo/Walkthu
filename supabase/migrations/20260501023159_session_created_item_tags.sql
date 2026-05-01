alter table public.nodes
  add column if not exists created_during_recording_id uuid
    references public.audio_recordings(id) on delete set null;

alter table public.notes
  add column if not exists created_during_recording_id uuid
    references public.audio_recordings(id) on delete set null;

alter table public.media_assets
  add column if not exists created_during_recording_id uuid
    references public.audio_recordings(id) on delete set null;

create index if not exists nodes_created_during_recording_id_idx
  on public.nodes(created_during_recording_id)
  where created_during_recording_id is not null;

create index if not exists notes_created_during_recording_id_idx
  on public.notes(created_during_recording_id)
  where created_during_recording_id is not null;

create index if not exists media_assets_created_during_recording_id_idx
  on public.media_assets(created_during_recording_id)
  where created_during_recording_id is not null;
