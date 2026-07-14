# Mobile Outbox Follow-ups

## Current Enqueue Surface

- `createNode` uses a server-compatible UUID, requires the cached default floor, writes canonical `page_index`/`x_pct`/`y_pct` fields, and atomically stores the local row plus the `nodes/insert` outbox row.
- `createNote` and `createMediaAsset` also use UUID primary keys and atomically store their local row plus outbox row.
- `updateNode` and `updateNote` atomically apply an allowlisted local patch and enqueue the matching entity `update` with its walkthrough and last confirmed `base_updated_at` revision. The queue owner remains the active replay principal; immutable child `owner_id` attribution is not copied into mutation payloads.
- `deleteNode` atomically tombstones the local node and its dependent notes/media before enqueueing one node CAS delete. `deleteNote` does the same for one note.
- Capture now exposes representative rename/delete node and edit/delete note workflows backed by those durable helpers.
- `createMediaAsset` stores a local `media_assets` row and enqueues shared entity `mediaAsset` with action `upload`. The payload includes the local path, deterministic Supabase Storage path, bucket, content type, media row fields, and upload completion marker.
- Local outbox rows now carry `version = 1`, `state`, `next_attempt_at`, `last_error_code`, and `last_error_message`. Existing rows without these columns are migrated in place and treated as pending version 1 rows.
- Unsynced captures from the prefixed-id client (`node_*`, `note_*`, `photo_*`, `video_*`) are atomically remapped to UUIDs across local rows, child references, and queued payloads. Legacy nodes are upgraded to the canonical coordinate/floor payload after the floor cache refreshes; an impossible no-floor insert becomes an inspectable `payload_mismatch` dead letter and can be repaired by a later floor refresh.
- Revoked/deleted walkthroughs dead-letter their unrepaired legacy node instead of starving the owner queue. Corrupt legacy rows without a recoverable owner are terminally classified and available through the explicit unassigned-row diagnostic query.
- Walkthrough refresh caches the lowest-index active floor as `default_floor_id`; capture refuses node creation with safe guidance when a walkthrough has no floor instead of queueing an invalid remote insert.

Replay still writes to the existing Supabase tables through the mobile mapping:

- `walkthrough` -> `walkthroughs`
- `floor` -> `floors`
- `floorAsset` -> `floor_assets`
- `nodes` -> `nodes`
- `noteBlock` -> `notes`
- `mediaAsset` -> `media_assets`
- `audioRecording` -> `audio_recordings`
- `audioRange` -> `audio_ranges`

Legacy queued rows using `notes` or `media_assets` as the outbox entity are still accepted during replay.

## Replay Semantics

- Canonical node/note `insert` payloads are entity-allowlisted. Remote-generated timestamps, organization assignment, tombstones, and other server-owned fields are never forwarded. Floor/node relationships are checked against the queued walkthrough before writing. `ignoreDuplicates` prevents retry from overwriting an existing row; replay accepts an exact duplicate and dead-letters different server data as a conflict.
- Node/note `update` is a scoped patch, never a row upsert. Replay first verifies that RLS still exposes the queued walkthrough to the active queue principal, then validates row id/walkthrough and applies only entity-specific mutable fields when remote `updated_at` still equals `base_updated_at`. Creator attribution is never rewritten or used as collaborator authorization.
- If the server is newer, replay preserves the remote row and writes an inspectable `dead_letter` with `last_error_code = 'conflict'`. If the queued patch is already present, duplicate replay succeeds without another write.
- Node/note `delete` uses the same compare-and-swap rule. Node deletion also retries idempotent, walkthrough-scoped dependent note/media/audio-range tombstones; a partial remote attempt cannot silently skip cleanup, and active collaborators can remove creator-owned content allowed by canonical RLS.
- `upload` validates `{ id, localPath, storagePath }`. Media node relationships are checked before reading or uploading the file. Mobile replay supports `mediaAsset` by uploading to `walkthrough-assets`, persisting `uploadCompletedAt` back into the outbox payload, then upserting `media_assets` with the final `storage_path`. Other upload entities fail with an explicit unsupported-upload message.
- Unsupported outbox versions, actions, entities, malformed payloads, and payload/entity id mismatches are dead-lettered instead of being retried forever.

## Recovery Semantics

- Replayable rows use `state in ('pending', 'retrying')`. Dead-lettered rows stay in local storage for inspection and manual intervention.
- Transient failures persist a sanitized `last_error_message`, increment `attempts`, and schedule `next_attempt_at` with exponential backoff. The default starts at 30 seconds and caps at 15 minutes.
- After the retry ceiling, transient failures move to `dead_letter` with `last_error_code = 'max_attempts_exceeded'`.
- Malformed JSON/payloads, unsupported versions/actions/entities/uploads, payload/entity id mismatches, and unavailable local media files are terminal failures and move directly to `dead_letter`.
- Sync preserves conservative queue ordering: if the next replayable row is still waiting for `next_attempt_at`, replay stops for this pass instead of skipping ahead to younger rows.
- Sync also stops after a queue-head replay failure for that pass. Transient retries remain ordered at the head. A terminal conflict blocks younger mutations for the same entity until the dead letter is reset or resolved, while unrelated entities may continue on a later sync.
- Successful node/note replay stores the returned remote revision locally and advances the base revision of already-queued later operations, including multiple edits replayed in one sync pass. If a new edit/delete is queued while replay is in flight, completion preserves that newer local dirty/tombstone state.
- Multi-statement local mutation paths use Expo SQLite's exclusive transaction handle, including their scoped read, local write/tombstone, and outbox enqueue.
- `resetOutboxOperationForRetry()` can move a dead-lettered row back to `pending`, clear persisted errors, and optionally reset attempts after a developer/user recovery action.
- Persisted error messages are sanitized before storage so signed URLs, JWT-like tokens, provider keys, and long credentials are not kept in SQLite.

## Test Harness

- `npm run test -w @walkthrough/mobile` runs the focused Vitest harness for mobile outbox and sync logic without Supabase credentials, a simulator, or network access.
- `apps/mobile/src/storage/outboxOperations.test.ts` covers version/action parsing, canonical insert sanitization, mutable-field allowlists, scoped CAS identity, malformed payloads, and entity id mismatches.
- `apps/mobile/src/storage/localDatabase.test.ts` verifies UUID/canonical/atomic inserts, prefixed-id remapping, legacy canonical repair/no-floor dead-lettering, node/note update/delete enqueue behavior, concurrent dirty-state preservation, dependent local tombstones, revision advancement, causality blocking, failure persistence, and manual retry reset.
- `apps/mobile/src/sync/syncQueue.test.ts` verifies server-newer conflict preservation, local-newer CAS, duplicate replay, collaborator edits of creator-owned rows, removed-member rejection, walkthrough/relationship rejection, ordered note update/delete, retry-complete dependent node tombstones, queue-head blocking, and all existing media/audio behavior.
- Root `npm run test` now includes the mobile package test command, so `npm run verify` and `npm run verify:lint` exercise the mobile harness.

## Remaining Gaps

- Mobile outbox persistence remains snake_case because it is the exact Supabase wire contract; the shared package still exposes broader camelCase entity types for cross-client domain use.
- Media upload replay still uses deterministic Storage upsert rather than the resumable TUS helper used by master audio.
- Existing remote nodes/notes are not downloaded into the mobile edit cache; first-class update/delete helpers currently operate on rows created on that device.
- Emulator/device smoke is still needed for OS-specific SQLite migration/transaction behavior, NetInfo, file URI, and Supabase Storage behavior.
