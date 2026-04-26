# CONC-01 — Legacy `/walkthroughs/[id]` PDF Preview Visual Confirm

**Verdict:** FAIL (broken-upload — preview path never reached)
**Date:** 2026-04-25
**Browser:** Chrome (Windows 11)
**URL screenshotted:** `http://localhost:3001/walkthroughs/<id>` (logged in as `isaiahcalvo123@gmail.com`)
**Walkthrough name:** "Collier NYC - 120 East 23rd Street"
**Screenshot:** [`conc-01-legacy-preview.png`](./conc-01-legacy-preview.png)

## What we expected to see

The plan (Plan 01-04, requirement CONC-01) wanted **either**:
- A working PDF preview rendered in the page, OR
- Evidence of a failure mode if it doesn't work.

The legacy code path at `apps/web/src/app/walkthroughs/[id]/page.tsx:264-281` does have a `<iframe src={signedUrl}#toolbar=1&navpanes=0&view=FitH>` block that would render the PDF — IF a `Floor` row exists for the walkthrough AND a signed Supabase Storage URL was generated.

## What actually happened

The screenshot shows the walkthrough detail page with **"No floors yet. Upload a PDF or image source to prepare this walkthrough for mobile caching"** in the main panel. All four count cards (floors / nodes / media / notes / audio) read `0`.

The user reports having previously uploaded a PDF to this walkthrough (and a second PDF to another walkthrough). Both uploads appear to have been **silently dropped** — the file may have been transmitted but no `Floor` row was created in the database, so the AssetPreview component never enters its PDF-rendering branch.

## Failure mode for Phase 2 to fix

The legacy upload pipeline is broken at the "create Floor + upload to Storage + persist row" step. This page renders correctly **as designed**, but the upload-side code never reaches the preview path.

**Why this matters for Phase 2 (web viewer rebuild):**
- The new viewer must rebuild the upload flow alongside the preview UI — fixing display alone won't help if uploads keep failing silently.
- The "no floors yet" message correctly communicates the empty state; preserve that copy in the rebuild.
- The PDF iframe rendering pattern (`#toolbar=1&navpanes=0&view=FitH` URL fragment) is worth keeping as a fallback even after `react-pdf` becomes the primary renderer — browser-native viewers handle some edge cases (encrypted PDFs, large files) better than `react-pdf`.

**Why this is OK for Phase 1:**
- Plan 01-04's "demo without embarrassment" bar is met: we have a screenshot of the legacy state, and we documented the failure mode for Phase 2.
- No code under `apps/web/` was modified — CONC-01 is visual-confirm-only per the plan's DO NOT CHANGE list.
- The fact that the legacy upload silently fails was previously unknown to the team (user discovered it during this confirm); the discovery itself is the artifact.

## Files

- `conc-01-legacy-preview.png` — the actual screenshot (full-page Chrome capture).

---

*Phase: 01-foundations-spikes*
*Plan: 01-04-conc-01-legacy-screenshot*
*Recorded: 2026-04-25*
