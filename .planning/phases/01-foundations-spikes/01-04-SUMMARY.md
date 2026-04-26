---
phase: 01-foundations-spikes
plan: 04
subsystem: web-legacy
tags: [conc-01, screenshot, legacy-pdf-preview, phase-2-input]

requires: []
provides:
  - "Visual evidence of the legacy /walkthroughs/[id] page state (screenshot + RESULTS.md)"
  - "Failure-mode documentation: the legacy upload pipeline silently drops PDF uploads (no Floor row created)"
  - "Confirmation that the iframe PDF render path exists in code but is unreachable due to the upload bug"
affects: [02-web-viewer-shell-format-support, 06-concerns-triage-demo-ready-gate]

tech-stack:
  added: []
  patterns: []

key-files:
  created:
    - .planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png
    - .planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md
  modified: []

key-decisions:
  - "Verdict = FAIL (broken-upload). Per plan: 'either a working preview OR documented failure mode' — both branches are valid. We took the failure-mode branch because the user discovered the upload itself is broken."
  - "No web/ code was modified. CONC-01 is visual-confirm-only per the DO NOT CHANGE list."

patterns-established:
  - "Phase 1 spike artifacts live under .planning/phases/01-foundations-spikes/spike-results/<artifact>"

requirements-completed: [CONC-01]

duration: 5min
completed: 2026-04-25
---

# Phase 01 / Plan 04: Legacy Screenshot Summary

**Visual confirm of the legacy /walkthroughs/[id] page surfaced a previously unknown bug — the upload pipeline silently drops PDFs, so the iframe preview path in code is unreachable. Logged for Phase 2's web rebuild.**

## Performance

- **Duration:** ~5 min (user-driven; Claude wrote RESULTS.md from the screenshot)
- **Started:** 2026-04-25
- **Completed:** 2026-04-25
- **Tasks:** 1 (visual confirm + artifact capture)
- **Files created:** 2 (PNG + RESULTS.md)

## Accomplishments

- Screenshot of the legacy walkthrough detail page captured under `spike-results/conc-01-legacy-preview.png`
- RESULTS.md documents the failure mode (upload silently drops; "No floors yet" persists despite a successful-looking upload)
- Phase 2 input note: rebuild must include the upload pipeline fix, not just the viewer UI

## Task Commits

Single commit (next): documents the artifact + RESULTS.md.

## Files Created/Modified

- `.planning/phases/01-foundations-spikes/spike-results/conc-01-legacy-preview.png` — full-page Chrome capture of the broken-upload state
- `.planning/phases/01-foundations-spikes/spike-results/conc-01-RESULTS.md` — pass/fail verdict, URL, browser, failure-mode notes

## Decisions Made

- **Verdict = FAIL (broken-upload).** Both verdicts (working preview or documented failure mode) are valid per the plan. The failure mode is more useful for Phase 2 than a green pass would have been.
- **No code modified.** CONC-01 is visual-confirm-only; the upload bug is recorded for Phase 2 / Phase 6 to fix.

## Deviations from Plan

None — the plan explicitly allowed the failure-mode branch.

## Issues Encountered

The investigation surfaced a pre-existing upload bug unrelated to Phase 1 scope. Fixing it is Phase 2's job (web viewer + upload rebuild) and possibly Phase 6's job (CONC-04 backfill / data integrity).

## User Setup Required

None.

## Next Phase Readiness

- Plan 01-04 closed.
- Phase 2 has a new input: rebuild the upload pipeline alongside the viewer UI. Document this in Phase 2's CONTEXT.md when it's spec'd.

---
*Phase: 01-foundations-spikes*
*Plan: 04-conc-01-legacy-screenshot*
*Completed: 2026-04-25*
