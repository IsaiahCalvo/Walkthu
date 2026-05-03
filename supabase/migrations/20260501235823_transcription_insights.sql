create table if not exists public.transcript_insights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  recording_id uuid references public.audio_recordings(id) on delete cascade,
  transcript_id uuid references public.transcripts(id) on delete set null,
  provider text not null default 'fallback' check (provider in ('offline', 'cloud', 'fallback')),
  model text,
  summary text not null default '',
  talking_points jsonb not null default '[]'::jsonb,
  next_steps jsonb not null default '[]'::jsonb,
  raw_output jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists transcript_insights_walkthrough_id_idx
  on public.transcript_insights(walkthrough_id);
create index if not exists transcript_insights_recording_id_idx
  on public.transcript_insights(recording_id);
create index if not exists transcript_insights_transcript_id_idx
  on public.transcript_insights(transcript_id);

drop trigger if exists set_transcript_insights_updated_at on public.transcript_insights;
create trigger set_transcript_insights_updated_at
  before update on public.transcript_insights
  for each row execute function app_private.set_updated_at();

alter table public.transcript_insights enable row level security;

drop policy if exists transcript_insights_owner_all on public.transcript_insights;
create policy transcript_insights_owner_all on public.transcript_insights
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists transcript_insights_shared_select on public.transcript_insights;
create policy transcript_insights_shared_select on public.transcript_insights
  for select to authenticated
  using (exists (select 1 from public.walkthroughs w where w.id = transcript_insights.walkthrough_id));
