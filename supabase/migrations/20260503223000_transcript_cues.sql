create table if not exists public.transcript_cues (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  recording_id uuid references public.audio_recordings(id) on delete cascade,
  transcript_id uuid not null references public.transcripts(id) on delete cascade,
  cue_index integer not null,
  start_ms integer not null check (start_ms >= 0),
  end_ms integer not null check (end_ms > start_ms),
  text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists transcript_cues_transcript_id_idx
  on public.transcript_cues(transcript_id, cue_index)
  where deleted_at is null;
create index if not exists transcript_cues_recording_id_idx
  on public.transcript_cues(recording_id, start_ms)
  where deleted_at is null;

drop trigger if exists set_transcript_cues_updated_at on public.transcript_cues;
create trigger set_transcript_cues_updated_at
  before update on public.transcript_cues
  for each row execute function app_private.set_updated_at();

alter table public.transcript_cues enable row level security;

drop policy if exists transcript_cues_owner_all on public.transcript_cues;
create policy transcript_cues_owner_all on public.transcript_cues
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists transcript_cues_shared_select on public.transcript_cues;
create policy transcript_cues_shared_select on public.transcript_cues
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = transcript_cues.walkthrough_id));
