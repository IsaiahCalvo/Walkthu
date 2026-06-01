alter table public.transcripts
  add column if not exists generation_job_id uuid,
  add column if not exists provider text,
  add column if not exists model text,
  add column if not exists provider_profile text,
  add column if not exists source_table text,
  add column if not exists source_id uuid,
  add column if not exists source_hash text,
  add column if not exists source_revision text,
  add column if not exists source_updated_at timestamptz,
  add column if not exists revision integer not null default 1,
  add column if not exists is_current boolean not null default true,
  add column if not exists stale_at timestamptz,
  add column if not exists superseded_at timestamptz,
  add column if not exists edited_at timestamptz,
  add column if not exists edit_source text;

alter table public.transcripts
  add constraint transcripts_generation_job_id_fkey
    foreign key (generation_job_id) references public.ai_jobs(id) on delete set null,
  add constraint transcripts_revision_positive_check
    check (revision >= 1),
  add constraint transcripts_edit_source_check
    check (edit_source is null or edit_source in ('user', 'ai_generated', 'system')),
  add constraint transcripts_edit_pair_check
    check (
      (edited_at is null and edit_source is null)
      or (edited_at is not null and edit_source is not null)
    );

create index if not exists transcripts_generation_job_id_idx
  on public.transcripts(generation_job_id)
  where generation_job_id is not null;

create index if not exists transcripts_current_recording_kind_idx
  on public.transcripts(recording_id, kind, created_at desc)
  where deleted_at is null
    and is_current = true
    and superseded_at is null;

create index if not exists transcripts_source_current_idx
  on public.transcripts(source_table, source_id, kind, created_at desc)
  where deleted_at is null
    and is_current = true
    and superseded_at is null
    and source_table is not null
    and source_id is not null;

create index if not exists transcripts_stale_lookup_idx
  on public.transcripts(walkthrough_id, stale_at desc)
  where deleted_at is null
    and stale_at is not null
    and superseded_at is null;

create index if not exists transcripts_superseded_lookup_idx
  on public.transcripts(walkthrough_id, superseded_at desc)
  where deleted_at is null
    and superseded_at is not null;

alter table public.transcript_insights
  add column if not exists generation_job_id uuid,
  add column if not exists source_transcript_id uuid,
  add column if not exists source_transcript_revision integer,
  add column if not exists source_hash text,
  add column if not exists provider_profile text,
  add column if not exists is_current boolean not null default true,
  add column if not exists stale_at timestamptz,
  add column if not exists superseded_at timestamptz;

alter table public.transcript_insights
  add constraint transcript_insights_generation_job_id_fkey
    foreign key (generation_job_id) references public.ai_jobs(id) on delete set null,
  add constraint transcript_insights_source_transcript_id_fkey
    foreign key (source_transcript_id) references public.transcripts(id) on delete set null,
  add constraint transcript_insights_source_transcript_revision_check
    check (source_transcript_revision is null or source_transcript_revision >= 1);

update public.transcript_insights
set source_transcript_id = transcript_id
where source_transcript_id is null
  and transcript_id is not null;

create index if not exists transcript_insights_generation_job_id_idx
  on public.transcript_insights(generation_job_id)
  where generation_job_id is not null;

create index if not exists transcript_insights_current_source_transcript_idx
  on public.transcript_insights(source_transcript_id, created_at desc)
  where deleted_at is null
    and is_current = true
    and superseded_at is null
    and source_transcript_id is not null;

create index if not exists transcript_insights_stale_lookup_idx
  on public.transcript_insights(walkthrough_id, stale_at desc)
  where deleted_at is null
    and stale_at is not null
    and superseded_at is null;

create index if not exists transcript_insights_superseded_lookup_idx
  on public.transcript_insights(walkthrough_id, superseded_at desc)
  where deleted_at is null
    and superseded_at is not null;
