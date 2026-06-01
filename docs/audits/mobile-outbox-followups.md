# Mobile Outbox Follow-ups

## Current Enqueue Surface

- `createNode` stores a local `nodes` row and enqueues shared entity `nodes` with action `insert`.
- `createNote` stores a local `notes` row and enqueues shared entity `noteBlock` with action `insert`.
- `createMediaAsset` stores a local `media_assets` row and enqueues shared entity `mediaAsset` with action `upload`. The payload includes the local path, deterministic Supabase Storage path, bucket, content type, media row fields, and upload completion marker.
- Local outbox rows now carry `version = 1`, `state`, `next_attempt_at`, `last_error_code`, and `last_error_message`. Existing rows without these columns are migrated in place and treated as pending version 1 rows.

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

- `insert` and `update` validate an object payload with a matching `id`, then use idempotent Supabase upsert on `id`.
- `delete` validates `{ id }`, checks it matches `entity_id`, and soft-deletes by setting `deleted_at`.
- `upload` validates `{ id, localPath, storagePath }`. Mobile replay now supports `mediaAsset` upload payloads by uploading the local file to `walkthrough-assets`, persisting `uploadCompletedAt` back into the outbox payload, then upserting `media_assets` with the final `storage_path`. Other upload entities still fail with an explicit unsupported-upload message.
- Unsupported outbox versions, actions, entities, malformed payloads, and payload/entity id mismatches are dead-lettered instead of being retried forever.

## Recovery Semantics

- Replayable rows use `state in ('pending', 'retrying')`. Dead-lettered rows stay in local storage for inspection and manual intervention.
- Transient failures persist a sanitized `last_error_message`, increment `attempts`, and schedule `next_attempt_at` with exponential backoff. The default starts at 30 seconds and caps at 15 minutes.
- After the retry ceiling, transient failures move to `dead_letter` with `last_error_code = 'max_attempts_exceeded'`.
- Malformed JSON/payloads, unsupported versions/actions/entities/uploads, payload/entity id mismatches, and unavailable local media files are terminal failures and move directly to `dead_letter`.
- Sync preserves conservative queue ordering: if the next replayable row is still waiting for `next_attempt_at`, replay stops for this pass instead of skipping ahead to younger rows.
- `resetOutboxOperationForRetry()` can move a dead-lettered row back to `pending`, clear persisted errors, and optionally reset attempts after a developer/user recovery action.
- Persisted error messages are sanitized before storage so signed URLs, JWT-like tokens, provider keys, and long credentials are not kept in SQLite.

## Test Harness

- `npm run test -w @walkthrough/mobile` runs the focused Vitest harness for mobile outbox and sync logic without Supabase credentials, a simulator, or network access.
- `apps/mobile/src/storage/outboxOperations.test.ts` covers version/action parsing, shared and legacy entity table mapping, insert/update/delete/upload replay planning, malformed payloads, and entity id mismatches.
- `apps/mobile/src/storage/localDatabase.test.ts` mocks Expo SQLite and verifies legacy outbox migration SQL, failure-state persistence, and manual retry reset behavior.
- `apps/mobile/src/sync/syncQueue.test.ts` mocks NetInfo, Supabase, local DB helpers, and file reads to verify offline skip behavior, successful replay, dead-lettered malformed rows, transient backoff, queue-order blocking, and media upload-before-upsert replay.
- Root `npm run test` now includes the mobile package test command, so `npm run verify` and `npm run verify:lint` exercise the mobile harness.

## Remaining Gaps

- Mobile has no first-class enqueue helper for update or delete workflows. Media capture now queues upload, while node/note feature code still queues inserts.
- Mobile outbox payloads remain the existing Supabase snake_case payloads so replay behavior is unchanged. They are not yet the full camelCase payload shapes used by the shared `OutboxEntry` variants.
- Insert/update replay remains upsert-based for retry safety. A stricter update-only path still needs conflict/version checks before it would be safe.
- Upload replay uses deterministic paths and idempotent Storage upsert for media assets. A future improvement can swap the upload call to the resumable TUS helper and carry resumable fingerprint metadata.
- Node delete replay only tombstones the queued row. Dependent note/media cleanup still needs an explicit mobile delete workflow.
- Emulator/device smoke is still needed for OS-specific SQLite, NetInfo, file URI, and Supabase Storage behavior.
