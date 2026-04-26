---
phase: 01-foundations-spikes
plan: 06
status: DEFERRED
subsystem: mobile-spike
tags: [fnd-04, tus-resumable, supabase-storage, deferred, hardware-blocked]

requires:
  - phase: 01-foundations-spikes/01-02-outbox-contract
    provides: "OutboxEntry types (the spike could write upload-progress entries through the typed outbox)"
  - phase: 01-foundations-spikes/01-03-expo-prebuild
    provides: "react-native-blob-util installed (tus-js-client uses it on RN), expo-sqlite for the custom urlStorage"
provides:
  - "(none — work deferred)"
affects: [05-audio-lifecycle-sync-engine-file-uploads]

tech-stack:
  added: []
  patterns: []

key-files:
  created: []
  modified: []

key-decisions:
  - "Phase 1 closes WITHOUT this spike. Same blocker as Plan 05 — needs an iPhone-deployable dev client; user opted not to pay $99/yr Apple Developer Program during prototyping (2026-04-25)."
  - "Phase 5 (sync engine + file uploads) inherits the resumable-upload risk. The tus-js-client + custom SQLite urlStorage approach is unverified on real iOS until either (a) the spike re-runs with a paid Apple account, or (b) Phase 5 builds it as production code and validates during Phase 5 verification."

patterns-established: []

requirements-completed: []
requirements-deferred: [FND-04]

duration: 0min (deferred)
completed: N/A
deferred: 2026-04-25
---

# Phase 01 / Plan 06: tus Resumable Upload Spike — DEFERRED

**Status: DEFERRED. Same blocker as Plan 05: cannot deploy to iPhone without a paid Apple Developer Program enrollment.**

## Why deferred

The spike validates `tus-js-client` + custom SQLite `urlStorage` against Supabase Storage's resumable endpoint, on real iPhone hardware, across 8 specific scenarios:
1. Happy-path upload of a ~10 MB photo end-to-end.
2. Force-kill at >50% progress, reopen, resumes from where it stopped (NOT byte 0).
3. Chunks on the wire are exactly 6 MiB (6,291,456 bytes); last chunk may be smaller.
4. After successful upload, the `tus_url_storage` SQLite table is empty (`removeFingerprintOnSuccess: true` works).
5. Auth failure (401/403) does NOT thrash retries (`onShouldRetry` rejects 401/403).
6. Network down → reconnect resume.
7. App backgrounded → foregrounded → upload continues.
8. Cross-user isolation: User A's in-flight state never served to User B.

Scenarios 2 and 6–8 require physical app force-kill / network manipulation / multi-user device state. Simulator can fake some but not all; the real-device check is the whole point of the spike.

## What blocked it

Same as Plan 05: EAS Build needs Apple Developer Program ($99/yr). User opted not to pay. Free Apple ID + Mac would also work but the user is on Windows with no Mac.

## What's already in place to resume cleanly

- `apps/mobile/package.json` — `tus-js-client@^4.3.1` (already installed pre-Phase 1), `react-native-blob-util@^0.24.7`, `expo-sqlite@^55.0.15` all present.
- `apps/mobile/src/sync/resumableUpload.ts` — exists as a reserved stub from a prior commit (per Plan 06's plan file, line 13).
- Same EAS / dev-client foundations as Plan 05.

## To resume

When unblocked (see Plan 05 SUMMARY for the two paths), execute the tasks in `01-06-spike-fnd-04-tus-resumable-PLAN.md`:
1. Implement `SqliteUrlStorage` (custom 4-method UrlStorage class for tus).
2. Implement `uploadToSupabaseStorageResumable` helper.
3. Build the spike screen `TusUploadSpikeScreen.tsx`.
4. Walk the 8 hardware scenarios on the iPhone, capture pass/fail in `spike-results/tus-resumable/RESULTS.md`.

## Carry-forward to Phase 5

Phase 5 (audio lifecycle + sync engine + file uploads) was scoped assuming this spike de-risked the resumable-upload approach before Phase 5 wired it into the sync queue. With the deferral, Phase 5 inherits the risk. The custom SQLite urlStorage + 6 MiB chunk size + `removeFingerprintOnSuccess: true` + 401/403 retry rejection are still the recommended approach (per RESEARCH.md and PITFALLS.md Pitfall 8) — they're just unvalidated on hardware until the spike runs.

Recommendation when Phase 5 opens: build resumableUpload.ts as production code, but flag it as "unspiked — verify on hardware as part of Phase 5 verification" so the gate doesn't get skipped.

---
*Phase: 01-foundations-spikes*
*Plan: 06-spike-fnd-04-tus-resumable*
*DEFERRED: 2026-04-25*
