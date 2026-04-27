---
id: 02-20
phase: 02
plan: 20
title: Fix post-zoom-settle jump + add zoom telemetry
type: fix
autonomous: true
depends_on: [02-19]
requirements: []
---

# Plan 02-20 — Fix settle commit scroll math + zoom telemetry

## Objective

After Plan 02-19 the interactive transform-only zoom is smooth, but the
user reports:

> "the zoom is very good but after i am done zooming is jumps to a
> different view. i zoom in and it's smooth but after the zoom it seems
> to jump down and to the right."

Settle / commit step (`walkthrough-viewer.tsx:350-388`) is mispositioning
`scrollLeft / scrollTop` after `flushSync`. This plan:

1. Replaces the settle scroll-restore math with the canonical formula.
2. Replaces the `applyZoom` button-path scroll-restore math with the
   correct generalization (same bug class).
3. Adds `[zoom:*]` console telemetry so future zoom regressions surface
   in the DevLogger console.json without another round-trip.

## Audit findings — the bug

The Plan 02-19 settle effect computes:

```ts
const ax = el.scrollLeft + anchorX;      // = sx0 + anchorX
const ay = el.scrollTop + anchorY;
const s0 = displayScale / committedScale; // = B/A
const docX = (ax - translate.x) / s0;     // = (sx0 + anchorX - tx) * A/B
const docY = (ay - translate.y) / s0;
const newCommitted = displayScale;
flushSync(...);
el.scrollLeft = docX * newCommitted - anchorX;  // BUG
el.scrollTop = docY * newCommitted - anchorY;
```

**Correct math derivation.** Let `A = committedScale`, `B = displayScale`,
`(tx, ty) = translate`, `(sx0, sy0) = scroll` pre-commit. The zoom layer
transform is `translate(tx, ty) scale(B/A)` with `transform-origin: 0 0`.
A doc point at natural-pixel coord `(qx, qy)` is at:

- pre-transform layer coord: `(qx*A, qy*A)` (because pageWrappers are
  sized at `naturalW * A`)
- post-transform scroll-content coord: `(tx + qx*A*(B/A), ty + qy*A*(B/A))
  = (tx + qx*B, ty + qy*B)`
- viewport coord: `vx = tx + qx*B - sx0`

After commit (`A := B`, `(tx, ty) := (0, 0)`, transform = identity):

- pre-transform layer coord: `(qx*B, qy*B)`
- viewport coord: `vx_new = qx*B - sx1`

For the visual frame to be unchanged: `sx1 = sx0 - tx`, `sy1 = sy0 - ty`.
**That is the entire commit math.**

**Why the current code drifts when A != 1.** Working through:

`docX = (sx0 + anchorX - tx) * A / B`, then current code outputs
`docX * B - anchorX = (sx0 + anchorX - tx) * A - anchorX`. With A=1 this
collapses to `sx0 - tx` (correct). With A != 1 (any subsequent zoom
session) it does not.

**Concrete trace.** Start `A=1, sx0=0, sy0=0`, viewport 800x600, cursor
at (400, 300). Spin to `B=2`. Wheel rAF sets `tx=-400, ty=-300`.

- Settle (current code): `ax=400, s0=2, docX=400, sx1 = 400*2 - 400 = 400`.
  Post-commit doc-point at viewport (400, 300). ✓ No jump on the FIRST
  zoom.

Continue: post-settle `A=2, sx0=400, sy0=300, translate=(0,0)`. Spin
again, cursor at (400, 300), B=3. Wheel rAF:
`ax = 400 - 0 + 400 = 800`, `s0 = 1, s1 = 1.5, docX = 800,
tx1 = 800 - 800*1.5 = -400`, similarly `ty1 = -300`.

- Settle (current code): `ax=800, s0=1.5, docX = (800+400)/1.5 = 800`,
  `sx1 = 800*3 - 400 = 2000`. Doc-point qx=400 should appear at viewport
  x=400; instead it is at `qx*newCommitted - sx1 = 400*3 - 2000 = -800`.
  Content shifts UP-AND-LEFT by 1200 px relative to where it was —
  which the user perceives as "the content jumped DOWN-AND-RIGHT" because
  the cursor target slid off in the opposite direction.

**The fix:** use `sx1 = sx0 - tx`, `sy1 = sy0 - ty` directly. Anchor
math is irrelevant for the settle commit — the transform translate
ALREADY encodes "cursor stays put", so reversing it (and switching to
identity transform without changing pageWrapper sizes' visual rendering)
is exactly cancelled by `-tx, -ty` on scroll. No anchor lookup, no `s0`,
no `docX` — just two subtractions.

**Same bug in `applyZoom` button path** (`walkthrough-viewer.tsx:189-233`).
Pre-commit state is settled (oldDisplay == oldCommitted == A_old), so:

- `s0 = 1, ax = sx0 + anchorX, docX = ax`,
- current `sx1 = (sx0+anchorX) * newScale - anchorX`.

Correct derivation for buttons: `qx = (sx0+anchorX)/A_old`, post-commit
`sx1 = qx * newScale - anchorX = (sx0+anchorX) * newScale / A_old - anchorX`.

Current code is correct only when `A_old = 1`. Fix: divide by
`oldCommitted`.

## Tasks

### Task 1 — Audit (DONE in plan body)

Audit complete. Bug confirmed in two places:

- `walkthrough-viewer.tsx:384-385` (settle scroll restore)
- `walkthrough-viewer.tsx:229-230` (applyZoom scroll restore)

Both use `docX * newCommitted` where they should account for the OLD
committed scale. Settle becomes a simple `sx0 - tx` / `sy0 - ty`. Buttons
need `(sx0 + anchorX) * newScale / oldCommitted - anchorX`.

### Task 2 — Add zoom telemetry

Add `[zoom:*]`-prefixed `console.log` lines in `walkthrough-viewer.tsx`,
gated behind `process.env.NODE_ENV !== "production"`:

1. **Wheel handler entry** (`onWheel`):
   `console.log("[zoom:wheel]", { deltaY, ctrlKey, displayScale, committedScale, tx, ty })`
2. **rAF apply** (`applyPending`, throttled 1-in-10):
   `console.log("[zoom:apply]", { newDisplayScale, newTx, newTy, anchorClientX, anchorClientY })`
3. **Settle start** (top of settle setTimeout body):
   `console.log("[zoom:settle:start]", { committedScale, displayScale, tx, ty, scrollLeft, scrollTop })`
4. **Settle end** (after scroll write):
   `console.log("[zoom:settle:end]", { committedScaleNew, scrollLeftNew, scrollTopNew, deltaScrollX, deltaScrollY })`
   where `deltaScrollX = scrollLeftNew - scrollLeftOld`,
   `deltaScrollY = scrollTopNew - scrollTopOld`.

The `[zoom:*]` prefix makes the entries grep-friendly in the saved
console.json (DevLogger captures all `console.*` calls).

Wheel-apply throttling: maintain a counter, log every 10th frame.
Settle:start / settle:end always log (infrequent).

### Task 3 — Fix the settle math + button math

**Settle effect** (replace lines 350-388 of `walkthrough-viewer.tsx`):

```ts
useEffect(() => {
  if (displayScale === committedScale) return;
  const t = setTimeout(() => {
    const el = canvasScrollRef.current;
    if (!el) return;

    // Capture pre-commit state.
    const sx0 = el.scrollLeft;
    const sy0 = el.scrollTop;
    const txCaptured = translate.x;
    const tyCaptured = translate.y;
    const newCommitted = displayScale;

    if (process.env.NODE_ENV !== "production") {
      console.log("[zoom:settle:start]", {
        committedScale,
        displayScale,
        tx: txCaptured,
        ty: tyCaptured,
        scrollLeft: sx0,
        scrollTop: sy0,
      });
    }

    flushSync(() => {
      committedScaleRef.current = newCommitted;
      translateRef.current = { x: 0, y: 0 };
      setCommittedScale(newCommitted);
      setTranslate({ x: 0, y: 0 });
    });

    // Canonical commit math: shifting transform back to identity while
    // pageWrappers grow from A to B exactly cancels the translate(tx,
    // ty) scale(B/A) transform iff scrollLeft += -tx and scrollTop +=
    // -ty. No anchor needed.
    el.scrollLeft = sx0 - txCaptured;
    el.scrollTop = sy0 - tyCaptured;

    if (process.env.NODE_ENV !== "production") {
      console.log("[zoom:settle:end]", {
        committedScaleNew: newCommitted,
        scrollLeftNew: el.scrollLeft,
        scrollTopNew: el.scrollTop,
        deltaScrollX: el.scrollLeft - sx0,
        deltaScrollY: el.scrollTop - sy0,
      });
    }
  }, SETTLE_DELAY_MS);
  return () => clearTimeout(t);
}, [displayScale, committedScale, translate.x, translate.y]);
```

After the fix `deltaScrollX === -tx` and `deltaScrollY === -ty` exactly.
That is the assertion every future telemetry log will surface.

**applyZoom button path** (replace lines 226-230):

```ts
// Post-commit doc-coord-to-scroll math.
// Pre-commit (settled state, transform identity): pageWrappers at scale
// oldCommitted, doc point at viewport center is at content-coord
// (sx0 + anchorX). qx = (sx0 + anchorX) / oldCommitted.
// Post-commit pageWrappers at scale newScale: qx is at content-coord
// qx * newScale. New scrollLeft so qx is at viewport anchorX:
//   sx1 = qx * newScale - anchorX = (sx0 + anchorX) * newScale / oldCommitted - anchorX
el.scrollLeft = (el.scrollLeft + anchorX) * newScale / oldCommitted - anchorX;
el.scrollTop = (el.scrollTop + anchorY) * newScale / oldCommitted - anchorY;
```

Wait — `el.scrollLeft` here was already mutated by flushSync's reflow.
Capture sx0/sy0 BEFORE flushSync as locals (same pattern as settle).
The replacement block:

```ts
const sx0 = el.scrollLeft;
const sy0 = el.scrollTop;
// ... existing oldDisplay / oldCommitted / etc ...
flushSync(() => { ... });
el.scrollLeft = (sx0 + anchorX) * newScale / oldCommitted - anchorX;
el.scrollTop  = (sy0 + anchorY) * newScale / oldCommitted - anchorY;
```

Buttons enter from a settled state where `oldTranslate = (0, 0)` and
`oldDisplay === oldCommitted`, so the docX/docY anchor math the prior
code did is unnecessary — the formula above is the closed form.

Commit: `fix(02-20): correct settle commit scroll math + zoom telemetry`

### Task 4 — Verify

1. typecheck (`tsc --noEmit`), lint (`next lint`), build (`next build`),
   tests (vitest in packages/shared) — all green.
2. Plan 05 REQUIRED_MARKERS — all 24 still present
   (`grep -roh 'data-testid="[^"]*"' apps/web/src | sort -u | wc -l`
   reports the present markers; deferred-items.md still tracks the 10
   Phase-3-owned ones).
3. Write `02-20-SUMMARY.md` documenting:
   - The bug (drift when committedScale != 1).
   - The corrected math.
   - The telemetry tags (`[zoom:wheel]`, `[zoom:apply]`,
     `[zoom:settle:start]`, `[zoom:settle:end]`).
   - One-line user instruction for the test.
4. Commit summary: `docs(02-20): plan summary`.

## Acceptance criteria

- **Given** the user has zoomed once (so committedScale != 1) and now
  wheel-zooms again, **when** the 200 ms settle fires, **then** the
  visual frame does not shift — the cursor anchor stays at the same
  viewport pixel across the commit.
- **Given** the user clicks +/- after a previous zoom, **when** the
  button fires `applyZoom`, **then** the viewport center stays anchored
  to the same doc point across the commit.
- **Given** dev mode, **when** the user wheel-zooms once, **then**
  `console.log` entries `[zoom:wheel]`, `[zoom:apply]` (sampled),
  `[zoom:settle:start]`, `[zoom:settle:end]` appear in DevTools and
  `deltaScrollX === -tx` / `deltaScrollY === -ty` exactly in the
  `[zoom:settle:end]` payload.

## Files affected

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — settle math
  fix, button math fix, telemetry.

## Out of scope

- Image / HEIC zoom (deferred, see deferred-items.md).
- Phase 3 testid markers (10 still missing, tracked).
- The `02-VERIFICATION.md` doc (do not touch this plan).
- Phase 1 working-tree leftovers at repo root (do not touch).
