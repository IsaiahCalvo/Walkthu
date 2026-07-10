# Notes, Transcription, and TTS Job Lifecycle

Linear: KAL-132. Related direction: KAL-35, KAL-36, KAL-37, KAL-38, and KAL-131.

This document defines the lifecycle contract for notes, audio transcription,
transcript editing, meeting-note generation, and future text-to-speech. It does
not implement the pipeline or choose new provider strategy.

## Current Surfaces

Read-only surfaces inspected for this spec:

- `apps/web/src/app/actions/audio-actions.ts`
- `apps/web/src/app/actions/transcript-actions.ts`
- `apps/web/src/lib/audio-transcription-server.ts`
- `apps/web/src/lib/meeting-intelligence-server.ts`
- `apps/web/src/lib/local-transcription.ts`
- `apps/web/src/components/viewer/pin-layer/use-global-workspace-audio.ts`
- `apps/web/src/components/viewer/pin-layer/use-global-workspace-transcription.ts`
- `apps/web/src/components/viewer/pin-layer/use-global-workspace-transcript-edit.ts`
- `apps/web/src/components/viewer/pin-layer/global-workspace-audio-tab.tsx`
- `apps/web/src/components/viewer/pin-layer/global-workspace-transcript.tsx`
- `apps/web/src/components/viewer/pin-layer/global-workspace-meeting-notes-tab.tsx`
- `apps/web/src/components/viewer/pin-layer/use-global-workspace-notes.ts`
- `apps/web/src/components/viewer/pin-layer/use-popup-audio-upload.ts`
- `apps/web/src/components/viewer/pin-layer/use-popup-notes.ts`
- `supabase/migrations/20260425153252_phase1_capture_schema.sql`
- `supabase/migrations/20260430195800_audio_lifecycle.sql`
- `supabase/migrations/20260501000100_audio_pause_resume.sql`
- `supabase/migrations/20260501023159_session_created_item_tags.sql`
- `supabase/migrations/20260501024707_audio_recordings_allow_session_history.sql`
- `supabase/migrations/20260501235823_transcription_insights.sql`
- `supabase/migrations/20260503223000_transcript_cues.sql`
- `supabase/migrations/20260504003507_align_transcription_billing_limits.sql`
- `supabase/migrations/20260504012153_transcript_insight_meeting_notes_document.sql`

Current behavior is mostly synchronous. `transcribeWalkthroughAudioAction`
downloads the recording, calls transcription, cleans text, generates meeting
intelligence, stores transcript files, stores cues, stores action items, stores
`transcript_insights`, and records billing usage in one server action. The UI
uses transient local statuses from `AudioTranscriptionStatus`:
`not_started`, `transcribing`, `cleaning`, `done`, `failed`.

That is enough for a short synchronous prototype, but it is not durable enough
for long files, retries, partial failures, provider comparison, or TTS.

## Canonical Statuses

Use one durable job status enum for all long-running work:

| Status | Meaning | User action |
| --- | --- | --- |
| `queued` | Accepted and waiting for a worker. | Cancel if no longer wanted. |
| `running` | Worker is actively processing. | Usually wait. Cancel can be best-effort. |
| `retrying` | Transient failure happened and retry is scheduled. | Retry now or cancel. |
| `succeeded` | Output was written and current for its recorded input. | View, copy, play, edit, regenerate. |
| `failed` | No more automatic retries. | Retry manually after showing a safe reason. |
| `canceled` | User or system canceled before completion. | Start a new job. |
| `superseded` | A newer job for the same idempotency key family replaced it. | View newer output. |

Do not use `stale` as a job status. Staleness belongs to generated outputs.
A stale output is still readable, but it was generated from an older source
revision or text hash.

## Operation State Table

| Area | Durable state names | Stored on | Notes |
| --- | --- | --- | --- |
| Audio capture and upload | `idle`, `recording`, `paused`, `uploading`, `audio_ready`, `upload_failed`, `deleted` | `audio_recordings` plus upload UI state | `idle` is derived. Existing columns derive most states, but `upload_failed` needs a durable error marker. |
| Pin audio upload | `uploading`, `uploaded`, `upload_failed`, `deleted` | `media_assets` plus upload UI state | Current popup uses local `uploading/uploaded/error`; future failed uploads need a row cleanup or retry path. |
| Transcription | `not_requested`, `queued`, `running`, `retrying`, `complete`, `failed`, `stale` | job row plus transcript rows | `stale` means current transcript exists but source audio or provider profile changed. |
| Transcript cleaning/polish | `running`, `complete`, or `failed`, derived from the parent transcription attempt | transcription job plus cleaned transcript row | The current deterministic cleaner is inline. The `transcript_cleaning` surface is reserved for future independent retry and observability. |
| Transcript editing | `clean`, `editing`, `saving`, `saved`, `save_failed` | UI plus transcript revision metadata | Saving a transcript edit creates a new transcript revision or marks the existing revision edited, then marks downstream outputs stale. |
| Meeting notes | `not_requested`, `queued`, `running`, `retrying`, `complete`, `failed`, `stale` | job row plus `transcript_insights` | Existing notes remain visible when stale or when regeneration fails. |
| Note autosave | `clean`, `dirty`, `saving`, `saved`, `save_failed`, `draft_only` | UI plus `notes` | `draft_only` means local draft exists but server save has not succeeded. |
| TTS generation | `not_requested`, `queued`, `running`, `retrying`, `complete`, `failed`, `stale` | job row plus TTS asset row | One job per anchor, voice, model, and source text hash. |

## Lifecycle Diagram

```mermaid
stateDiagram-v2
  [*] --> AudioRecording
  AudioRecording --> AudioUploading: stop recording
  AudioUploading --> AudioReady: storage attached
  AudioUploading --> UploadFailed
  UploadFailed --> AudioUploading: retry upload

  AudioReady --> TranscriptionQueued: user requests transcript
  TranscriptionQueued --> TranscriptionRunning
  TranscriptionRunning --> TranscriptionRetrying: transient provider failure
  TranscriptionRetrying --> TranscriptionRunning: retry due
  TranscriptionRunning --> TranscriptOutputsReady: provider and inline cleaning succeed
  TranscriptionRunning --> TranscriptionFailed: permanent or max retries

  TranscriptOutputsReady --> MeetingNotesQueued
  MeetingNotesQueued --> MeetingNotesRunning
  MeetingNotesRunning --> MeetingNotesReady
  MeetingNotesRunning --> MeetingNotesFailed

  TranscriptOutputsReady --> TranscriptEdited
  MeetingNotesReady --> StaleMeetingNotes: transcript edited
  TtsReady --> StaleTts: anchor source edited

  TranscriptOutputsReady --> TtsQueued: user requests TTS
  StaleMeetingNotes --> MeetingNotesQueued: regenerate
  StaleTts --> TtsQueued: regenerate
  TtsQueued --> TtsRunning
  TtsRunning --> TtsReady
  TtsRunning --> TtsFailed
```

## Sync Versus Background Boundary

Synchronous server actions should stay short and deterministic:

- Authenticate and authorize.
- Validate ownership, plan limits, file size, MIME type, and input shape.
- Create signed upload/read URLs.
- Create or update the source row.
- Create a durable job row with an idempotency key.
- Retry, cancel, or supersede a job.
- Save user edits to notes, transcript cues, and meeting-note documents.
- Return the current job and output state to the client.

Background jobs should own work that can be slow, flaky, billable, or provider
dependent:

- Download source audio from Storage.
- Normalize audio for local Whisper.
- Call STT providers.
- Poll provider-side jobs where required.
- Run transcript cleaning and domain correction.
- Generate meeting notes and action items.
- Run Premium Best comparison and QA signal generation.
- Generate TTS audio.
- Write generated files and output rows.
- Record billing usage after billable provider success.
- Mark stale or superseded outputs.

No new provider call should be added directly to a viewer-triggered server
action. The server action should enqueue and return.

## Job Idempotency

Every durable job must have an idempotency key. Recommended key components:

```text
job_type
owner_id or organization_id
walkthrough_id
source_table
source_id
source_revision or source_hash
mode_or_profile
target_kind
anchor_hash when applicable
regeneration_nonce only for explicit regenerate requests
```

Rules:

- A matching `queued`, `running`, or `retrying` job is returned instead of
  creating a duplicate.
- A matching `succeeded` job returns the existing output unless the caller
  explicitly requests regeneration.
- Manual regeneration creates a new job with a new generation nonce in the
  idempotency key and links back to the prior job or output. The older output
  becomes `superseded` only after the new output succeeds.
- Generated Storage paths must include the output id or job id. Do not overwrite
  generated files in place.
- Worker completion must be idempotent: if the output row already exists for
  the job, the worker should verify it and mark the job `succeeded`.
- Billing usage must be keyed by job id or provider request id to avoid double
  charging on worker retry.

## Retry Rules

Default retry policy:

| Failure kind | Retry? | Rule |
| --- | --- | --- |
| Missing auth, missing ownership, invalid input, unsupported MIME | No | Return safe user error. |
| Plan or quota denied | No | Return safe billing or plan error. |
| Provider not configured | No automatic retry | Mark failed with `provider_not_configured`. |
| Provider timeout, rate limit, 5xx, network failure | Yes | Up to 3 attempts with exponential backoff and jitter. |
| Local process timeout | Yes | Up to 2 attempts; then fail with `local_timeout`. |
| Empty provider output | No automatic retry after one confirm attempt | Fail with `empty_output`. |
| Storage read/write transient error | Yes | Up to 3 attempts. |
| Output validation error | No | Fail with `invalid_provider_output`; keep raw provider detail server-only. |

Store safe error fields on the job:

- `error_code`, such as `provider_timeout`, `quota_exceeded`, or
  `invalid_provider_output`.
- `error_message`, safe for UI.
- `provider_name`, `provider_request_id`, and redacted metadata for debugging.

Do not store API keys, signed URLs, local filesystem paths, full provider error
payloads, or secret-bearing request bodies in user-visible tables.

The repository write boundary normalizes `error_code` and `error_message` for
both `ai_jobs` and `ai_job_attempts`. Caller-provided error text is treated as
unsafe and is never persisted; only allowlisted codes and their stable public
messages reach these authenticated-readable tables.

Failure-attempt metadata is also caller-controlled and is dropped at the
repository boundary. Omitting that update preserves safe claim metadata such as
`claimedAt`; completion metadata remains available for explicitly structured,
non-failure output details.

## Partial Failure Rules

Generated stages are independent once their input is available:

- If audio upload fails, no transcription job should start. The user can retry
  upload or delete the recording.
- If transcription fails, no cleaning, meeting-note, QA, or TTS job should
  start for that source.
- The current deterministic cleaner runs inside the transcription attempt. If
  cleaning or either transcript output write fails, that attempt fails and no
  partially published raw-only success is exposed.
- If cleaned transcription succeeds but meeting-note generation fails, keep the
  transcript complete and show meeting notes as failed with retry.
- If meeting notes succeed but action item insertion fails, keep the meeting
  notes and mark action item extraction failed as a child job or attempt error.
- If TTS fails, do not change transcript or notes state. Show per-anchor TTS
  failure and retry.
- If deleting a recording soft-deletes rows but Storage cleanup fails, keep the
  user-visible delete successful and leave cleanup to a sweeper.

Premium Best alignment with KAL-35 and KAL-36:

- Free, Premium Fast, and Premium Best are provider profiles owned by KAL-35.
- Deepgram remains the canonical Premium Best transcript per KAL-36.
- AssemblyAI comparison output is stored separately as QA evidence.
- Do not silently merge provider outputs into one transcript.
- Do not silently replace the canonical transcript with comparison output. A
  future explicit promotion/recovery flow can be designed separately.

Dictionary and validation alignment:

- KAL-37 owns domain dictionary and correction persistence.
- This lifecycle only reserves a cleaning/correction stage and metadata fields
  for `correction_profile_id`, `correction_revision`, and `source_hash`.
- KAL-38 owns validation files and duration/cost/quality reports.

## Stale Output Rules

Each generated output must store the source identity it was generated from:

- `source_table`
- `source_id`
- `source_revision` or `source_updated_at`
- `source_hash`
- `provider_profile`
- `generation_job_id`

An output becomes stale when the current source hash or revision no longer
matches the stored source values. Stale outputs remain visible until replaced or
deleted.

Staleness triggers:

- Transcript cues or transcript text edited after meeting notes were generated.
- Transcript cues or transcript text edited after TTS was generated from that
  transcript.
- Meeting-note document edited after TTS was generated from those notes.
- Note text edited after TTS was generated from that note.
- Page text extraction or OCR version changes after TTS was generated from page
  text.
- Provider profile changes and the user requests regeneration.
- Source audio is replaced or a new transcript generation supersedes older
  transcript rows.

UI copy should be concrete: show that generated content may be out of date and
offer Regenerate. Do not auto-delete stale content.

## TTS Readiness and Anchor Rules

TTS should wait for the KAL-131 anchor model, but this lifecycle can define the
minimum contract now.

Supported future anchor types:

| Anchor type | Required fields | Freshness check |
| --- | --- | --- |
| `transcript_range` | `transcript_id`, cue id or cue index range, optional character offsets, `start_ms`, `end_ms`, `text_hash` | Transcript revision and selected cue text hash match. |
| `meeting_note_block` | `transcript_insight_id`, document block id, optional text range, `text_hash` | Insight document revision and block text hash match. |
| `note_block` | `note_id`, scope `walkthrough` or `node`, document block id, optional text range, `text_hash` | Note `updated_at` or revision and block text hash match. |
| `page_text_range` | `floor_asset_id`, `page_index`, text layer version, text range, `text_hash` | Same asset/page text version and text hash match. |
| `page_region` | `floor_id`, `floor_asset_id`, `page_index`, bbox in page percent coordinates, optional OCR/text hash | Same asset/page version and region text hash match when text exists. |
| `pin` | `node_id`, optional note/media/transcript child anchor | Node still exists and child anchor is fresh. |

TTS job idempotency key must include anchor JSON hash, voice id, model id,
speaking style, source text hash, and source revision.

KAL-168 implementation note: `supabase/migrations/20260530110000_tts_assets.sql`
adds `public.tts_assets` as the first durable TTS output table. The first
enqueue contract lives in `apps/web/src/lib/tts-job-repository.ts`, with the
server action exported from `apps/web/src/app/actions/tts-actions.ts` as
`enqueueTtsAction()`. This slice does not call a provider or add playback UI.
It validates the resolved source text and anchor identity, builds an idempotent
`tts` AI job, and stores only anchor/source hashes plus safe voice/provider
metadata.

TTS asset rows include:

- `owner_id`, `organization_id`, `walkthrough_id`
- `generation_job_id`
- `anchor_type`, currently matching the existing shared anchor kinds
  `document`, `note_text`, `page_region`, `pin`, and `transcript_text`
- `anchor_json`, `anchor_hash`
- `anchor_text_hash`
- `source_table`, `source_id`, `source_revision`, `source_hash`,
  `source_updated_at`
- `voice_id`, `provider`, `model`
- `storage_path`
- `duration_ms`
- `mime_type`
- `is_current`
- `created_at`, `updated_at`, `deleted_at`, `stale_at`, `superseded_at`

TTS should not be generated when the anchor cannot be resolved or when the
source text is blank. If the source becomes stale while a TTS job is running,
the worker should finish into `superseded` or cancel before publish, depending
on which is cheaper for the provider.

## Provider Abstraction Boundaries

Provider adapters should be pure service modules. They should not know about
Supabase tables, UI state, billing rows, or viewer components.

Recommended boundaries:

- `transcription-provider` input: audio blob/path, provider profile, language,
  diarization flag, optional dictionary/correction profile.
- `transcription-provider` output: plain transcript, timed cues when available,
  confidence, speakers, provider request id, model, cost metadata, raw redacted
  debug metadata.
- `meeting-intelligence-provider` input: transcript text/cues and output schema
  version.
- `meeting-intelligence-provider` output: summary, sections, action items,
  next steps, document JSON, model, redacted debug metadata.
- `tts-provider` input: resolved plain text, voice settings, output format.
- `tts-provider` output: audio blob or storage-ready stream, duration, provider
  request id, model, cost metadata.

Orchestration code owns:

- Job creation, locking, retries, and cancellation.
- Provider profile selection.
- Billing usage.
- Storage paths.
- Output row writes.
- Stale and superseded marking.

Environment variables and configuration should stay aligned with
`docs/transcription-stack-env.md` and `docs/operational-guardrails.md`.

## Schema Recommendations

Add a general job table rather than one status column per generated feature:

The SQL sketch below reserves possible future job types. The implemented shared
contract and database checks reserve `transcription`, `transcript_cleaning`,
`meeting_notes`, and `tts`. No worker currently enqueues `transcript_cleaning`:
`cleanTranscriptText()` is deterministic, runs inside the transcription
attempt, and raw plus cleaned outputs share its job identity. Promote cleaning
to a child job only if it gains independent provider, retry, or partial-publish
semantics; worker/UI support must ship together.

```sql
create table public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid,
  walkthrough_id uuid not null references public.walkthroughs(id) on delete cascade,
  job_type text not null check (job_type in (
    'audio_upload_finalize',
    'transcription',
    'transcript_cleaning',
    'transcript_qa',
    'meeting_notes',
    'tts'
  )),
  status text not null check (status in (
    'queued',
    'running',
    'retrying',
    'succeeded',
    'failed',
    'canceled',
    'superseded'
  )),
  idempotency_key text not null,
  source_table text not null,
  source_id uuid not null,
  source_revision integer,
  source_hash text,
  target_table text,
  target_id uuid,
  parent_job_id uuid references public.ai_jobs(id) on delete set null,
  provider_profile text,
  provider_name text,
  provider_model text,
  provider_request_id text,
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null default 3 check (max_attempts > 0),
  next_attempt_at timestamptz,
  locked_at timestamptz,
  locked_by text,
  started_at timestamptz,
  completed_at timestamptz,
  failed_at timestamptz,
  canceled_at timestamptz,
  error_code text,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create unique index ai_jobs_idempotency_active_idx
  on public.ai_jobs(idempotency_key)
  where deleted_at is null
    and status in ('queued', 'running', 'retrying', 'succeeded');
```

Add an attempt table for debug and retry accounting:

```sql
create table public.ai_job_attempts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.ai_jobs(id) on delete cascade,
  attempt_number integer not null check (attempt_number > 0),
  provider_name text,
  provider_model text,
  provider_request_id text,
  status text not null check (status in ('running', 'succeeded', 'failed')),
  error_code text,
  error_message text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);
```

Current implementation note: KAL-162 adds `public.ai_job_attempts` with
owner/org/walkthrough denormalization, attempt status, provider request fields,
safe error fields, timestamps, and redacted metadata. It also adds
`public.claim_ai_job(p_worker_id, p_job_id, p_lease_seconds)`, which atomically
claims one due `queued` or `retrying` job, increments the parent job attempts,
sets the worker lease fields, and creates the running attempt row. Repository
helpers should use that claim boundary before worker/provider execution.

KAL-153 safety hardening keeps both job and attempt errors on the same public
contract: central repository updates map caller codes to the allowlist and
discard caller messages before persistence. Raw provider, storage, database,
and stack details remain server-only. The shared TypeScript contract exports
the same statuses and reserved surfaces used by web lifecycle/read-model code;
the additive surface migration keeps job and attempt constraints aligned.

Current transcription bridge: `transcribeWalkthroughAudioAction` validates auth,
ownership, quota, and idempotent enqueue, then claims the queued job and calls
`executeTranscriptionJob()` from `apps/web/src/lib/transcription-job-worker.ts`.
The worker-compatible module owns provider download/transcription, transcript
cleaning, file writes, transcript rows, cues, billing event capture, and
transcription job/attempt completion. Cleaning intentionally shares the
transcription attempt because it is currently deterministic and cannot be
retried or published independently. After the cleaned transcript is durable,
the worker enqueues a separate `meeting_notes` child job. Meeting-note failure
no longer makes the transcription fail.

Current meeting-note bridge: `apps/web/src/lib/meeting-notes-job-worker.ts`
owns the `meeting_notes` job source identity, claim/attempt lifecycle, meeting
intelligence call, `transcript_insights` writes, and action-item extraction.
`generateMeetingNotesForTranscriptAction()` in
`apps/web/src/app/actions/meeting-note-actions.ts` can enqueue or regenerate
notes from an existing cleaned transcript. It uses transcript id, transcript
text hash, transcript revision, provider profile, and optional regeneration
nonce as the durable job identity. It is still invoked synchronously for
compatibility until a background runner exists.

Billing dedupe is enforced by KAL-166: `billing_usage_events` stores
`ai_job_id`, provider name/model/profile, and optional provider request id.
Unique indexes prevent the same owner/feature/job from recording usage twice,
and a second guard prevents reuse of the same provider request id for the same
owner and feature.

AI billing key rules:

- Transcription cloud usage: key by `feature = 'cloud_transcription'` and
  `ai_job_id`; include provider model/profile and source recording id.
- Meeting notes: key by the `meeting_notes` job id when cloud note generation
  becomes billable.
- Premium Best comparison: key each provider-comparison job separately so
  retries for one provider cannot charge the whole comparison twice.
- TTS: key by the TTS job id and include provider request id when the provider
  returns one.

KAL-165 adds generated output metadata to the existing transcript and meeting
note rows:

- `transcripts`: `generation_job_id`, `provider`, `model`,
  `provider_profile`, `source_table`, `source_id`, `source_hash`,
  `source_revision`, `source_updated_at`, `revision`, `is_current`,
  `superseded_at`, `stale_at`, `edited_at`, and `edit_source`.
- `transcript_cues`: later add `speaker`, `confidence`, and provider cue
  metadata when KAL-36 needs QA signals.
- `transcript_insights`: `generation_job_id`, `source_transcript_id`,
  `source_transcript_revision`, `source_hash`, `provider_profile`,
  `is_current`, `stale_at`, and `superseded_at`.
- Add `transcript_provider_outputs` for KAL-36 comparison outputs. Keep
  canonical transcript rows separate from provider comparison rows.
- Add `tts_assets` as described in the TTS section.
- Consider `notes.revision` or a separate note revision table before TTS from
  notes ships. `updated_at` can work for first implementation, but revisions
  are safer for idempotency.
- Add `audio_recordings.upload_status`, `upload_error_code`,
  `upload_error_message`, and `storage_attached_at` if upload failures need to
  survive reload.

Keep RLS consistent with owner and organization policies already used for
transcripts, cues, and notes.

Output update rules:

- Transcript generation should set `generation_job_id` to the completed
  transcription job, copy the job provider/source fields, set `revision = 1`,
  `is_current = true`, and leave `edited_at`/`edit_source` null.
- Transcript edits should increment `revision`, set `edited_at` and
  `edit_source = 'user'`, and mark downstream `transcript_insights` rows stale
  by setting `is_current = false` and `stale_at = now()`.
- Transcript regeneration should leave older readable rows intact until the new
  output succeeds. After success, older rows for the same recording/kind should
  get `is_current = false` and `superseded_at = now()`.
- Meeting-note generation should set `generation_job_id`,
  `source_transcript_id`, `source_transcript_revision`, `source_hash`, provider
  fields, and `is_current = true`. Regeneration should supersede older insight
  rows only after the replacement succeeds. Failed regeneration should leave the
  previous insight readable, with stale/superseded metadata carrying freshness.

## UI Requirements

Global workspace audio tab:

- Derive visible state from durable jobs and output freshness, not only local
  React state.
- Show queued, running, retrying, failed, complete, and stale states.
- Keep the Transcribe action disabled while a matching job is active.
- Show retry and cancel for failed or queued jobs where allowed.
- Show provider profile and safe model label after completion.
- Continue to show existing transcript while regeneration is queued or running.
- Show separate QA status for Premium Best comparison once KAL-36 exists.

Transcript editor:

- Preserve local edit/cancel/save behavior.
- On save, mark downstream meeting notes, QA outputs, and TTS outputs stale.
- If save fails, keep the draft in the editor and show the server reason.
- After save, show that summaries and speech may need regeneration.

Meeting notes tab:

- Show not generated, queued, generating, retrying, failed, complete, and stale.
- Show existing stale notes with a stale badge and Regenerate.
- Failed meeting-note generation must not hide a completed transcript.
- Editing meeting notes should mark TTS anchored to meeting notes stale.

Pin popup audio and notes:

- Pin audio upload should keep its current local preview path, but failed
  uploads need a retry/delete state after reload.
- Pin notes and global notes should surface autosave failures instead of only
  keeping silent drafts.
- Notes should expose dirty/saving/saved/save_failed state for future TTS
  readiness.

TTS UI:

- TTS controls should appear only when an anchor resolves to non-empty text.
- Per-anchor state must be independent. One failed TTS job should not block
  transcript or notes editing.
- Playback should show the source label, voice, and stale state.
- Regenerate should create a new job and keep the old playable asset until the
  new one succeeds.

## Data Retention and Cleanup

- Source audio remains until the recording or walkthrough is deleted.
- Soft-deleted recordings should hide transcripts, cues, insights, ranges, and
  TTS assets immediately.
- Storage deletion stays best-effort in user actions. A sweeper should remove
  orphaned Storage objects for rows soft-deleted longer than 30 days.
- Generated transcript files, meeting-note debug metadata, QA outputs, and TTS
  files should use job or output ids in their path and should not be overwritten
  in place.
- Superseded generated files can be retained for 30 days, then removed by a
  sweeper unless audit retention requires longer.
- Job rows should keep final status. Attempt metadata and redacted provider
  debug payloads can be trimmed after 90 days.
- Local transcription temp files must continue to be deleted immediately after
  each attempt.
- Provider raw payloads should be redacted before storage. Store enough to debug
  request id, model, timing, and safe error code, not full secret-bearing data.

KAL-169 implementation note: `apps/web/src/lib/generated-asset-cleanup.ts`
adds the first server-only cleanup utility, `cleanupGeneratedAiAssets()`. It is
dry-run by default, uses `walkthrough-assets`, and only plans generated rows
with `generation_job_id` plus an eligible `storage_path`. It currently targets
generated `transcripts` and `tts_assets`, and prunes old `ai_job_attempts`
metadata after the retention window. It does not delete current outputs, source
recordings, floor assets, user media uploads, or visible non-generated rows.

Default retention windows:

- Superseded generated files: 30 days.
- Soft-deleted generated files: 30 days.
- Orphaned generated paths: 30 days, reserved for a future Storage listing
  sweeper.
- AI job attempt metadata: 90 days.

Manual run contract:

- Run a dry run first and inspect `planned`, `protectedCurrent`, `failed`, and
  `prunedAttemptMetadataIds`.
- Run with `dryRun: false` only from a server/admin context using the same
  Supabase server client or an admin client.
- Storage deletion failures emit `storage.cleanup.failed` and do not prevent
  the rest of the cleanup run from succeeding.
- Scheduled/cron automation can call the same utility later; keep the retention
  windows explicit in the scheduler configuration instead of hard-coding a
  second policy.

## Parallel-Ready Follow-Up Slices

These are intentionally split by ownership lane:

| Slice | Ownership lane | Files likely touched |
| --- | --- | --- |
| Add `ai_jobs`, `ai_job_attempts`, and output metadata migrations | Schema | `supabase/migrations/*` |
| Add shared job status types and lifecycle helpers | Shared helpers | `packages/shared/src/*` |
| Add enqueue/retry/cancel server actions | Server actions | one new `apps/web/src/app/actions/job-actions.ts` |
| Convert transcription action from synchronous provider call to enqueue | Server actions | `apps/web/src/app/actions/transcript-actions.ts` only |
| Add worker orchestration and provider adapter interfaces | Server/lib | new modules under `apps/web/src/lib/*job*` and provider modules |
| Add transcript output revisions and stale marking | Server/read model | `transcript-actions.ts`, `walkthrough-read-model/details-transcripts.ts` |
| Add job-aware global audio UI | Pin workflow leaf UI | `use-global-workspace-transcription.ts`, `global-workspace-audio-tab.tsx` |
| Add meeting-note job state UI | Pin workflow leaf UI | `global-workspace-meeting-notes-tab.tsx` |
| Add notes autosave failure state | Pin workflow leaf UI | `use-popup-notes.ts`, `use-global-workspace-notes.ts` |
| Add TTS anchor and asset schema | Schema/read model | new migration, read-model leaf module |
| Add first TTS enqueue/playback UI | Pin workflow leaf UI | new TTS leaf components, avoid `popup.tsx` and `global-workspace-panel.tsx` until necessary |
| Add Premium Best comparison persistence | Provider/QA lane | separate KAL-36 implementation |
| Add dictionary/correction persistence | Provider/correction lane | separate KAL-37 implementation |
| Add STT validation report and fixtures | QA/docs lane | separate KAL-38 implementation |

Hotspot rule: avoid combining schema/RLS changes with viewer UI refactors. Do
not mix provider strategy work with lifecycle plumbing.

## First Implementation Recommendation

The safest first code slice is:

1. Add `ai_jobs` and `ai_job_attempts`.
2. Add shared status types.
3. Add a narrow enqueue action for transcription jobs.
4. Update the global workspace audio UI to render durable queued/running/failed
   state while the existing synchronous transcription path remains behind a
   compatibility switch.

That gives future agents a durable contract without requiring the first slice
to build the full worker or TTS pipeline.
