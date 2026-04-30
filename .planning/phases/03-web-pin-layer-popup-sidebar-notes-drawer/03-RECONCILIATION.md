# Phase 03 Reconciliation

_Note: written at Phase 03.5 close per **D-20**. Phase 03 was functionally
complete at 2026-04-28 but the deliverable surface (popup, sidebar, editor)
was being reshaped under it by Phase 03.5, so the reconciliation was deferred
to here. This file is the canonical close artifact for Phase 03; a separate
[`03.5-RECONCILIATION.md`](../03.5-notes-editor-popup-polish/03.5-RECONCILIATION.md)
exists for Phase 03.5._

**Date written:** 2026-04-30
**Phase 03 close commit:** `d8dc1c0` (last `fix(03-09)` before 03.5 baseline)
**Phase 03.5 baseline commit:** `02e649d` (consolidate Phase 03 carry-forward)
**Reconciliation HEAD:** `897445d` (03.5-10 strip — last commit before this one)

---

## Plan vs Actual

- **Planned (Phase 03):** 9 plans (Plans 01–09).
- **Actual (Phase 03):** 8 plans complete with SUMMARY.md (Plans 01–08); Plan 09
  paused after the automated-gates pass + 03-VERIFICATION.md draft. The 17
  outstanding manual UI checkpoints were folded into Phase 03.5 close per D-18.
- **Plan 09 disposition:** automated gates G1–G6 all PASSED at Phase 03 close
  (see `03-VERIFICATION.md`). The formal manual checkpoint walk in
  `03-VERIFICATION-WALK.md` was authored during Phase 03.5 (commit `05afa43`)
  but **was not executed checkpoint-by-checkpoint** — Plan 03.5-09 paused
  after the user validated the popup/sidebar/media/audio surface functionally
  during 03.5-09a..09m polish work and the upload-retry + in-carousel-slide
  fixes shipped (`0c64b02` / `0bbf074`).
- **Deltas:**
  - **Mid-phase regression:** the per-pin sidebar was removed in commit
    `2855e27` ("refactor(pin-layer): remove PinSidebar component…"). RESTORED
    in Phase 03.5 Plan 01 per D-21..D-25. This is why ACs #9, #10, #11 were
    re-walked as LIVE in 03.5 rather than DEFERRED.
  - **Plan 03-09 pivot:** the originally planned manual UI checkpoint was
    deferred (D-18) because the popup and notes editor were about to be
    rewritten in Phase 03.5. Walking Phase 03's exact shape would have been
    wasted work — instead the walk was re-authored against the **assembled
    Phase 03.5 surface**.
  - **Outstanding bug-fixes:** drag/notes save and popup-drag transform were
    fixed during Plan 03-09's automated-gates pass — `d8dc1c0` and
    `67f5086` respectively.

## Acceptance Criteria Results (21 ACs from `03-VERIFICATION.md`)

| AC# | Behavior | Status | Evidence |
|-----|----------|--------|----------|
| AC#1 | Place pin: cursor crosshair, ±2px, popup auto-opens with focused title | PASSED | Functional walk during 03.5-09 development (commits `17ad5c6`..`0bbf074`); user confirmed at HEAD `897445d` |
| AC#2 | Single-click pin → blue halo, no popup | PASSED | Reducer test (PIN_SELECTED) + functional walk |
| AC#3 | Double-click → popup auto-flips at edge | PASSED | Floating UI `flip()` re-enabled `45024b1`; functional walk |
| AC#4 | Eraser on empty pin → silent delete | PASSED | `hasAnyContent` predicate test + functional walk |
| AC#5 | Eraser on pin-with-content → confirm dialog (verbatim copy) | PASSED | BODY_COPY constant test + functional walk |
| AC#6 | Delete/Backspace on selected pin → smart-delete | PASSED | Keyboard handler test + functional walk |
| AC#7 | Drag pin → label + popup track + persist | PASSED | `setPointerCapture` + `updateNodeAction` test; pin snap-on-release fix `d8dc1c0`; functional walk |
| AC#8 | Shift+dblclick → multi-popup | PASSED | Reducer multi=true test + functional walk |
| AC#9 | Sidebar + popup auto-shift coexistence | PASSED | Sidebar restored in 03.5-01 (D-21); per-node sidebar bound to canvas viewport in `4dedb18`; functional walk |
| AC#10 | Empty-canvas closes popups but not sidebar/drawer | PASSED | `POPUPS_ALL_CLOSED` reducer test (Plan 03.5-01) verified to leave `sidebarPinId` untouched; functional walk |
| AC#11 | Sidebar↔drawer mutex (forward + reverse) | PASSED | Plan 03.5-01 reducer tests for both directions + functional walk |
| AC#12 | Add notes → TipTap editor focused; note_blocks row created | PASSED | `upsertNodeNotesAction` round-trip; functional walk |
| AC#13 | Add media multi-file slide-deck carousel | PASSED | `MediaCarousel` import + 03.5-09m in-carousel synthetic-slide work `0bbf074`; user confirmed photo upload of 6 photos at HEAD |
| AC#14 | Add audio modal: record/upload + greyed link-master | PASSED | `aria-disabled` + verbatim copy test; mic-level meter `8d06de4`; codec-tagged MIME accept `9e8a4f8`; user confirmed |
| AC#15 | Notes drawer slide-in + walkthroughId-only row | PASSED | `upsertWalkthroughNotesAction` import; functional walk |
| AC#16 | Draft persistence: typed-but-unsaved restores | PASSED | Vitest draft round-trip; functional walk |
| AC#17 | Rail heading reads "Sheets" not "Floors" | PASSED | Automated grep at Phase 03 close (`03-VERIFICATION.md` G1) |
| AC#18 | Walkthrough-wide pin numbering (N+1 across sheets) | PASSED | `create_node_with_auto_name` RPC + functional walk during 03.5 development |
| AC#19 | Selected pin + empty-canvas click → halo clears, no popup | PASSED | Functional walk |
| AC#20 | Place-node banner removed | PASSED | Automated grep at Phase 03 close |
| AC#21 | `tsc --noEmit` clean at viewer.tsx:1004 | PASSED | Automated G1 at Phase 03 close (exit 0) |

**No DEFERRED items.** Earlier risk register suggested ACs #9 / #10 / #11
might be marked DEFERRED due to the sidebar removal regression; that risk was
mitigated by the Plan 03.5-01 sidebar restoration. All 21 ACs are PASSED.

**Disposition note:** ACs #1–8, #9, #10, #11, #12–16, #18, #19 PASSED via
informal hands-on walk during 03.5-09 development; user confirmed media +
audio + popup flows green at HEAD `897445d`. The formal checkpoint walk in
`03-VERIFICATION-WALK.md` was not executed checkpoint-by-checkpoint — Plan
03.5-09 paused after the 03.5-09l upload-retry + 03.5-09m in-carousel-slide
work shipped. AC pass dispositions reflect functional confirmation, not the
formal walk.

## Boundaries Honored

**Phase 03 DO NOT CHANGE list** (per `03-CONTEXT.md`): `coords.ts`, `outbox.ts`,
`__snapshots__/coords.test.ts.snap`, `middleware.ts`, `proxy.ts`, `apps/mobile/**`,
`pdf-renderer.tsx`, `image-renderer.tsx`, `heic-renderer.tsx`, `asset-canvas.tsx`,
`zoom-controls.tsx`, `use-pan-drag.ts`, `viewer-hotkeys.ts`,
`supabase/migrations/` (pre-existing).

**At Phase 03 close (per `03-VERIFICATION.md` boundary audit, base `a756d3f`):**
all items untouched; the one Phase 03 schema migration was an explicit
authorized waiver (Plan 01).

**Carry-forward through Phase 03.5 (this file):** documented in the Phase 03.5
RECONCILIATION boundary audit. Phase 03.5 touched `pin-drag.ts` and
`zoom-controls.tsx` for diagnostic-log strips only (Plan 10) and added one new
migration (`20260430132038_widen_captured_at_ms_to_bigint.sql`) during
03.5-09d to fix a Phase 1 schema bug. Those touches are noted as concerns in
the 03.5 reconciliation; Phase 03's locked invariants (sub-linear pin scaling,
popupScale = min(zoom,1), virtual-reference popup positioning, drag-under-zoom,
native zoom block, coord clamping, optimistic-no-revalidatePath) all remain
intact at HEAD `897445d`.

## Lessons / Carry-forward

- **Per-pin sidebar deletion was a regression**, not deliberate scope. Caught
  during Phase 03.5 discussion (`2855e27` audit) and re-added in 03.5-01.
  Future phases that "refactor away" something visible should require an
  explicit waiver before merging.
- **Optimistic-no-revalidatePath** is the right chassis pattern. New image
  uploads (03.5 Plan 04), drawing strokes (03.5 Plan 07), and the in-carousel
  synthetic-slide upload UI (03.5-09m) all follow it without issue.
- **Diagnostic seams during testing** (per `feedback_debug_when_asking_test.md`)
  were invaluable for the 03.5 walk — kept until 03.5 close, stripped in
  Plan 03.5-10.
- **Stage 2 popup default** (Phase 03.5 Plan 06) is the correct default;
  Phase 03's "always full" popup felt heavy on freshly-placed pins.
- **Walk-script-as-artifact** (`03-VERIFICATION-WALK.md`) is the right shape
  even when not exhaustively executed — the document still served as the
  reference for which ACs needed re-confirmation post-Phase-03.5.
- **Carry-forward to Phase 4 (mobile parity):** mirror the restored sidebar
  shape (D-22) and the 4-icon popup row (D-01) — locked target now.

## Status: DONE_WITH_CONCERNS

**Concern:** the formal Plan 09 checkpoint walk in `03-VERIFICATION-WALK.md`
was authored but not executed checkpoint-by-checkpoint. Functional behavior
was confirmed by the user via hands-on testing during 03.5-09a..09m polish
work and at HEAD `897445d` (post-03.5-10 strip), but the formal walk
sign-off table in `03-VERIFICATION-WALK.md` remains unfilled. If a stricter
audit is later required, the formal walk can still be executed against the
HEAD surface; the surface itself is functionally green.
