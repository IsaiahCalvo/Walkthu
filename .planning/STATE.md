---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: phase-discussing
stopped_at: Phase 03 context gathered; ready to plan
last_updated: "2026-04-27T20:35:00.000Z"
last_activity: 2026-04-27 -- Phase 03 context gathered (CONTEXT.md written; ready for /gsd-plan-phase 3)
progress:
  total_phases: 6
  completed_phases: 2
  total_plans: 11
  completed_plans: 11
  percent: 100
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-04-25)

**Core value:** Stand in a building, drop a pin on a floor plan exactly where you are looking, and have audio + media + notes attached to that exact spot — without breaking the live conversation and without needing perfect connectivity.
**Current focus:** Phase 03 — Web Pin Layer, Popup, Sidebar & Notes Drawer

## Current Position

Phase: 03 (web-pin-layer-popup-sidebar-notes-drawer) — READY TO PLAN
Plan: 0 of TBD (Phase 03 has not been discussed/planned yet)
Status: Phase 03 context gathered — ready to plan
Last activity: 2026-04-27 -- Phase 03 CONTEXT.md written (single=select / double=open redesign, scope expansion to web media+audio+TipTap rich text, "Sheets" rail rename, walkthrough-wide pin numbering)

Progress: [███░░░░░░░] 33%  (2 of 6 phases complete)

## Performance Metrics

**Velocity:**

- Total plans completed: 11 (6 in Phase 1 + 5 originals in Phase 2; 25 fix-plan addendums shipped on top of Phase 2 are tracked as deltas, not plan-count increments — consistent with how Phase 1 counted)
- Average duration: —
- Total execution time: —

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 1. Foundations & Spikes | 6/6 | — | — |
| 2. Web Viewer Shell + Format Support | 5/5 (+ 25 fix-plan addendums) | — | — |
| 3. Web Pin Layer, Popup, Sidebar & Notes Drawer | 0/TBD | — | — |
| 4. Mobile Canvas & Pin Parity | 0/TBD | — | — |
| 5. Audio Lifecycle, Sync Engine & File Uploads | 0/TBD | — | — |
| 6. Concerns Triage & Demo-Ready Gate | 0/TBD | — | — |

**Recent Trend:**

- Last 5 plans: 02-26, 02-27, 02-28, 02-30, 02-RECONCILIATION (per-page rasterize → DPI baseline → cap rasterize scale → adaptive DPR + 1400% → phase close)
- Trend: Heavy late-phase iteration on viewer interactions (zoom/scroll/fidelity); architecture stabilized at 02-30. Phase 02 RECONCILIATION written 2026-04-27.

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table. Recent decisions affecting current work:

- Pre-roadmap: Web viewer first, then mobile parity, then concerns (drives Phase 2/3 ahead of Phase 4, with Phase 6 as the final gate).
- Pre-roadmap: Native PDF rendering on both web and mobile (`react-pdf` web, `react-native-pdf` mobile) — Phase 1 spike validates the mobile gesture-overlay approach before the rest of mobile commits to it.
- Pre-roadmap: Coordinates stored as `{ pageIndex, xPct, yPct }` in `packages/shared/src/coords.ts` — load-bearing for web↔mobile parity; Phase 1 must lock the math before any pin work persists.
- Pre-roadmap: Single-popup default + shift+click multi; ⤢ expand to sidebar / ⇲ collapse back; click-empty-canvas closes all popups (Phase 3 success criteria reflect this).
- Pre-roadmap: Internal-use milestone — target is "demo without embarrassment", not "ready for paying customers". Coarse granularity, no premature optimization.
- Phase 02 close: Viewer architecture is locked — virtual canvas + adaptive DPR + per-page settle re-rasterize + `usePanDrag(ref, enabled, onPan)`. Phase 03 must reuse, not replace.

### Pending Todos

None yet — Phase 03 not yet discussed/planned.

### Blockers/Concerns

- Phase 1 Spike A (mobile gesture overlay on `react-native-pdf`) is MEDIUM-confidence and gates Phase 4. If the overlay strategy fails on real devices, mobile pin UX needs a redesign — flag as a real go/no-go before opening Phase 4.
- Phase 1 Spike B (tus-js-client + RN + Supabase resumable endpoint, custom SQLite `urlStorage`) gates Phase 5 file-upload work. Vendor-claimed RN support but Supabase docs are silent — verify on real device before the rest of Phase 5 builds on it.
- Phase 3 inheriting one pre-existing typecheck error at `apps/web/src/components/viewer/walkthrough-viewer.tsx:1004` (`<ZoomControls onZoomPercentChange>`); doesn't block runtime; sweep when next touching the file. Logged in `02-deferred-items.md`.

## Deferred Items

Items acknowledged and carried forward (out of scope for this milestone per PROJECT.md / REQUIREMENTS.md):

| Category | Item | Status | Deferred At |
|----------|------|--------|-------------|
| Drawing | Pen + highlighter strokes actually drawing (toolbar buttons exist as stubs in v1) | v2 | Roadmap creation |
| Notes | Stylus / freehand input in notes drawer | v2 | Roadmap creation |
| Sync | Periodic background sync + exponential-backoff retries | v2 | Roadmap creation |
| Sharing | Public share links, expiry, access logs | v2 | Roadmap creation |
| Product | Transcription, action items, playback timeline, movement tracking, templates, AI smart linking, billing, multi-tenant polish | Out of scope | PROJECT.md |
| Brownfield | 0-floor walkthrough cleanup migration | Phase 6 (alongside CONC-04) | Phase 02 close |
| Perf | Real-device PDF render perf gate | Phase 6 | Phase 02 close |

## Session Continuity

Last session: 2026-04-27T20:35:00.000Z
Stopped at: Phase 03 context gathered; ready to plan
Resume file: .planning/phases/03-web-pin-layer-popup-sidebar-notes-drawer/03-CONTEXT.md  (next action: `/gsd-plan-phase 3`)
