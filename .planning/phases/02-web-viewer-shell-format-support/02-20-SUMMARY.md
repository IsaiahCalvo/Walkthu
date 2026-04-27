---
phase: 02
plan: 20
subsystem: viewer-zoom
tags: [zoom, transform, scroll-math, telemetry, drawboard]
requires: [02-19]
provides: [zoom-settle-commit-fix, zoom-telemetry]
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-20-fix-settle-jump-and-telemetry.md
    - .planning/phases/02-web-viewer-shell-format-support/02-20-SUMMARY.md
decisions:
  - Replace settle scroll-restore formula with canonical sx1 = sx0 - tx
  - Replace applyZoom button scroll-restore with (sx0+anchorX)*newScale/oldCommitted - anchorX
  - Add [zoom:*]-prefixed console telemetry gated on NODE_ENV !== production
  - Sample [zoom:apply] 1-in-10 to avoid flooding DevLogger's 500-entry buffer
metrics:
  completed: 2026-04-27
  duration: ~20 min
---

# Phase 02 Plan 20: Fix settle jump + zoom telemetry Summary

User report after Plan 02-19:

> "the zoom is very good but after i am done zooming is jumps to a
> different view. i zoom in and it's smooth but after the zoom it seems
> to jump down and to the right."

The interactive transform-only zoom from Plan 02-19 IS smooth. The
settle / commit step (200 ms after the user stops spinning) was
mispositioning `scrollLeft / scrollTop`, and the `applyZoom` button
path had the same bug class.

## The bug

Plan 02-19's settle effect (`walkthrough-viewer.tsx:350-388` pre-fix)
computed:

```ts
const ax = el.scrollLeft + anchorX;
const s0 = displayScale / committedScale;
const docX = (ax - translate.x) / s0;
flushSync(...);                     // commits A := B, transform := id
el.scrollLeft = docX * newCommitted - anchorX;
```

Substituting `s0 = B/A` and unrolling: `docX * newCommitted - anchorX
= (sx0 + anchorX - tx) * A - anchorX`. With `A = 1` (fresh page) this
collapses to `sx0 - tx` — the canonical answer — and the first zoom
lands cleanly. With `A != 1` (every subsequent zoom session, since
settle bumps `committedScale` to `displayScale`) the formula drifts.

**Concrete trace** demonstrating the drift on the SECOND zoom session:

| State | Pre-1st-zoom | Post-1st-settle | Pre-2nd-settle | Current code | Canonical |
|-------|--------------|-----------------|----------------|--------------|-----------|
| A     | 1            | 2               | 2              |              | 2         |
| B     | 2            | 2               | 3              | 3            | 3         |
| sx0   | 0            | 400             | 400            |              | 400       |
| tx    | -400         | 0               | -400           |              | -400      |
| sx1   | 400 ✓        |                 |                | **2000 ✗**   | **800 ✓** |

Cursor target was at viewport x = 400 pre-settle. Post-settle (current
code) it is at viewport `qx*B - sx1 = 400*3 - 2000 = -800`. The doc
content shifted up-and-LEFT by 1200 px relative to the cursor — which
the user perceives as "the content jumped DOWN-AND-RIGHT" in their
field of view. Matches the report exactly.

`applyZoom` (button path, lines 189-233) had the same bug: it used
`docX * newScale - anchorX` where the correct formula divides by
`oldCommitted` to convert pre-transform coords from old-A space to
natural-doc space before scaling to new-B. Worked at A=1, drifted
otherwise.

## The corrected math

**Canonical derivation.** Zoom layer transform is `translate(tx, ty)
scale(B/A)` with `transform-origin: 0 0`. PageWrappers sized at
`naturalW * A`, so doc point at natural-pixel coord `qx` lives at
pre-transform layer x = `qx * A`. Post-transform scroll-content x =
`tx + qx*A*(B/A) = tx + qx*B`. Viewport x = `tx + qx*B - sx0`.

After commit (A := B, transform = identity, scroll := sx1):
viewport x = `qx*B - sx1`. For the visual frame to be unchanged:
`sx1 = sx0 - tx`. Two subtractions, no anchor lookup, no `s0`, no
`docX`.

```ts
// Settle commit (walkthrough-viewer.tsx:344-403 post-fix):
const sx0 = el.scrollLeft;
const sy0 = el.scrollTop;
const txCaptured = translate.x;
const tyCaptured = translate.y;
flushSync(() => { setCommittedScale(displayScale); setTranslate({x:0,y:0}); });
el.scrollLeft = sx0 - txCaptured;
el.scrollTop  = sy0 - tyCaptured;
```

**Buttons** (`applyZoom`, lines 189-247 post-fix). Pre-commit is a
settled state: `oldDisplay === oldCommitted = A_old`, `oldTranslate =
(0, 0)`. Doc point at viewport center: `qx = (sx0 + anchorX) / A_old`.
Post-commit: `sx1 = qx * newScale - anchorX = (sx0 + anchorX) *
newScale / oldCommitted - anchorX`. Capture `sx0 / sy0` BEFORE flushSync
(the reflow may shift scroll geometry).

## Telemetry

Four `[zoom:*]`-prefixed `console.log` lines, gated behind
`process.env.NODE_ENV !== "production"`. The prefix makes them
grep-friendly in DevLogger's saved console.json (Plan 02-08's Ctrl+Shift+L
log capture).

| Tag | Where | Cadence | Payload |
|-----|-------|---------|---------|
| `[zoom:wheel]` | `onWheel` entry | per wheel event | `{ deltaY, ctrlKey, displayScale, committedScale, tx, ty }` |
| `[zoom:apply]` | `applyPending` rAF | 1-in-10 sampled | `{ newDisplayScale, newTx, newTy, anchorClientX, anchorClientY }` |
| `[zoom:settle:start]` | settle setTimeout body | 1 per session | `{ committedScale, displayScale, tx, ty, scrollLeft, scrollTop }` |
| `[zoom:settle:end]` | after scroll write | 1 per session | `{ committedScaleNew, scrollLeftNew, scrollTopNew, deltaScrollX, deltaScrollY }` |

**Math invariant:** in `[zoom:settle:end]`, `deltaScrollX === -tx` and
`deltaScrollY === -ty` exactly. If the user (or future Claude) sees a
log where this is violated, the math has regressed.

`[zoom:apply]` is 1-in-10-sampled because a fast wheel spin triggers ~60
applies/sec — DevLogger's `CONSOLE_BUF_MAX = 500` would fill in 8 seconds
of unsampled logging.

## Files modified

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `:189-247` `applyZoom` — capture `sx0/sy0` before `flushSync`; new
  scroll formula `(sx0 + anchorX) * newScale / oldCommitted - anchorX`.
- `:268-358` wheel `useEffect` — `[zoom:wheel]` log on entry,
  `[zoom:apply]` log inside `setDisplayScale` updater (1-in-10 sampled).
  Dep array now `[displayScale]` so the closure has fresh `displayScale`
  for the wheel-entry log; this does NOT cause re-subscribe thrash
  during interaction because wheel events don't change `displayScale`
  synchronously (the rAF batches them).
- `:360-432` settle `useEffect` — capture `sx0/sy0/txCaptured/tyCaptured`
  before `flushSync`; `[zoom:settle:start]` log; canonical scroll
  restore (`sx0 - txCaptured`, `sy0 - tyCaptured`); `[zoom:settle:end]`
  log with `deltaScrollX/Y` for invariant verification.

## Verification

| Check | Result |
|-------|--------|
| typecheck | PASS — `tsc --noEmit` exit 0 |
| lint | PASS — 2 tolerated `<img>` warnings (image-renderer / heic-renderer, pre-existing); 0 errors |
| build | PASS — `next build` 2.3s, all 5 routes (`/`, `/_not-found`, `/api/dev/save-logs`, `/auth`, `/walkthroughs/[id]`) compile |
| shared tests | PASS — 7/7 files, 46/46 tests |
| Plan 05 REQUIRED_MARKERS | PASS — same 24 testid-bearing files / 38 occurrences as Plan 02-19; deferred-items.md still tracks the 10 Phase-3-owned markers |

## Acceptance criteria

- **Given** a previously-zoomed view (committedScale != 1), **when** the
  user wheel-zooms again and the 200 ms settle fires, **then** the
  visual frame does not shift — confirmed by canonical math derivation.
- **Given** the user clicks +/- after a previous button zoom, **when**
  `applyZoom` fires, **then** the viewport center stays anchored.
- **Given** dev mode, **when** the user wheel-zooms once, **then**
  `[zoom:wheel]`, `[zoom:apply]` (sampled), `[zoom:settle:start]`,
  `[zoom:settle:end]` appear in DevTools and `deltaScrollX === -tx` /
  `deltaScrollY === -ty` exactly in the settle:end payload.

## Self-Check: PASSED

Files exist:
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-20-fix-settle-jump-and-telemetry.md` ✓
- `.planning/phases/02-web-viewer-shell-format-support/02-20-SUMMARY.md` ✓
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` ✓

Commits exist (`git log --oneline`):
- `755655f docs(02-20): fix settle jump + telemetry plan` ✓
- `b9fac37 fix(02-20): correct settle commit scroll math + zoom telemetry` ✓

## One-line user instruction

Hold ctrl and spin the mouse wheel hard over the floor plan, then spin
again — the second-and-subsequent settle should land cleanly without
shifting the content; if it ever drifts, hit Ctrl+Shift+L and the
saved console.json will contain `[zoom:settle:end]` with `deltaScrollX
!== -tx` to pinpoint the regression.
