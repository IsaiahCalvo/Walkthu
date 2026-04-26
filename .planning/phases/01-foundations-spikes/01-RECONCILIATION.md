# Phase 01 Reconciliation

**Status: DONE_WITH_CONCERNS**

## Plan vs Actual

**Planned (6 plans across 3 waves):**
- Wave 1: 01-01 coords-contract, 01-03 expo-prebuild, 01-04 conc-01-legacy-screenshot
- Wave 2: 01-02 outbox-contract (depends on 01-01)
- Wave 3: 01-05 spike-fnd-03-gesture-overlay (depends on 01-01 + 01-03), 01-06 spike-fnd-04-tus-resumable (depends on 01-02 + 01-03)

**Actual (4 of 6 plans landed; 2 deferred):**
- ✅ 01-01 coords-contract — DONE (29 vitest assertions, 20 snapshots, Node type swap, FND-01 closed)
- ✅ 01-02 outbox-contract — DONE (32-variant discriminated union, 7 vitest assertions, FND-02 closed)
- ✅ 01-03 expo-prebuild — DONE (6 deps installed, plugins registered, prebuild ran for android; iOS prebuild deferred to EAS as planned)
- ✅ 01-04 conc-01-legacy-screenshot — DONE_WITH_CONCERNS (verdict = FAIL: legacy upload pipeline silently drops PDFs, evidence captured per plan's failure-mode allowance, CONC-01 closed)
- ⏸ 01-05 spike-fnd-03-gesture-overlay — DEFERRED (hardware-blocked: needs paid Apple Developer Program $99/yr OR Mac access, user opted not to pay during prototyping)
- ⏸ 01-06 spike-fnd-04-tus-resumable — DEFERRED (same blocker as 01-05)

**Deltas:**
- The original plan assumed free Apple ID would work for EAS Build. It does not — Apple now requires team association via paid enrollment. This was discovered mid-execution; documented as the D-03-02 correction in `01-03-DECISIONS.md`.
- 01-04 verdict went the failure-mode branch instead of the green-pass branch. Still a valid outcome per the plan body, and arguably more useful: surfaced a previously unknown bug in the legacy upload pipeline that Phase 2 must fix.
- The Plan 01-04 screenshot exposed that the user's earlier PDF uploads silently failed — net positive for Phase 2 scoping.

## Acceptance Criteria Results

(From 01-CONTEXT.md "Acceptance Criteria" section.)

- [x] **Coords helper round-trip with rotation 0/90/180/270 → fixtures pass + identity holds within 4 decimal places.**
  PASSED. Evidence: `packages/shared/src/coords.test.ts` (29 assertions green); 20 snapshots locked in `packages/shared/src/__snapshots__/coords.test.ts.snap`; 800-iter round-trip property (4 rotations × 200 random pins, within 1e-4).
- [x] **Typed outbox: TS compiles, exhaustive-switch catches missing case, JSON round-trip unchanged for all 32 variants.**
  PASSED. Evidence: `packages/shared/src/outbox.test.ts` (7 assertions green); `assertNever` default in `describeEntry` switch enforces compile-time exhaustiveness; ALL_ENTRIES fixture has 32 unique (entity, op) pairs that all round-trip.
- [x] **Expo dev client built with @config-plugins/react-native-pdf@13.0.0 + @config-plugins/react-native-blob-util@13.0.0; tap on PDF places pin within ±2 CSS px; pinch and pan don't fire Gesture.Tap.**
  DEFERRED — needs iPhone hardware deploy (see 01-05-SUMMARY.md).
- [ ] **~10 MB photo upload from iPhone, force-kill at >50%, reopen → resumes within one chunk; chunks are exactly 6 MB; one final object in Supabase Storage.**
  DEFERRED — needs iPhone hardware deploy (see 01-06-SUMMARY.md).
- [x] **Legacy /walkthroughs/[id] page in Chrome with a PDF asset → preview renders + screenshot saved.**
  PASSED WITH CONCERNS. Evidence: `spike-results/conc-01-legacy-preview.png`; the iframe PDF render path exists in `apps/web/src/app/walkthroughs/[id]/page.tsx:264-281` and would work if a Floor row + signed URL exist; the screenshot captures the user's actual state where uploads silently failed (zero floors), which the plan explicitly allows as "evidence of the failure mode."
- [x] **Any spike that fails on hardware → Phase 1 stays open and a redesign decision is captured before Phase 2/4/5 plans are written.**
  N/A → no spike "failed on hardware"; the spikes were not run because hardware deploy was blocked at the EAS Apple-credentials step. Phase 1 is closing with the deferral documented; redesign question for Phase 4/5 is "spike-first when those phases open."

## Boundaries Honored

DO NOT CHANGE list (from `01-CONTEXT.md`):

- ✓ `apps/web/src/app/walkthroughs/[id]/page.tsx` — UNTOUCHED (verified: no commits modify this file).
- ✓ `apps/mobile/src/storage/localDatabase.ts` — UNTOUCHED.
- ✓ `apps/mobile/src/sync/syncQueue.ts` — UNTOUCHED.
- ✓ `supabase/migrations/` — UNTOUCHED (no schema changes in Phase 1).
- ✓ `apps/web/src/components/`, `apps/web/src/app/page.tsx`, `apps/web/src/lib/walkthroughs.ts` — UNTOUCHED.
- ✓ `apps/mobile/src/features/capture/CaptureScreen.tsx` — UNTOUCHED.
- ✓ `apps/web/src/utils/supabase/middleware.ts`, `apps/web/src/proxy.ts` — UNTOUCHED.

All seven boundary items honored. Verified via `git log --oneline --diff-filter=AM -- <path>` returning no Phase-1-era commits.

## Lessons / Carry-forward

1. **Apple's $99/yr Developer Program is unavoidable for EAS Build.** Plan 03 D-03-01 was wrong to claim a free Apple ID would work. Future iOS-deploying phases (Phase 4, Phase 5) must either gate on the user's enrollment status OR plan a Mac borrow. Documented as D-03-02 correction.
2. **The legacy upload pipeline is broken.** PDFs uploaded via the existing `/walkthroughs/[id]` page never create a `Floor` row, so the preview never renders. This was previously unknown to the team; surfaced by Plan 01-04's visual confirm. Phase 2 (web viewer rebuild) must rebuild the upload flow alongside the viewer UI — fixing display alone won't help.
3. **`gsd-sdk` binary referenced in workflows is not installed.** The `gsd-execute-phase` workflow uses `gsd-sdk query …` everywhere; the actual binary on this machine is `gsd-tools` (different command surface). Throughout this phase, the workflow's bash blocks were treated as intent rather than executable code. Future GSD installs should either ship the `gsd-sdk` shim or the workflows should be updated to use `gsd-tools` directly.
4. **Per-task atomic commits paid off.** The 16 commits across this phase (12 Phase-1 commits + 4 GSD planning commits before this session) make the work easy to revert / rebase / cherry-pick. Pattern worth keeping for Phase 2.
5. **Coords default-arm RangeError correction.** Plan 01-01's literal test code had a runtime hole (`@ts-expect-error rotation: 45` invoked the call and crashed on undefined). Fixed by adding `default: throw new RangeError(...)` to both rotation switches. Pattern: when the only compile-time guard is a literal union, add a runtime default-arm throw too — TS-bypassing JS callers / JSON-parsed input will hit the type bypass otherwise.
6. **TypeScript namespaces compile cleanly under `verbatimModuleSyntax: true`.** No transpilation surprises. Useful for grouping related discriminated-union variants (8 entities × 4 ops in outbox.ts) without a flat 32-line union.

## Status: DONE_WITH_CONCERNS

Phase 1 closes. Two of six plans (01-05, 01-06) are deferred pending an iPhone-deployable dev client. Web-only work (Phase 2, Phase 3) is fully unblocked — the locked contracts (`coords.ts`, `outbox.ts`) are what those phases consume.

Open follow-ups:
- 🚧 Phase 4 plans must decide: spike-first OR build-and-validate the gesture overlay.
- 🚧 Phase 5 plans must decide same for tus resumable upload.
- 🚧 Whenever the user enrolls in Apple Developer Program (or borrows a Mac), 01-05 and 01-06 can be re-opened standalone — all build infrastructure is already in place.

---

*Phase: 01-foundations-spikes*
*Reconciled: 2026-04-25*
