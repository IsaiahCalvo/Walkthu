# Speech-to-Text Product And Architecture PRD

Status: Restored product direction for implementation planning; production
launch still requires Phase 0 pricing/profile signoff and the open acceptance
gates called out below.
Original date: 2026-07-07
Implementation status reconciled: 2026-07-13
Owner: Walkthru product/engineering

This document finalizes the speech-to-text setup for Walkthru across web,
mobile, free, paid, local, cloud, transcript cues, and timestamps. It is meant
to stop strategy churn and convert the work into sequenced implementation
slices.

## Executive Decision

Walkthru will use a hybrid STT architecture:

1. Always preserve the original master audio.
2. Use client/local transcription only as a fast draft or explicit offline
   path.
3. Use server-side canonical transcription for durable project output.
4. Use cloud batch providers for paid/canonical reliability and real metadata.
5. Use local Parakeet/Whisper as a free/offline cost-control path after a
   measured spike.
6. Store real timestamp cues when a provider returns them; estimated cues are
   allowed only as a visibly marked fallback.

The current "Deepgram first, AssemblyAI fallback" implementation is not the
final economic shape for included Pro hours. Deepgram remains important, but
the included cloud pool needs a lower-cost batch provider profile unless plan
hours or prices change.

Post-review corrections:

- Canonical v1 transcripts are server-produced only. Device STT can create a
  draft, but it cannot become canonical automatically.
- "Offline" has three meanings and the UI/code must name them precisely:
  offline capture, device-local draft, and server-local final. Current web
  "offline" transcription is server-local, not user-device offline.
- Mobile master-audio outbox/upload and server-validated finalization are now on
  `master`, and their core linked Android/production path has passed. KAL-317
  and KAL-321 remain In Review because restrictive contract enforcement remains
  off through its compatibility grace. Device-local STT work must wait for those
  acceptance gates to close.
- Real provider cues are a blocker before transcript playback/anchor accuracy is
  treated as production-grade.
- The current Pro 50/75/100/150 included cloud-hour pricing is not approved for
  production until unit economics are recalculated against the selected Cloud
  Standard provider. Engineering must make provider quotas configurable instead
  of hard-coding the old economics.
- Regeneration must not hide the previous readable transcript until the
  replacement has succeeded.

## Goals

- Give users a fast transcript experience on mobile and web.
- Keep a reliable canonical transcript for walkthrough records, sharing,
  meeting notes, action items, anchors, and future TTS.
- Make Free usable without uncapped provider spend.
- Make Pro profitable under finalized provider-hour tiers.
- Support offline capture and offline/local transcription where technically
  reasonable.
- Stop generating fake transcript timing when real timing is available.
- Keep raw, cleaned, edited, provider-comparison, and meeting-note outputs
  separate.

## Non-Goals

- Do not build a full dictation product like Wispr Flow inside Walkthru.
- Do not depend on mobile local models for the canonical transcript.
- Do not promise mobile local transcription on every device.
- Do not copy GPL or license-restricted code into the repo.
- Do not silently merge multiple provider transcripts into one "best" transcript.
- Do not make browser Web Speech API a canonical production dependency.

## Current Repo Reality

Current useful pieces:

- Web records master audio via browser `MediaRecorder` and uploads to
  `audio_recordings.storage_path`.
- Web transcription action enqueues an AI job, claims it synchronously, runs
  transcription, writes raw and cleaned transcript files, writes transcript rows,
  writes cue rows, records cloud billing usage, then starts meeting notes.
- Current providers are Deepgram, AssemblyAI, and server-local Whisper. When
  configured, the code tries Deepgram first, falls back to AssemblyAI, and can
  run a separate AssemblyAI comparison sequentially behind an explicit flag.
  This is current implementation behavior, not an approved provider profile.
- Legacy plan-limit code exists: Free has 60 cloud transcription minutes/month
  and a 30 minute max per job; Pro tiers have 50/75/100/150 cloud hours. KAL-38
  has not approved these as production entitlements.
- Transcript cue schema exists, but the desired source/speaker/confidence
  metadata does not.
- Mobile now persists an `audioRecording` outbox item, replays a resumable
  Storage upload, and calls an authenticated server finalization boundary.
- The linked production expand migration and compatible web boundary are live.
  The restrictive contract is intentionally unapplied and reservation
  enforcement remains `false`.
- Capture settings and viewer copy now distinguish server-local processing from
  a nonexistent device pack. KAL-339 shipped the viewer correction in PR #27.

Current gaps:

- KAL-317 and KAL-321 are not complete. A real linked Android/production smoke
  passed offline persistence, restart, exact-file upload, idempotent finalize,
  accounting, and cleanup. KAL-340 and KAL-341 then shipped the Android 13+
  permission handling, correct signed TUS route, and persisted-error
  sanitization in PRs #22 and #21.
- Generated transcript cues are currently evenly distributed guesses, not real
  provider timings.
- Local Whisper returns plain text only.
- Deepgram/AssemblyAI responses are reduced to text, so provider timestamps,
  utterances, speaker labels, and confidence are currently discarded.
- The job bridge still performs work synchronously after claim for compatibility;
  true background processing remains incomplete.
- Regeneration still soft-deletes readable transcript outputs before replacement
  output is safely published.
- Current plan-picker copy still advertises fixed cloud minutes and an offline
  pack that does not ship. KAL-322 should ship neutral interim copy now, then
  approved entitlements after KAL-38 signoff.
- Domain dictionary and reusable correction persistence remain unimplemented
  under KAL-37.

Evidence scope for this 2026-07-13 snapshot:

- Repository behavior was audited on `master` at `44da32d`, including
  merged PRs #14, #21, #22, and #27.
- Linked production state comes from the real Android/Supabase/Vercel smoke
  recorded on KAL-317 and KAL-321, including disposable-fixture cleanup. It is
  not inferred merely from migration files.
- KAL-38, KAL-36, KAL-37, and KAL-322 remain Backlog; KAL-317 and KAL-321 remain
  In Review. KAL-339, KAL-340, and KAL-341 are Done.

## Product Model

Walkthru has four transcript classes:

| Class | Purpose | Canonical? | Stored? | User copy |
| --- | --- | --- | --- | --- |
| Client draft | Fast feedback during/after recording | No | Optional | "Draft" |
| Raw transcript | Provider output before cleanup | Yes | Yes | "Raw" |
| Cleaned transcript | Readable transcript for UI/notes | Yes | Yes | "Cleaned" |
| Edited transcript | User-corrected cleaned transcript | Yes | Yes | "Edited" |

The draft transcript can be wrong, partial, missing speakers, or missing
timestamps. It exists to reduce perceived latency. It must never replace the
canonical transcript without an explicit user save/edit action.

Draft/final reconciliation rules:

- If a final transcript arrives and the user has not edited the draft, replace
  the draft display with the final transcript.
- If the user edits a draft before final arrives, keep the edited draft as a
  separate user-edited draft revision and show the final transcript separately.
- The user can explicitly promote edited draft text into the cleaned transcript,
  which marks downstream outputs stale.
- Canonical provider output never overwrites user-edited text silently.

## Platform Behavior

### Web Desktop

Default behavior:

- Record master audio in the browser.
- Upload master audio to Supabase Storage.
- Start canonical server transcription after upload completes.
- Show durable job progress.

Draft behavior:

- No required browser-native draft STT in the first implementation.
- Browser Web Speech API is not reliable enough for canonical use and varies by
  browser, OS, permissions, language, and cloud behavior.
- Web can show waveform, recording duration, silence warnings, and final job
  progress before transcript text exists.

Local/offline behavior:

- Browser-only offline final transcription is not a target.
- Local final transcription on desktop means a local/server worker with
  installed models, not arbitrary browser JavaScript.

### iOS Mobile

Default behavior:

- Record master audio locally.
- Queue upload of the master audio as an `audioRecording` outbox item.
- Sync upload when network is available.
- Start canonical server transcription once audio is durable.

Draft behavior:

- Use Apple Speech as the preferred iOS draft engine.
- Use `SpeechAnalyzer`/`SpeechTranscriber` on iOS 26+ where available.
- Fall back to `SFSpeechRecognizer` on older supported iOS versions.
- Force on-device recognition only when the API reports support for it; otherwise
  disable local draft or clearly label it as Apple/network-dependent.
- Do not attempt to read transcripts from the Apple Voice Memos/Recorder app.

Implementation note:

- This requires a custom native module/dev build. It will not work in plain Expo
  Go.

### Android Mobile

Default behavior:

- Same as iOS: record, queue, upload, canonical server transcription.

Draft behavior:

- Android local draft is not required for first launch.
- Cactus or React Native ExecuTorch can be evaluated behind a feature flag.
- Adopt Android local draft only if benchmarks show acceptable install size,
  battery, memory, latency, and accuracy on mid-tier devices.

### Server/Worker

Server final transcription owns:

- Downloading audio from Storage.
- Duration verification.
- Audio normalization.
- Provider routing.
- Real cue extraction.
- Raw/cleaned transcript storage.
- Billing events for billable providers.
- Failure/retry state.

The server must be the only source of canonical transcript state.

## Speech Detection Versus Transcription

Use precise terms:

| Capability | Meaning | Owner |
| --- | --- | --- |
| Audio level | Mic activity/waveform for UI | Client |
| VAD | Detect likely speech/silence segments | Client or local provider |
| Draft STT | Fast text while local recording exists | Client/native |
| Canonical STT | Durable final transcript | Server worker |
| Diarization | Speaker labels/turns | Canonical provider |
| Cues | Timestamped transcript blocks | Canonical provider, estimated fallback |

Mobile and web should use audio levels immediately. VAD is useful but not a
blocking requirement. Canonical transcription should not depend on client-side
VAD because the master audio must remain complete.

Offline terminology:

| Term | Meaning | In scope now? |
| --- | --- | --- |
| Offline capture | Record and store audio without network | Implemented; linked Android restart/replay smoke passed |
| Device-local draft | Native/mobile STT while offline or local-only | Not shipped; iOS spike after mobile upload acceptance |
| Server-local final | Server/worker runs local model without paid STT API | Current Whisper path, Parakeet spike |
| Device-local final | Phone/laptop produces canonical transcript locally | Deferred |

The UI must not call server-local final "offline on this device." Walkthru
currently ships no device-local transcription pack on web or mobile.

## Provider Profiles

Provider profile names are product contracts. They should not leak provider
names into the UI except in advanced/debug surfaces.

### Draft Local

Use for:

- Immediate mobile feedback.
- Offline capture.
- Low-stakes local preview.

Providers:

- iOS: Apple SpeechAnalyzer/SpeechTranscriber where available.
- iOS fallback: SFSpeechRecognizer if available and authorized.
- Android future: Cactus/ExecuTorch only after spike.

Rules:

- No billing.
- Not canonical.
- Do not block recording if unavailable.
- Do not promise diarization.
- Do not require accurate timestamps.

### Local Final

Use for:

- Explicit offline mode.
- Free/cost-controlled final transcription after server/local worker support.
- Developer/internal workflows.

Preferred candidate:

- Parakeet v3 for speed, punctuation, capitalization, and timestamp support.

Fallback candidate:

- Whisper Turbo via `whisper.cpp`, `faster-whisper`, or current `whisper-cli`.

Rules:

- No paid cloud provider call.
- Still not "free" operationally if it runs on Walkthru infrastructure; it uses
  CPU/GPU time.
- Must produce transcript text and, where available, real cues.
- If the engine returns only text, store cues as estimated with `cue_source =
  estimated`.
- Show a warning for long local jobs, consistent with current pricing docs.

### Cloud Standard

Use for:

- Default canonical final transcript for included cloud minutes/hours.
- Free monthly allowance.
- Pro included-hour pool.

Provider selection status:

- No provider is approved as Cloud Standard or Cloud Premium Best.
- KAL-38 must benchmark Deepgram, AssemblyAI, and viable local candidates before
  the canonical/fallback order, profile names, or entitlements become product
  contracts.
- AssemblyAI Universal-2 remains the lower-cost baseline hypothesis.
- AssemblyAI Universal-3.5 Pro and Deepgram Nova-3 remain candidates whose
  quality and cost must be measured.

Current implementation, not product direction:

- Deepgram runs first when configured.
- AssemblyAI is the fallback and can also run as a separate, sequential
  comparison behind `WALKTHROUGH_ASSEMBLYAI_COMPARE=true`.

Economic hypothesis to test:

- Deepgram Nova-3 may exceed the economics of the legacy Pro 50 tier if users
  consume all included hours. KAL-38 must recalculate this against current
  prices and measured billable usage rather than treating the original price
  comparison as signoff.

Rules:

- Extract words, utterances, speaker labels, and timestamps when available.
- Record billable seconds.
- Store provider/model/request id.
- Do not store raw provider payloads with secrets or unnecessary PII.
- If Cloud Standard cannot meet quality thresholds at sustainable cost, reduce
  included hours or move more work to Local Final. Do not silently ship
  money-losing Pro quotas.

### Cloud Premium Best

Use for:

- Enterprise.
- High-stakes jobs.
- QA comparison.
- User-requested "best accuracy" mode if later exposed.

Providers:

- Deepgram Nova-3 for canonical or comparison depending on benchmark outcome.
- AssemblyAI comparison can run only when explicitly budgeted.

Rules:

- Do not silently merge outputs.
- Store comparison transcript separately.
- Store comparison metadata separately.
- Future "promote comparison output" must be explicit.

## Provider Routing

The following table is the intended post-KAL-38 product contract, not current
code behavior. Current code exposes `auto`/`cloud`/`offline` modes and
is not aware of Cloud Standard versus Cloud Premium profiles.

Target routing by user/account mode:

| Requested mode | Free | Pro | Enterprise | Developer |
| --- | --- | --- | --- | --- |
| Auto | Cloud Standard until quota, then Local Final if configured, else fail clearly | Cloud Standard by tier | Cloud Premium/contract profile | Any configured provider |
| Cloud | Cloud Standard if quota | Cloud Standard/Premium by selected profile | Contract profile | Any cloud provider |
| Offline | Local Final only | Local Final only | Local Final only if selected | Local Final |

Draft routing:

- Draft Local can run independently of canonical mode.
- Draft text must not consume cloud quota.
- Draft text can seed the UI while canonical job runs.

Failure routing:

1. If requested cloud provider fails transiently, retry under job retry rules.
2. If Cloud Standard fails permanently and fallback provider is configured,
   fallback once within the same job attempt family.
3. If cloud quota is unavailable in Auto mode, use Local Final only if configured.
4. If no final engine is available, fail with a setup/quota reason and keep the
   uploaded audio.

## Free, Pro, And Enterprise Business Model

Copy Wispr Flow's shape, not their exact product:

- Free is useful but capped.
- Paid removes the practical cap and gets better reliability.
- Enterprise pays for compliance, admin, support, and usage contracts.

Walkthru should keep audio-minute quotas rather than word quotas because
walkthroughs are audio-recording centric.

### Free

Current legacy code/configuration, not approved production promises:

- 2 active walkthroughs.
- 1 template.
- 2 GB storage.
- 60 cloud transcription minutes/month.
- 30 minute max per cloud transcription.

Future behavior, contingent on implementation and KAL-38 signoff:

- Local draft where a device supports it.
- Explicit server-local final where a worker is configured.

Cost control:

- Cloud Standard uses the cheapest acceptable batch provider.
- No Premium Best comparison.
- No uncapped cloud retry loop.
- Monthly quota enforced before job enqueue and before billable call.
- Free cloud usage must be a quota reservation, not only post-success billing
  usage. Parallel jobs must not overshoot the monthly allowance.

### Pro

Included:

- Current Pro 50/75/100/150 hour tiers are legacy targets, not production-safe
  commitments, until the Cloud Standard provider and margin model are approved.
- Cloud Standard is the default included final provider.
- Premium Best can be an upsell or Enterprise feature if provider costs make
  margins unsafe.
- The current plan picker still presents legacy fixed-hour and offline-pack copy;
  KAL-322 should replace it with neutral interim copy now and approved
  entitlements after KAL-38 signoff.

Required review:

- If product insists on Deepgram-first for every Pro included hour, revise Pro
  pricing or reduce included hours.
- If product keeps the low $9.99-$24.99 prices, reduce included cloud hours or
  make some transcript volume Local Final. Do not represent local final minutes
  as "cloud transcription" in plan copy.

### Enterprise

Included:

- Contract profile.
- Custom retention/security settings.
- Enforced cloud/local policy if required.
- Usage dashboard.
- Admin controls.
- Provider selection can be negotiated.

## Transcript Cues And Timestamps

This is a mandatory architecture change.

Current `buildEvenTranscriptCues()` output is acceptable only as fallback. It
must not be treated as provider-grade timing.

Canonical cue output should support:

- `start_ms`
- `end_ms`
- `text`
- `speaker_label`
- `confidence`
- `cue_source`: `provider`, `estimated`, `manual`, or `imported`
- `provider_word_range` or equivalent metadata when available

Granularity decision:

- Store transcript cues at utterance/segment granularity for UI playback and
  anchors.
- Preserve word-level metadata only when needed for precise future features.
- Provider cue boundary drift target: under 1 second on benchmarked clean audio.
- Estimated cue timing has no accuracy guarantee and must be marked
  `cue_source = estimated`.

Schema approach:

- Add nullable `speaker_label text`.
- Add nullable `confidence real`.
- Add nullable `cue_source text` with default `estimated` for old rows.
- Add nullable `metadata jsonb` for provider-specific safe debug fields.

Provider mapping:

- Deepgram: prefer utterances when enabled; otherwise group words into cues.
  Diarization adds speaker ids to words.
- AssemblyAI: prefer utterances when speaker labels are enabled; otherwise use
  words/sentences.
- Parakeet: use token/word/segment timestamps when implementation exposes them.
- Whisper text-only: estimated cues.
- Apple/Cactus draft: do not write canonical cues unless saved as user edit.

UI rules:

- Show provider cues normally.
- Show estimated cues without pretending they are exact.
- Manual transcript edits update cue text and mark downstream outputs stale.
- Editing cues should preserve timing unless the user changes timing.

## Data Model Changes

Required:

- Mobile audio upload, server finalization, and delete replay are on current
  `master`. Generic `audioRecording` insert/update plans still share legacy
  upsert semantics; KAL-320 owns first-class update/conflict rules.
- `transcript_cues` needs source/speaker/confidence metadata.
- `transcripts` should retain provider/profile/model/source metadata.
- `audio_recordings` now has a recoverable mobile upload/finalization path;
  restrictive server-only enforcement remains intentionally off during the
  KAL-321 compatibility grace.
- Transcription billing still needs quota reservation or in-flight usage holds.
  The shipped mobile audio upload reservation is a separate storage-quota
  control and does not satisfy this STT requirement.

Recommended:

- Store draft transcript rows separately or store as local-only mobile state.
- Avoid uploading draft transcript unless product needs cross-device draft
  visibility.
- Add a redacted provider metadata table only if debugging requires it.

Do not:

- Store full provider responses by default.
- Store signed URLs.
- Store local filesystem paths in server-visible durable rows.
- Soft-delete previous canonical transcript rows before replacement output is
  fully written and marked current.

## API And Module Boundaries

Provider adapters should return structured output:

```ts
type SttProviderOutput = {
  text: string;
  cues: Array<{
    startMs: number;
    endMs: number;
    text: string;
    speakerLabel?: string | null;
    confidence?: number | null;
    source: "provider" | "estimated" | "manual" | "imported";
  }>;
  provider: "assemblyai" | "deepgram" | "parakeet" | "whisper" | "apple" | "cactus";
  model: string;
  requestId?: string | null;
  language?: string | null;
  durationMs?: number | null;
  costMetadata?: {
    billableSeconds?: number;
    billableProvider?: string;
  };
  safeMetadata?: Record<string, unknown>;
};
```

The job worker owns:

- Provider selection.
- Fallback.
- Cue persistence.
- Billing.
- Output identity.
- Staleness/supersession.

The UI owns:

- Draft display.
- Job status display.
- Retry/cancel/regenerate controls.
- Manual edits.

## Mobile Capture Requirements

Mobile v1 canonical-audio requirements are:

1. Start audio recording.
2. Persist local audio path.
3. Create/queue `audioRecording` row.
4. Queue upload payload with deterministic Storage path.
5. Upload when online.
6. Attach server `storage_path`.
7. Verify duration/file metadata.
8. Enable transcription job after server sees durable audio.

This remains the critical path. Local mobile STT is not useful if canonical
audio is not synced reliably.

Mobile local storage must add enough durable state to recover after app restart:

- local audio recording id
- local audio file path
- intended remote Storage path
- upload state
- upload attempts/error
- optional draft text and draft engine metadata

Current status:

- Current `master` queues audio recordings, persists replay/session state,
  uses Supabase's signed TUS route, sanitizes persisted errors, and finalizes
  through the authenticated server boundary.
- Real linked Android/production smoke passed offline capture, force-stop and
  relaunch, exact 470,543-byte `.m4a` integrity, signed upload, duplicate
  finalization idempotency, canonical Storage/row/ledger/usage creation, and
  deferred deletion cleanup. Disposable Auth, database, Storage, and device
  fixtures were then zero-verified.
- KAL-317 and KAL-321 remain In Review. The restrictive Supabase contract is
  deliberately unapplied with `enforce_reservations=false` until the
  compatibility grace and zero-legacy-traffic gates pass.
- No device-local draft or final model ships.

## Local Model Evaluation

Run a benchmark before adopting local final provider changes.

Dataset:

- At least 20 Walkthru-like recordings.
- Include quiet speech, far-field speech, construction/noise, multiple speakers,
  phone-recorded audio, browser-recorded audio, and mobile `.m4a`.
- Include 3 long recordings over 30 minutes.
- Include named entities: brands, addresses, room names, device models.

Candidates:

- AssemblyAI Universal-2.
- AssemblyAI Universal-3.5 Pro.
- Deepgram Nova-3.
- Parakeet v3.
- Whisper Turbo current local path.
- Optional: WhisperX for timestamp/diarization evaluation only.
- Optional: Cactus mobile draft on representative iOS/Android devices.
- Optional: Apple SpeechAnalyzer on iOS 26+.

Metrics:

- Word error rate on labeled sample.
- Entity error rate.
- Timestamp drift against manually marked events.
- Speaker turn quality.
- Processing time per audio hour.
- Memory.
- Battery for mobile draft.
- Install/download size.
- Provider cost per audio hour.
- Failure rate.

Adoption thresholds:

- Cloud Standard must produce real cues and acceptable accuracy at sustainable
  cost.
- Local Final must beat current Whisper local path on either speed or timestamps
  without unacceptable ops complexity.
- Mobile draft must start fast, not drain battery excessively, and never block
  capture.

## Implementation Sequence

### Phase 0: Lock Product Contract

- Restore and version this PRD as the canonical architecture artifact.
- Confirm pricing/hour economics.
- Confirm provider profiles.
- Confirm that draft is non-canonical.
- Decide production Pro cloud-hour entitlements. Existing Pro tier values are
  not accepted until margin-reviewed.

### Phase 1: Fix Canonical Audio And Cues

- Close KAL-317/KAL-321 after the compatibility grace and restrictive-contract
  gates. Base mobile upload/outbox/finalization and linked device smoke are done.
- Add transcription quota reservation/in-flight usage holds.
- Fix regeneration so old transcript outputs remain visible until replacement
  succeeds.
- Refactor provider outputs to structured text+cues.
- Parse Deepgram timestamps/utterances/diarization.
- Parse AssemblyAI timestamps/utterances/speaker labels.
- Add cue metadata columns.
- Persist provider cues instead of estimated cues when available.
- Keep estimated fallback for text-only providers.

### Phase 2: Provider Routing And Cost Control

- Add provider profile config.
- Support Cloud Standard provider order independent from Cloud Premium Best.
- Add feature flags/env for AssemblyAI Standard versus Deepgram Premium.
- Add billing/cost metrics by provider profile.
- Update plan copy if provider economics force changes.

### Phase 3: True Background Jobs

- Move synchronous claimed job execution to background worker.
- Add retry/cancel/supersede UI.
- Add durable partial failure states.
- Keep source audio even when transcription fails.
- Add tests for stuck retry jobs, worker leases, and idempotent completion.

### Phase 4: Local Final Spike

- Benchmark Parakeet v3 and current Whisper Turbo.
- Decide whether Parakeet becomes Local Final.
- If yes, implement provider adapter and model management.
- If no, keep current Whisper path and revisit later.

### Phase 5: Mobile Draft

- iOS native Apple Speech draft module.
- Android Cactus/ExecuTorch spike.
- Draft display and draft/final reconciliation UI.
- Battery/memory/performance guardrails.

## User Experience Rules

Recording:

- User sees recording duration and audio activity.
- If the app detects likely silence, warn without stopping recording.
- Master audio always remains the source of truth.

Draft:

- Label draft clearly.
- Replace draft with final when canonical transcript succeeds.
- If final fails, draft can remain visible with "draft only" state.

Final:

- Show provider-neutral status: queued, transcribing, cleaning, done, failed.
- Show retry when failure is recoverable.
- Show quota/setup reason when failure is not recoverable.

Cues:

- Transcript playback should jump by real cue time when available.
- If cue timing is estimated, keep playback usable but avoid exact claims.

## Observability

Track:

- Recording started/stopped/uploaded/upload failed.
- Transcription requested/queued/running/succeeded/failed.
- Provider profile selected.
- Provider fallback used.
- Billable seconds.
- Provider cost estimate.
- Cue source distribution: provider vs estimated vs manual.
- Draft engine availability.
- Draft accepted/saved/replaced.
- Mobile upload retry/dead-letter.

Alerts:

- Cloud spend over budget.
- Provider failure spike.
- Provider output missing cues unexpectedly.
- Mobile upload dead-letter spike.
- Local worker queue backlog.
- Average transcription latency regression.

## Security And Privacy

- Explicit offline mode must never call paid cloud STT.
- Client draft can stay local-only.
- Do not upload draft unless necessary.
- Enterprise should support policy controls for cloud/local use.
- Redact provider debug metadata.
- Store enough metadata for support: provider, model, request id, safe status,
  duration, cue source, language, and failure code.

## Rejected Or Deferred Options

Rejected:

- Use Apple Voice Memos/Recorder transcripts directly. Apps cannot rely on that
  as an integration surface.
- Use browser Web Speech as canonical. Too inconsistent and opaque.
- Make Gemma-style audio LLMs primary STT. They may be useful for cleanup or
  command understanding, but dedicated ASR is the correct canonical path.
- Copy GPL code from FluidVoice. Useful reference only.

Deferred:

- Android local draft.
- WhisperX production use.
- Provider transcript promotion/merge UI.
- Live cloud streaming transcription.
- Full local mobile canonical transcription.

## External References

Implementation evidence:

- Canonical restored checkpoint:
  `fdf34fd1b936112a32a69b3ac1b52c84dc8cc619`.
- [PR #14: durable mobile audio replay and finalization](https://github.com/IsaiahCalvo/Walkthu/pull/14)
- [PR #21: signed TUS replay and safe persisted errors](https://github.com/IsaiahCalvo/Walkthu/pull/21)
- [PR #22: Android audio permission handling](https://github.com/IsaiahCalvo/Walkthu/pull/22)
- [PR #27: truthful viewer transcription copy](https://github.com/IsaiahCalvo/Walkthu/pull/27)
- [KAL-317 linked device/production evidence](https://linear.app/kal-voe/issue/KAL-317/upload-mobile-master-audio-through-durable-outbox-replay)
- [KAL-321 rollout state](https://linear.app/kal-voe/issue/KAL-321/harden-mobile-audio-finalization-at-a-server-validated-boundary)
- [KAL-38 unresolved benchmark/economics signoff](https://linear.app/kal-voe/issue/KAL-38/run-phase-0-stt-benchmark-and-approve-provider-economics)
- [KAL-322 unresolved plan-copy reconciliation](https://linear.app/kal-voe/issue/KAL-322/reconcile-plan-picker-transcription-claims-after-phase-0-signoff)

Research/product references:

- Wispr Flow pricing/free caps: https://wisprflow.ai/pricing
- Wispr Flow plan docs: https://docs.wisprflow.ai/articles/9559327591-flow-plans-and-what-s-included
- Apple SpeechAnalyzer WWDC: https://developer.apple.com/videos/play/wwdc2025/277/
- Apple on-device recognition support: https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition
- Apple requires on-device recognition: https://developer.apple.com/documentation/speech/sfspeechrecognitionrequest/requiresondevicerecognition
- Cactus transcription docs: https://cactuscompute.com/docs/v1.7/transcription
- Cactus React Native: https://github.com/cactus-compute/cactus-react-native/
- NVIDIA Parakeet v3: https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3
- Deepgram pricing: https://deepgram.com/pricing
- Deepgram diarization docs: https://developers.deepgram.com/docs/diarization
- Deepgram utterances docs: https://developers.deepgram.com/docs/utterances
- AssemblyAI speech-to-text pricing: https://www.assemblyai.com/products/speech-to-text
- AssemblyAI speaker diarization: https://www.assemblyai.com/features/speaker-diarization
- WhisperX reference: https://github.com/m-bain/whisperX
- Meetily reference: https://github.com/Zackriya-Solutions/meetily
- Voicebox reference: https://github.com/jamiepine/voicebox

## Adversarial Review Protocol

Before implementation starts, run a deliberate adversarial review. The reviewer
must challenge:

- Whether this is too complex for current team capacity.
- Whether provider economics support the published Pro tiers.
- Whether mobile draft is worth native-module complexity.
- Whether local final transcription creates more ops cost than cloud.
- Whether timestamps/cues require schema changes now.
- Whether Free gives away too much cloud usage.
- Whether Enterprise requirements conflict with local/cloud defaults.
- Whether provider fallback can double-bill or create inconsistent outputs.
- Whether user-visible draft/final mismatch will confuse users.
- Whether "offline" is technically truthful in every mode.

The review result should be appended below and converted into concrete changes
or explicit accepted risks.

## Adversarial Review Findings

Reviewer: independent read-only subagent, 2026-07-07.

Verdict before revision: do not finalize the first draft as-is.

Findings and resolutions:

| Severity | Finding | Resolution in this PRD |
| --- | --- | --- |
| P0 | "Offline" was ambiguous. Current web offline STT is server-local Whisper, not user-device offline. | Added explicit offline terminology. Device-local final is deferred. |
| P0 | There is no real background worker; the action enqueues then immediately claims/runs work. | True background jobs moved into Phase 3 and marked required for durable long-running production behavior. |
| P0 | Regeneration currently soft-deletes old transcripts before replacement succeeds. | Phase 1 now requires safe regeneration; data model section forbids hiding old outputs before new output is current. |
| P1 | Timestamp/cue promise is false today; providers return text only and cues are estimated. | Real provider cue parsing is Phase 1. Cue schema/source changes are mandatory. |
| P1 | Current Pro cloud-hour tiers can be money-losing with Deepgram-first. | Pro economics are not accepted as production-safe. KAL-38 must measure and approve the provider profiles and entitlements; no provider is canonical by product decision yet. |
| P1 | Mobile audio sync was incomplete. | Base mobile outbox/upload/finalization is merged and linked production smoke passed. KAL-317/KAL-321 stay In Review until the restrictive rollout gates close; device-local STT remains deferred. |
| P1 | Product profiles are underspecified in code (`auto/offline/cloud` only). | Provider profiles are defined as product contracts; implementation must add profile config. |
| P2 | UI copy may overpromise an offline pack/mobile STT that is not implemented. | KAL-318 and KAL-339 made capture settings and viewer copy truthful. KAL-322 should ship neutral plan-picker copy now, then approved entitlements after KAL-38. |
| P2 | Transcription quota is check-then-charge, so parallel jobs can overshoot. | Transcription quota reservation/in-flight usage holds remain a Phase 1 requirement; mobile storage reservation does not resolve it. |
| P2 | Transcript edits are non-atomic. | Not fully specified here; remains a lifecycle implementation risk already covered by job/output atomicity requirements. |

Open accepted risks:

- Apple SpeechAnalyzer requires native iOS work and OS-version branching; this is
  deferred until the KAL-317/KAL-321 rollout closes.
- Android local draft remains speculative until Cactus/ExecuTorch benchmarks.
- Parakeet v3 is promising but not selected as Local Final until benchmarked on
  Walkthru-like recordings and actual deployment hardware.
- If product keeps current low Pro prices and high included hours, engineering
  cannot make cloud margins work by provider routing alone.

Final review outcome:

This restored PRD is final enough to plan implementation slices, but production
launch still requires Phase 0 pricing/profile signoff, KAL-317/KAL-321 rollout
closure, and the remaining Phase 1 transcript quota/regeneration/cue fixes. No
mobile draft or new local model work should start before those blockers close.
