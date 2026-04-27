---
id: 02-21
phase: 02
plan: 21
title: Clamp tx/ty to the reachable post-commit scroll range
type: fix
autonomous: true
depends_on: [02-20]
requirements: []
---

# Plan 02-21 — Clamp tx/ty to reachable post-commit scroll range

## Objective

Plan 02-20 fixed the settle scroll-restore math so the canonical
invariant `deltaScrollX === -tx, deltaScrollY === -ty` holds in
telemetry. The user reports the residual settle jump is STILL visible:

> "there is still a jump on the settle of both zoom in and out."

The `[zoom:settle:end]` telemetry from Plan 02-20 confirms the bug
class. ONE captured log entry shows:

- pre-settle: `tx = -895, ty = -176, scrollLeft = 0, scrollTop = 0`
- post-settle: `scrollLeftNew = 395, scrollTopNew = 176,
  deltaScrollX = 395, deltaScrollY = 176`

Math says `el.scrollLeft = sx0 - tx = 0 - (-895) = 895` should hold
post-write. The browser only allowed `el.scrollLeft = 395` because
**the post-commit content was not wide enough** — `scrollLeft` is
clamped by the browser to `contentWidth - viewportWidth`. The
`895 - 395 = 500 px` mismatch is the visible jump: the cursor anchor
walked off by 500 px because the browser silently rejected the
canonical scroll target.

This is not a math regression — the canonical commit math is correct
WHEN the target scroll is reachable. When the new scale shrinks the
content past what the viewport needs (e.g. zooming OUT near a content
edge), `sx0 - tx` falls outside `[0, maxScrollLeftPost]` and the
browser clamps. The fix: clamp `tx / ty` DURING the rAF wheel-apply
step so the post-commit scroll target is always reachable.

## The clamp formula

Let:

- `A = committedScale` (current, pre-settle)
- `B = newDisplayScale` (about to be set)
- `(sx0, sy0)` = scroll-container scrollLeft/Top at the START of the
  current zoom session (pre-first-wheel of this session)
- `(newTx, newTy)` = the cursor-anchor translate the rAF computed
- `viewportW = el.clientWidth`, `viewportH = el.clientHeight`
- `naturalW = zoomLayerEl.scrollWidth / A` — natural pre-transform
  layer width. (Current `scrollWidth` is `naturalW * A` because
  pageWrappers are sized at `naturalW * A`; transform scales *visual*
  rendering only, not `scrollWidth`.)
- `postContentW = naturalW * B = zoomLayerEl.scrollWidth * (B / A)`
- `maxScrollLeftPost = max(0, postContentW - viewportW)`

The settle commit will write `el.scrollLeft = sx0 - newTx` (Plan 02-20
math). For that write to be honored without browser clamping:

```
0 ≤ sx0 - newTx ≤ maxScrollLeftPost
```

Solving for `newTx`:

```
sx0 - maxScrollLeftPost ≤ newTx ≤ sx0
clampedTx = clamp(newTx, sx0 - maxScrollLeftPost, sx0)
```

Same for `clampedTy`. Apply during the rAF wheel-apply, before
`setTranslate({ x: clampedTx, y: clampedTy })`.

When the clamp fires, the cursor anchor visually slips off the doc
point by the clamp magnitude — but the alternative is a settle jump,
which the user explicitly rejected. Acceptable trade-off because:

1. The clamp only fires near a content edge AND when the new scale
   shrinks `maxScrollLeftPost` past the canonical `sx0 - newTx`.
2. The user is already at a content edge in this case, so the cursor
   was about to drift off the doc anyway as the user scrolled.
3. The slip is bounded by the clamp magnitude (∼500 px in the captured
   log), invisible mid-spin because the spin animation continues
   smoothly to the new translate.

## sx0 capture — session-stable anchor

`sx0 / sy0` must be the scrollLeft/Top AT THE START of the current
zoom session — the most recent commit. We do NOT read them every wheel
tick (the displayed scrollLeft/Top during interaction is whatever
the browser settled to AFTER the last commit; reading every tick
would let pan-during-pause perturb the clamp basis).

Track in a ref:

```ts
const sessionScrollAnchorRef = useRef<{ sx0: number; sy0: number } | null>(
  null,
);
```

Seed in the wheel handler on first wheel of a session (when ref is
null):

```ts
if (sessionScrollAnchorRef.current === null) {
  sessionScrollAnchorRef.current = {
    sx0: el.scrollLeft,
    sy0: el.scrollTop,
  };
}
```

Reset to null in the settle effect AFTER the scroll write so the next
wheel session captures a fresh anchor:

```ts
sessionScrollAnchorRef.current = null;
```

Edge case — pan-during-pause: usePanDrag writes `el.scrollLeft /
scrollTop` directly without touching this ref. The ref still reflects
the START-of-session origin. That is correct behavior because the
clamp formula encodes "where will the post-commit scroll need to
land", and the post-commit scroll uses `sx0 - tx` per Plan 02-20 — so
the same `sx0` must drive both the rAF clamp and the settle write.

For the settle write (`el.scrollLeft = sx0 - txCaptured`) to remain
consistent we use the SAME session-anchored `sx0` from the ref.
Otherwise the ref-derived clamp basis would not match the live-read
basis the settle uses, and the browser could STILL clamp.

## Tasks

### Task 1 — Plan doc (this file)

Commit: `docs(02-21): clamp tx/ty plan`

### Task 2 — Implement clamp + session anchor

File: `apps/web/src/components/viewer/walkthrough-viewer.tsx`

1. Add `sessionScrollAnchorRef`:
   ```ts
   const sessionScrollAnchorRef = useRef<{ sx0: number; sy0: number } | null>(
     null,
   );
   ```
2. In the wheel `onWheel` handler, BEFORE pushing `pendingDeltaY`, seed
   the session anchor if null:
   ```ts
   if (sessionScrollAnchorRef.current === null) {
     sessionScrollAnchorRef.current = {
       sx0: el.scrollLeft,
       sy0: el.scrollTop,
     };
   }
   ```
3. In `applyPending` rAF, after computing `newDisplay, tx1, ty1`:
   - Read `{ sx0, sy0 }` from `sessionScrollAnchorRef.current` (it MUST
     be non-null because the wheel handler seeds it before scheduling
     the rAF).
   - Read `zoomLayerRef.current.scrollWidth / scrollHeight`.
   - Compute `postContentW = zoomLayerEl.scrollWidth * (newDisplay /
     oldCommitted)`. Same for height.
   - `maxScrollLeftPost = Math.max(0, postContentW -
     scrollEl.clientWidth)`. Same for top.
   - `clampedTx = clamp(tx1, sx0 - maxScrollLeftPost, sx0)`. Same for
     ty.
   - Use `clampedTx / clampedTy` in `translateRef.current` and
     `setTranslate(...)`.
4. Update the `[zoom:apply]` log payload to include
   `clampedTx, clampedTy, sx0, sy0, maxScrollLeftPost,
   maxScrollTopPost` so the next test will show clamp deltas.
5. In the settle effect:
   - Replace `const sx0 = el.scrollLeft; const sy0 = el.scrollTop;`
     with `const { sx0, sy0 } = sessionScrollAnchorRef.current ?? {
     sx0: el.scrollLeft, sy0: el.scrollTop };` — fall back to live read
     if the ref is somehow null (defensive; should never happen under
     normal flow because settle only fires when a wheel landed).
   - After `el.scrollLeft / scrollTop` writes, reset
     `sessionScrollAnchorRef.current = null` so the next wheel session
     captures a fresh anchor.
   - Keep the `[zoom:settle:start] / [zoom:settle:end]` logs intact.

Commit: `fix(02-21): clamp tx/ty to reachable post-commit scroll range`

### Task 3 — Verify + summary

1. Run typecheck (`tsc --noEmit`), lint (`next lint`), build (`next
   build`), shared tests (vitest in packages/shared) — all green.
2. Plan 05 REQUIRED_MARKERS — same 24 testid-bearing files / 38
   occurrences as Plan 02-20. `deferred-items.md` continues to track
   the 10 Phase-3-owned markers.
3. Write `02-21-SUMMARY.md` containing:
   - The diagnosis from Plan 02-20's telemetry (`-tx = +895` vs actual
     `deltaScrollX = +395`, the 500 px clamp).
   - The clamp formula (one block).
   - File:line citations for the clamp + session anchor + settle
     update.
   - One-line user instruction for the next test.
4. Commit summary as `docs(02-21): plan summary`.

## Acceptance criteria

- **Given** the user wheel-zooms outward at a content edge, **when**
  the canonical scroll target `sx0 - newTx` would exceed
  `maxScrollLeftPost`, **then** the rAF wheel-apply clamps `newTx` so
  the post-commit scroll write lands without browser clamping —
  `[zoom:settle:end]` shows `deltaScrollX === -txCaptured` exactly,
  with no visible jump.
- **Given** the user wheel-zooms inward in mid-content, **when** the
  clamp does NOT fire (canonical target reachable), **then** behavior
  is identical to Plan 02-20 — cursor anchor stays put.
- **Given** dev mode, **when** the user wheel-zooms once, **then**
  `[zoom:apply]` logs include `clampedTx, clampedTy, sx0, sy0,
  maxScrollLeftPost, maxScrollTopPost`, and the values reveal whether
  the clamp fired (`clampedTx !== newTx`).

## Files affected

- `apps/web/src/components/viewer/walkthrough-viewer.tsx` — add
  session anchor ref, clamp tx/ty in rAF apply, source sx0/sy0 from
  the ref in settle, reset ref post-settle, extend telemetry payload.

## Out of scope

- Image / HEIC zoom (deferred, see deferred-items.md).
- Phase 3 testid markers (10 still missing, tracked).
- The `02-VERIFICATION.md` doc (do not touch this plan).
- Phase 1 working-tree leftovers at repo root (do not touch).
- The `applyZoom` button-path scroll math — buttons compute scroll
  themselves and clamp implicitly via the browser; user complaint is
  about wheel/settle, button drift is acceptable for now.
