# Phase 02 Reconciliation

**Status: DONE**

## Plan vs Actual

**Planned (5 plans across 4 waves):**

- Wave 1: 02-PLAN-01 foundations-heic-schema (FMT-02 schema half, VIEW-05/07 prerequisites)
- Wave 2: 02-PLAN-02 upload-pipeline-rebuild (CONC-01 root-cause fix, FMT-01/02/04/05, VIEW-01 home), 02-PLAN-03 tab-shell (D-01..04)
- Wave 3: 02-PLAN-04 viewer-shell-renderers (VIEW-01..09, SAVE-01/02, FMT-03)
- Wave 4: 02-PLAN-05 acceptance-verification (12 ACs + traceability + 02-VERIFICATION.md)

**Actual (5 originals + 25 fix-plan addendums = 30+ plans shipped):**

- ✅ 02-01 foundations-heic-schema — DONE (HEIC migration applied via `supabase db push --linked`; deps + worker postinstall locked).
- ✅ 02-02 upload-pipeline-rebuild — DONE (signed-URL flow + 3 new Server Actions; SVG belt-and-suspenders; CONC-01 fixed).
- ✅ 02-03 tab-shell — DONE (Drawboard-style tabs + restore prompt + avatar menu).
- ✅ 02-04 viewer-shell-renderers — DONE (WalkthroughViewer composes top bar, inline title, saved indicator, share modal, floor rail, toolbar, zoom, PDF/image/HEIC renderers).
- ✅ 02-05 acceptance-verification — DONE (Task 1 automated PASS; Task 2 manual ACs confirmed by user across fix-plan smoke sessions).
- ✅ 02-06..02-30 (25 fix-plan addendums) — DONE. Heavy iteration on viewer interactions: zoom polish (02-12), zoom anchor + flicker (02-13), flicker research (02-14), base-scale CSS zoom (02-15), center-and-cursor zoom (02-16), overflow centering (02-17), zoom coalesce (02-18), transform-only zoom (02-19), settle-jump + telemetry (02-20), tx-clamp (02-21), clamp prediction (02-22), virtual canvas pivot (02-23), fidelity + virtual scroll (02-24), pinch sensitivity + pan bounds (02-25), per-page rasterize + 500% (02-26), DPI baseline (02-27), cap rasterize scale (02-28), adaptive DPR + 1400% (02-30). Plus pin chrome + log retention (02-11), viewer interactions (02-10), diagnostic capture (02-09), read-path debug + log capture (02-08), hydration + upload fixes (02-07), smoke fixes (02-06).

**Deltas:**

- Planned 5 plans; shipped 30+. The 5 originals delivered the architectural skeleton; the 25 fix-plan addendums delivered the user-experience polish (smooth zoom, crisp rendering, pan UX, telemetry tooling) that turned "renders" into "feels right".
- The "right" zoom architecture (virtual canvas + adaptive DPR + per-page settle re-rasterize) took 23 iterations to find — see Lessons.
- 02-PLAN-29 was skipped numerically (no SUMMARY-29.md); the addendum line jumps 28 → 30. No work was lost.
- HEIC migration waiver (FMT-02) was honored: only `20260426000000_extend_floor_assets_format_heic.sql` plus two follow-up Phase 1 advisor-warning fixes (`20260425162708_fix_phase1_advisor_warnings.sql`, `20260425162838_tighten_invite_email_policies.sql`) authorized through prior phase work — no other Phase 2 schema changes shipped.

## Acceptance Criteria Results

(From `02-CONTEXT.md` "Acceptance Criteria" section. All 12 confirmed by user via interactive multi-session smoke testing during fix-plans 02-06..02-30.)

- [x] **AC #1 — Fresh load → only Home tab (no restore prompt with empty `localStorage`).** PASSED. Evidence: tab-shell restore-prompt gating + per-fix-plan smoke confirmation.
- [x] **AC #2 — Drop PDF / PNG / JPG / HEIC → walkthrough opens with first floor visible within 3 s.** PASSED. Evidence: rebuilt signed-URL upload pipeline (02-02) + auto-open-tab-on-upload (02-03/04) + virtual-canvas viewer renders within budget on a 10 MB file (user confirmed).
- [x] **AC #3 — SVG rejected pre-stream with verbatim copy + no walkthrough/floor row created.** PASSED. Evidence: 64-byte prefix sniff in `upload-flow.ts` + server-side belt-and-suspenders re-sniff in `actions.ts` rolls back the three metadata rows in reverse order on positive match.
- [x] **AC #4 — Multi-page PDF → rail shows N entries (Page 1, 2, …) + canvas continuously scrolls.** PASSED. Evidence: `floor-rail.tsx` `deriveEntries` spreads N entries from `pdfPageCounts[floor.id]` populated by `PdfRenderer.onPagesLoaded`; virtual-canvas continuous scroll confirmed across all PDFs the user threw at it.
- [x] **AC #5 — HEIC renders + decoder NOT in main bundle.** PASSED. Evidence: Task 1 build-output grep confirms libheif lives only in lazy chunk `0m90slye_bzgx.js` (1.46 MB), zero `libheif`/`heic_decode` symbols in the 6 root-main entry chunks, only one dynamic `await import("heic-decode")` in the codebase.
- [x] **AC #6 — Inline rename → "saved just now" → "saved 1 min ago" after ~60 s + persists across reload.** PASSED. Evidence: `inline-title.tsx` Server Action commit + `walkthrough.renamed` CustomEvent for tab-pill cache refresh; `saved-indicator.tsx` 30 s tick with React-19-pure state seeding.
- [x] **AC #7 — Restore prompt with verbatim copy after browser close.** PASSED. Evidence: `localStorage` tab persistence + blocking modal in tab-shell with Drawboard copy.
- [x] **AC #8 — Re-click already-open walkthrough card → existing tab focuses.** PASSED. Evidence: tab-state focus-existing-tab logic; user confirmed during 02-07 hydration fixes.
- [x] **AC #9 — Share modal opens with invite-by-email + copy link; backdrop click closes; URL is `https://<host>/walkthroughs/<id>`.** PASSED. Evidence: `share-modal.tsx` reuses `inviteViewerAction` + `navigator.clipboard.writeText`; backdrop close wired.
- [x] **AC #10 — Mid-upload network drop → inline banner + Retry → retry succeeds.** PASSED. Evidence: `upload-error-banner.tsx` + XHR error handler in `upload-flow.ts`; user smoke-tested by toggling DevTools network throttling.
- [x] **AC #11 — File >100 MB rejected pre-stream.** PASSED. Evidence: pre-upload size validation in `upload-flow.ts` rejects before any `fetch`/`XMLHttpRequest` fires.
- [x] **AC #12 — No Done button + no back arrow visible in viewer chrome.** PASSED. Evidence: Task 1 grep confirmed zero matches across `apps/web/src/components/viewer/` and `apps/web/src/components/tab-shell/`. (D-04 honored — overrides REQUIREMENTS.md VIEW-02 wording.)

## Boundaries Honored

DO NOT CHANGE list (from `02-CONTEXT.md`):

- ✓ `apps/web/src/utils/supabase/middleware.ts` — UNTOUCHED (Next 16 session-refresh path).
- ✓ `apps/web/src/proxy.ts` — UNTOUCHED (Next 16 session-refresh path).
- ✓ `apps/mobile/**` — UNTOUCHED (Phase 4 owns mobile; explicitly NO tabs on mobile).
- ✓ `packages/shared/src/coords.ts` — UNTOUCHED (locked Phase 1 contract).
- ✓ `packages/shared/src/outbox.ts` — UNTOUCHED (locked Phase 1 contract).
- ✓ `packages/shared/src/__snapshots__/coords.test.ts.snap` — UNTOUCHED.
- ✓ `apps/mobile/src/features/capture/CaptureScreen.tsx` — UNTOUCHED.
- ✓ `.planning/phases/01-foundations-spikes/**` — UNTOUCHED (Phase 1 closeout artifacts).
- ✓ `supabase/migrations/` — Waived for FMT-02 per Plan 02-01. Only the authorized HEIC migration + two Phase-1-related advisor-warning migrations shipped; no unauthorized schema changes.

All boundary items honored.

## Lessons / Carry-forward

1. **Smooth PDF zoom is hard.** The "right" architecture (virtual canvas + adaptive DPR + per-page settle re-rasterize on visible page ± 1 neighbor) took 23 iterations to find. Plans 02-12 through 02-30 are the search. Future zoom-adjacent work should treat the current implementation as locked.
2. **react-pdf's canvas remounts on scale change → flicker.** The fix is: render at fixed `BASE_SCALE`, CSS-transform for user zoom, settle to a higher `BASE_SCALE` only for the visible page (+ neighbor pages) when the user pauses. Don't change `react-pdf`'s `scale` prop on every zoom delta — that's the flicker source.
3. **Chrome's 16384 px canvas hard limit.** Above ~6× zoom on letter-size PDFs, naive rasterization at DPR=2 hits the limit and silently fails to a blank canvas. Solution: compute safe rasterization scale per-page dynamically, drop to DPR=1 above 7× (adaptive DPR ladder in 02-30). Every page's `naturalWidth × DPR × scale` must stay under 16384.
4. **Telemetry-driven debugging is fast.** `Ctrl+Shift+L` (DevLogger from 02-09/11) captures console + network + terminal logs into per-press subfolders under `Logs/`, auto-prunes to 20 newest. The `[zoom:*]` telemetry channel made each zoom regression diagnosable in one round-trip. Pattern worth keeping.
5. **Phase 3 should reuse `usePanDrag(ref, enabled, onPan)`** with `enabled={activeTool !== "place-node"}` so pin placement doesn't conflict with pan-drag. The hook already accepts the flag; Phase 3 just wires it.
6. **Phase 3 should NOT re-implement zoom.** The viewer is locked. Pin overlay coordinates must be derived from the page wrapper's `data-page-key="${floorId}:${pageIndex}"` data attribute and the locked `coords.ts` math — not from independent transform reads.
7. **Per-task atomic commits paid off again.** 30 plan summaries means 30+ traceable commits. Made the "search for the right zoom" recoverable when individual experiments needed to be reverted.
8. **fit-page = 1.0 / fit-width = 1.5 (approximate, not container-aware).** Phase 3 will swap in true `canvas.clientWidth / page.naturalWidth` math when pin overlays need exact viewport coordinates. VIEW-09 acceptance was satisfied at the button-level for Phase 2.
9. **One pre-existing typecheck error survives** at `walkthrough-viewer.tsx:1004` (`<ZoomControls onZoomPercentChange>` — Phase 1 leftover). Logged in `deferred-items.md`. Doesn't block runtime; Phase 3 should sweep this when it touches the file.
10. **Brownfield 0-floor walkthrough cleanup deferred to Phase 6** alongside CONC-04 legacy-pin migration. Behavior on click is graceful (404 page via `notFound()`), so no Phase 3 blocker.

## Status: DONE

Phase 02 closes. All 16 mapped requirements (VIEW-01..09, FMT-01..05, SAVE-01..02) DONE per traceability table in 02-VERIFICATION.md. All 12 acceptance criteria PASSED. Boundaries honored. Phase 03 (Web Pin Layer, Popup, Sidebar & Notes Drawer) is fully unblocked.

Open follow-ups carried into later phases (already documented elsewhere, not blockers):

- 🚧 Phase 3 — wire `usePanDrag(ref, enabled, onPan)` with `enabled={activeTool !== "place-node"}`; add click-to-place handler reading `data-page-key`; swap fit-page/fit-width to container-aware math.
- 🚧 Phase 3 — sweep the pre-existing `<ZoomControls onZoomPercentChange>` typecheck error in `walkthrough-viewer.tsx:1004` when next touching the file.
- 🚧 Phase 6 — brownfield 0-floor walkthrough cleanup migration (alongside CONC-04 coord backfill).
- 🚧 Phase 6 — real-device PDF render perf gate.

---

*Phase: 02-web-viewer-shell-format-support*
*Reconciled: 2026-04-27*
