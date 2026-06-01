-- Read-model support indexes for the current walkthrough/home/template query
-- shapes. These keep active-row scans small without changing RLS behavior.

create index if not exists floors_walkthrough_level_active_idx
  on public.floors(walkthrough_id, level_index)
  where deleted_at is null;

create index if not exists nodes_walkthrough_updated_active_idx
  on public.nodes(walkthrough_id, updated_at desc)
  where deleted_at is null;

create index if not exists notes_walkthrough_updated_active_idx
  on public.notes(walkthrough_id, updated_at desc)
  where deleted_at is null;

create index if not exists media_assets_walkthrough_captured_active_idx
  on public.media_assets(walkthrough_id, captured_at_ms)
  where deleted_at is null;

create index if not exists media_assets_walkthrough_kind_active_idx
  on public.media_assets(walkthrough_id, kind)
  where deleted_at is null;

create index if not exists audio_recordings_walkthrough_started_active_idx
  on public.audio_recordings(walkthrough_id, started_at desc)
  where deleted_at is null;

create index if not exists audio_recordings_walkthrough_completed_active_idx
  on public.audio_recordings(walkthrough_id, ended_at)
  where deleted_at is null
    and ended_at is not null;

create index if not exists audio_ranges_recording_node_started_active_idx
  on public.audio_ranges(recording_id, start_ms)
  where deleted_at is null
    and node_id is not null;

create index if not exists transcripts_walkthrough_created_active_idx
  on public.transcripts(walkthrough_id, created_at desc)
  where deleted_at is null;

create index if not exists transcript_insights_walkthrough_recording_created_active_idx
  on public.transcript_insights(walkthrough_id, recording_id, created_at desc)
  where deleted_at is null;

create index if not exists action_items_walkthrough_created_active_idx
  on public.action_items(walkthrough_id, created_at desc)
  where deleted_at is null;

create index if not exists node_types_walkthrough_created_active_idx
  on public.node_types(walkthrough_id, created_at)
  where deleted_at is null;

create index if not exists node_types_global_created_active_idx
  on public.node_types(created_at)
  where deleted_at is null
    and walkthrough_id is null;

create index if not exists node_types_icon_storage_path_active_idx
  on public.node_types(icon_storage_path)
  where deleted_at is null
    and icon_storage_path is not null;

create index if not exists templates_created_active_idx
  on public.templates(created_at)
  where deleted_at is null;
