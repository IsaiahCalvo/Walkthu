---
phase: 01-foundations-spikes
plan: 02
subsystem: shared-types
tags: [outbox, sync, discriminated-union, vitest, typescript, contracts, offline]

requires:
  - phase: 01-foundations-spikes/01-01-coords-contract
    provides: "Pure-shared module pattern + Node type using pageIndex/xPct/yPct (consumed as NodeOutbox payload type)"
provides:
  - "Typed OutboxEntry discriminated union — 8 entities × 4 ops = 32 variants"
  - "Top-level version: number on every variant (D-08 — sync engine reads without unwrapping payload)"
  - "Per-entity namespace exports (WalkthroughOutbox.Insert, NodeOutbox.Any, etc.) for ergonomic narrowing"
  - "assertNever exhaustiveness pattern documented in test fixture"
affects: [04-mobile-canvas, 05-sync-engine, 06-concerns-triage]

tech-stack:
  added: []
  patterns:
    - "Namespace-per-entity discriminated union (RESEARCH.md Option 3) — keeps the 32 variants browsable instead of a flat 32-line union"
    - "Type-only import from sibling shared modules (`import type { ... } from \"./types\"`) — keeps runtime imports zero so the file stays ESM-pure"
    - "Top-level version field (NOT inside payload) so version-aware upserts in Phase 5 work without payload unwrap"

key-files:
  created:
    - packages/shared/src/outbox.ts
    - packages/shared/src/outbox.test.ts
  modified:
    - packages/shared/src/index.ts (appended outbox barrel re-export)

key-decisions:
  - "Entity discriminator literals: walkthrough | floor | floorAsset | nodes (plural — matches existing localDatabase outbox table convention) | noteBlock | mediaAsset | audioRecording | audioRange. Phase 5 must use these strings verbatim."
  - "AudioRange does NOT extend SyncableEntity in current types.ts. The outbox AudioRange variant uses it as-is; Phase 5 will figure out the version-via-parent semantics. Documented in outbox.ts header so Phase 5 doesn't get surprised."
  - "Insert and Update share the entity payload type (full entity). Phase 5 may want partial-update semantics later — out of scope for Phase 1."
  - "TypeScript namespaces (rather than nested types or modules) chosen for ergonomic per-entity grouping. Compiles cleanly under verbatimModuleSyntax: true; emits as plain object closures at runtime, but since outbox.ts has zero runtime exports of namespaces (only types are exported), there is no JS output."

patterns-established:
  - "32-row ALL_ENTRIES fixture proves runtime exhaustiveness in addition to compile-time exhaustiveness from assertNever"
  - "Dual-version test (entry.version ≠ payload.version) documents that the outbox snapshot version is independent of the entity's own version field — Phase 5's conflict resolution will rely on this"

requirements-completed: [FND-02]

duration: 6min
completed: 2026-04-25
---

# Phase 01 / Plan 02: Outbox Contract Summary

**32-variant discriminated-union OutboxEntry covering 8 entities × 4 ops, with top-level version, ESM-pure shared module — locked for Phase 5's sync engine.**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-04-25 (this session, immediately after 01-01)
- **Completed:** 2026-04-25
- **Tasks:** 3
- **Files created:** 2 (outbox.ts, outbox.test.ts) + 1 modified (index.ts barrel)

## Accomplishments

- 32 typed (entity, op) variants covering Walkthrough, Floor, FloorAsset, Node, NoteBlock, MediaAsset, AudioRecording, AudioRange × insert/update/delete/upload
- Top-level `version: number` on every variant (D-08)
- assertNever-based exhaustiveness pattern documented as a runnable test
- Full shared package: 7 test files, 45 tests green; root typecheck (shared + web + mobile) green

## Task Commits

1. **Task 1 (outbox.ts):** `271e676` (feat)
2. **Task 2 (outbox.test.ts):** `74e9249` (test)
3. **Task 3 (index barrel):** `c76c80b` (refactor)

## Files Created/Modified

- `packages/shared/src/outbox.ts` — 106 lines, `import type` from `./types` only
- `packages/shared/src/outbox.test.ts` — 7 vitest assertions, 32-row fixture
- `packages/shared/src/index.ts` — appended `export * from "./outbox"`

## Decisions Made

- **Entity discriminator literals:** `walkthrough`, `floor`, `floorAsset`, `nodes` (plural), `noteBlock`, `mediaAsset`, `audioRecording`, `audioRange`. Plural `nodes` matches the existing `apps/mobile/src/storage/localDatabase.ts` outbox table convention so Phase 5 doesn't have to translate.
- **AudioRange caveat preserved:** The current types.ts AudioRange does NOT extend SyncableEntity. Outbox.ts header documents this so Phase 5 knows to treat AudioRange as a child of AudioRecording for version semantics.
- **Namespace-per-entity over flat union:** Picked RESEARCH.md Option 3. Each entity gets its own namespace with Insert/Update/Delete/Upload/Any types; the flat `OutboxEntry` union is built from the 8 `Any`s. Compiles cleanly under `verbatimModuleSyntax: true`.

## Deviations from Plan

None — plan executed exactly as written. All 3 tasks landed on the first try; vitest passed first run; typecheck green first run.

## Issues Encountered

None.

## User Setup Required

None — no external service configuration. (USER-SETUP.md is owned by Plan 03.)

## Next Phase Readiness

- **Wave 3 spikes (01-05, 01-06)** can begin once Plan 03 (Expo prebuild) lands — both spikes import from `@walkthrough/shared`, including the new outbox types if they want to write outbox entries during the spike runs (D-16 sanity check).
- **Phase 5 (sync engine):** OutboxEntry is the wire-format contract. Phase 5 swaps the untyped `SyncOperation` in mobile's localDatabase + syncQueue for this typed shape. Discriminator literals (especially `nodes` plural) must be honored verbatim.
- **Phase 4 (mobile canvas):** When mobile starts queuing real Node CRUD, the `NodeOutbox.Insert/Update/Delete` variants are ready to use directly.

---
*Phase: 01-foundations-spikes*
*Plan: 02-outbox-contract*
*Completed: 2026-04-25*
