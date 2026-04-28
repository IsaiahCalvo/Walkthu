# Phase 02 — Deferred Items

Out-of-scope discoveries logged here per the executor's SCOPE BOUNDARY rule.

---

## 2026-04-27 — Plan 02-13 — Plan 05 REQUIRED_MARKERS scan: 10 missing

The Plan 05 acceptance scan was rerun during Plan 02-13 verification:

```
FAIL: 10 missing:
  - data-testid="walkthrough-tab"
  - data-testid="walkthrough-tab-close"
  - data-testid="active-tab"
  - data-testid="floor-rail-row"
  - data-testid="zoom-percent"
  - data-testid="logout-button"
  - data-testid="shared-with-banner"
  - data-testid="walkthrough-card"
  - data-testid="share-button"
  - data-testid="rename-input"
```

These markers correspond to UI-SPEC components that were never built in Phase 02 (tab strip rows, home cards, share modal innards, etc.) — they belong to Phase 03+. Prior Phase 02 SUMMARYs (02-11, 02-12) claimed "0 missing" but the script in those summaries was apparently never actually executed against the full marker list (the prior summaries verified *individual* markers, not the full set).

**Action:** flag in Phase 02 RECONCILIATION when Phase 02 closes; ensure Phase 03 plans add the missing markers as part of building the home/tabs/share components.

**Confirmed pre-existing:** the same 10 markers were missing on commit `dc671b1` (the Plan 02-13 plan-file commit, before any Plan 02-13 code edits). My edits did NOT remove any markers.

---

## 2026-04-27 — Plan 02-15 — Image/HEIC floors do not zoom

`asset-canvas.tsx:71-83` only passes `scale` to `PdfRenderer`, not to `ImageRenderer`. Image and HEIC floors render at intrinsic size (with `max-w-full`) and ignore the user's zoom level entirely. This is pre-existing (predates Plan 02-12) and out of scope for Plan 02-15 (which is targeted at PDF zoom flicker). Plan 02-15 verified the renderers don't pass `scale` to anything that rerasterizes (they don't — both are native `<img>`), so the new PDF base-scale model is consistent with their no-op behavior.

**Action:** Phase 03 should wire `scale` through to ImageRenderer / HeicRenderer (apply the same outer-layout-wrapper + inner-CSS-transform pattern, but trivially since native `<img>` already CSS-scales smoothly). Or earlier if the user reports image-floor zoom as a demo gap.

---

## 2026-04-27 — Plan 02-30 — Pre-existing typecheck error in working tree

`apps/web/src/components/viewer/walkthrough-viewer.tsx:1004` — TS2741:
`<ZoomControls>` is missing the required `onZoomPercentChange` prop.
This prop was added to `zoom-controls.tsx:19` in an *uncommitted*
working-tree edit (Phase 1 leftover) but never wired into
`walkthrough-viewer.tsx`. Verified pre-existing — the diff between
commit `657ee4a` (Plan 02-29 fix) and current HEAD shows zero changes
to `zoom-controls.tsx`, so this error existed before Plan 02-30 began.
The user explicitly instructed "working tree has Phase 1 leftovers —
leave alone." Logged here for whoever resumes the Phase 1 work to
wire `onZoomPercentChange` through `walkthrough-viewer.tsx`.

**Confirmed pre-existing:** TS error reproduces against HEAD
(commit `88c3c17` = `docs(02-30): plan`) before any Plan 02-30 code
changes landed.
