---
phase: 01-foundations-spikes
plan: 01
subsystem: shared-types
tags: [coords, geometry, rotation, vitest, typescript, contracts]

requires: []
provides:
  - Pure-TS rotation-aware px↔canonical helpers (toCanonical, fromCanonical)
  - PageRotation literal union (0|90|180|270) — TS-enforced + runtime RangeError default
  - PinCoord canonical shape ({pageIndex, xPct, yPct}) replacing legacy Node.x/y
  - 4-decimal persist rounding + [0,1] clamping + degenerate-rect RangeError
  - 20 locked rotation snapshots + 800-iter round-trip property
affects: [02-web-viewer, 03-pin-layer, 04-mobile-canvas, 05-sync-engine, 06-concerns-triage]

tech-stack:
  added: []
  patterns:
    - "Pure-shared module (zero React/Next/Expo/RN imports) — coords.ts is the canonical example for future shared additions"
    - "Input-object function signature copied from audio.ts (FooInput → FooOutput)"
    - "Discriminated literal union with default-arm RangeError — TS catch + runtime catch in one shape"

key-files:
  created:
    - packages/shared/src/coords.ts
    - packages/shared/src/coords.test.ts
    - packages/shared/src/__snapshots__/coords.test.ts.snap
    - packages/shared/src/index.ts (barrel re-export added)
    - packages/shared/src/types.ts (Node x/y → pageIndex/xPct/yPct)
  modified: []

key-decisions:
  - "Function naming: toCanonical / fromCanonical (D-04 discretion exercised — picked Option A from RESEARCH.md)"
  - "Switch statement gets a default arm that throws RangeError(`Invalid rotation: ${n}`) — protects runtime when callers bypass TS (e.g. JS callers, JSON-parsed input). Did NOT exist in plan's literal code; added because the plan's @ts-expect-error test invoked the call at runtime and crashed on undefined access (planning defect — fix is local + safer than pure compile-time guard)."
  - "Zero TODO punts needed — no downstream apps consume the shared Node type directly. Web reads Supabase row types (`.select('id,floor_id,title,x,y,...')` infers x/y from columns), mobile uses LocalNode from localDatabase.ts. Forward-looking contract; legacy x/y in apps/* stays untouched per CONTEXT.md DO NOT CHANGE."

patterns-established:
  - "Locked snapshot test pattern: 4 rotations × 5 sample taps = 20 .snap entries committed as the canonical answers (Phase 4 must NOT change without explicit approval)"
  - "200-iter hand-rolled round-trip property test (no fast-check) per RESEARCH.md mandate"

requirements-completed: [FND-01]

duration: 8min
completed: 2026-04-25
---

# Phase 01 / Plan 01: Coordinate Contract Summary

**Pure-TS rotation-aware coordinate math + canonical PinCoord shape, locked with 20 snapshots and 800-iter round-trip — every later phase imports this.**

## Performance

- **Duration:** ~8 min
- **Started:** 2026-04-25 (this session)
- **Completed:** 2026-04-25
- **Tasks:** 3
- **Files created:** 5 (coords.ts, coords.test.ts, snap file, index.ts barrel update, types.ts Node update)

## Accomplishments

- `toCanonical` + `fromCanonical` with rotation 0/90/180/270 round-trip parity within 1e-4
- 4-decimal persist rounding + [0,1] clamp + RangeError on degenerate or invalid input
- Node type swapped to `{pageIndex, xPct, yPct}` (legacy `x/y` removed) — zero downstream compile breakage
- 29 vitest assertions green; 20 snapshot entries locked under `__snapshots__/`
- Coords barrel-exported through `packages/shared/src/index.ts`

## Task Commits

1. **Task 1 (coords.ts):** `071c5d8` (feat)
2. **Task 2 (coords.test.ts + snapshots):** `12b78af` (test)
3. **Task 3 (Node swap + barrel):** `c814fc1` (refactor)

## Files Created/Modified

- `packages/shared/src/coords.ts` — new module, 129 lines, zero imports
- `packages/shared/src/coords.test.ts` — 29 tests across 3 describe blocks
- `packages/shared/src/__snapshots__/coords.test.ts.snap` — 20 locked snapshot answers
- `packages/shared/src/types.ts` — `Node.x/y` → `Node.pageIndex/xPct/yPct`
- `packages/shared/src/index.ts` — appended `export * from "./coords"` (outbox barrel deferred to Plan 02 to avoid Wave-1 file collision)

## Decisions Made

- **Function naming:** `toCanonical` / `fromCanonical` (D-04 discretion). Picked Option A from RESEARCH.md so downstream callers have one consistent vocabulary; no `pxToPagePercent` aliases.
- **Default arm RangeError:** Added `default: throw new RangeError(...)` to both rotation switches even though `PageRotation` is a literal union. Reason: the plan's `@ts-expect-error rotation: 45` test invokes the call at runtime, which falls through the switch and crashes on undefined property access. The default arm makes the invalid-rotation failure a clean, typed throw instead of a TypeError on undefined. Asserted with `expect(...).toThrow(RangeError)` in the test.
- **Snapshots committed:** `__snapshots__/coords.test.ts.snap` is the canonical answer key for px↔canonical conversion. Phase 4 mobile work must not regenerate these without explicit review.

## Deviations from Plan

### Auto-fixed Issues

**1. [Test pattern — Generator self-eval blind spot] Plan's invalid-rotation test crashed at runtime**
- **Found during:** Task 2 (running `npx vitest run coords.test.ts`)
- **Issue:** Plan's literal test code wrapped `toCanonical(...rotation: 45)` in `@ts-expect-error` only — the call still ran and threw `TypeError: Cannot read properties of undefined (reading 'x')` because the rotation switch had no default.
- **Fix:** (a) Added `default: throw new RangeError(...)` to both rotation switches in `coords.ts`. (b) Wrapped the test call in `expect(() => ...).toThrow(RangeError)` so it asserts both compile-time (`@ts-expect-error`) AND runtime (RangeError) guards.
- **Files modified:** `packages/shared/src/coords.ts`, `packages/shared/src/coords.test.ts`
- **Verification:** `npx vitest run coords.test.ts` → 29 passed.
- **Committed in:** `071c5d8` (default arm) + `12b78af` (test wrapping)

---

**Total deviations:** 1 auto-fixed (test correctness defect in plan)
**Impact on plan:** Strict improvement. The default arm closes a real runtime hole — JS callers, JSON-parsed input, or future TS narrowing bugs would have crashed silently otherwise. No scope creep.

## Issues Encountered

None beyond the deviation above.

## User Setup Required

None — no external service configuration. (USER-SETUP.md is owned by Plan 03.)

## Next Phase Readiness

- **Plan 02 (outbox-contract)** can begin immediately — depends on this plan only for the established "pure-shared module" pattern; coord types are independent.
- **Forward fan-out warning for Phase 2 / 3 / 4:** When the web viewer rebuild (Phase 2) and mobile canvas (Phase 4) start, they MUST import `Node` from `@walkthrough/shared` (not local Supabase row types) to inherit `pageIndex/xPct/yPct`. Existing legacy callers that read `node.x` / `node.y` (e.g. `apps/web/src/app/walkthroughs/[id]/page.tsx` lines 121/308–309 on Supabase rows; `apps/mobile/src/features/capture/CaptureScreen.tsx` lines 213–214 on `LocalNode`) operate on different shapes — they stay untouched in Phase 1 per CONTEXT.md DO NOT CHANGE list.
- **Backfill (CONC-04 / Phase 6):** SQL `version=1` + `(50,50)` placeholder zero-out is still owed; no real pin data exists yet so this is purely defensive.

---
*Phase: 01-foundations-spikes*
*Plan: 01-coords-contract*
*Completed: 2026-04-25*
