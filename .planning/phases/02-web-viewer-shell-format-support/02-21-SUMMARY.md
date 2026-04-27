---
phase: 02
plan: 21
subsystem: viewer-zoom
tags: [zoom, transform, scroll-math, clamp, drawboard]
requires: [02-20]
provides: [zoom-tx-ty-clamp, session-scroll-anchor]
affects:
  - apps/web/src/components/viewer/walkthrough-viewer.tsx
key-files:
  modified:
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
  created:
    - .planning/phases/02-web-viewer-shell-format-support/02-PLAN-21-clamp-tx-to-reachable.md
    - .planning/phases/02-web-viewer-shell-format-support/02-21-SUMMARY.md
decisions:
  - Clamp tx/ty in rAF apply so post-commit scrollLeft/Top write is always inside [0, maxScrollLeftPost]
  - Use a session-stable sx0/sy0 (sessionScrollAnchorRef) — captured on first wheel of a session, released after settle commits
  - Drive both rAF clamp AND settle scroll write off the SAME sx0/sy0 so the canonical invariant `el.scrollLeft = sx0 - tx` lands without browser clamping
  - Accept cursor-anchor slip when clamp fires near a content edge — better than a settle jump
metrics:
  completed: 2026-04-27
  duration: ~25 min
---

# Phase 02 Plan 21: Clamp tx/ty to reachable post-commit scroll range Summary

User report after Plan 02-20:

> "there is still a jump on the settle of both zoom in and out."

Plan 02-20's canonical settle math (`el.scrollLeft = sx0 - tx`) is correct
in derivation, but ONE telemetry log captured during testing exposed a
hidden constraint:

```
[zoom:settle:start] { tx: -895, ty: -176, scrollLeft: 0,   scrollTop: 0   }
[zoom:settle:end]   { scrollLeftNew: 395, scrollTopNew: 176,
                       deltaScrollX: 395, deltaScrollY: 176 }
```

`-tx = +895` was the canonical target for `el.scrollLeft`, but the
browser only allowed `+395`. The post-commit content was not wide
enough — `scrollLeft` is browser-clamped to `contentWidth -
viewportWidth`. The `895 - 395 = 500 px` mismatch IS the visible jump:
the cursor anchor walked off by 500 px because the browser silently
rejected the canonical write. Same class of failure on the y axis,
just smaller magnitude in this particular log.

This is not a math regression — Plan 02-20's math is exactly correct
WHEN the canonical target is reachable. The fix is to make sure the
canonical target is ALWAYS reachable, by clamping `tx/ty` during the
rAF wheel-apply step BEFORE the user releases the wheel.

## The clamp formula

Two lines of math drive the fix:

```
maxScrollLeftPost = max(0, zoomLayerEl.scrollWidth * (newDisplay/oldCommitted) - clientWidth)
clampedTx          = clamp(newTx, sx0 - maxScrollLeftPost, sx0)
```

Same pattern for y. Derivation: Plan 02-20 settle writes
`el.scrollLeft = sx0 - tx`. For the browser to honor that without
clamping: `0 ≤ sx0 - tx ≤ maxScrollLeftPost`. Solving for `tx` gives
the bracket above.

`zoomLayerEl.scrollWidth` is `naturalW * oldCommitted` (transform
scales visual rendering only — `scrollWidth` is layout-driven).
Multiplying by `newDisplay / oldCommitted` gives the post-commit
content width when the settle reflows pageWrappers from `oldCommitted`
to `newDisplay`.

## Session-stable sx0 / sy0

The clamp basis `sx0 / sy0` and the settle scroll-write basis MUST be
the same value, otherwise the browser could still clamp. We track them
in a ref:

```ts
const sessionScrollAnchorRef = useRef<{ sx0: number; sy0: number } | null>(null);
```

Lifecycle:
- Seeded on the first wheel of a session (`onWheel` in
  `walkthrough-viewer.tsx:416-421`, when ref is `null`).
- Read in the rAF clamp (`walkthrough-viewer.tsx:353-356`).
- Read in the settle effect (`walkthrough-viewer.tsx:485-488`).
- Reset to `null` after the post-commit scroll write
  (`walkthrough-viewer.tsx:521`) so the next wheel session captures
  fresh values.

Pan-during-pause is naturally handled: usePanDrag mutates
`el.scrollLeft / scrollTop` without touching the ref, so the ref still
holds the START-of-session origin even if the user pans during the
200 ms settle window. The clamp and the settle write therefore use
the same basis regardless of intermediate pan.

## File:line citations

### `apps/web/src/components/viewer/walkthrough-viewer.tsx`

- `:111-119` — `sessionScrollAnchorRef` declaration with lifecycle
  comment.
- `:334-377` — rAF clamp inside `applyPending`. Reads
  `zoomLayerRef.current.scrollWidth / scrollHeight`, computes
  `maxScrollLeftPost / maxScrollTopPost`, clamps `tx1 / ty1` into
  `clampedTx / clampedTy`, writes through to `translateRef` and
  `setTranslate`.
- `:381-400` — extended `[zoom:apply]` telemetry payload
  (`clampedTx, clampedTy, sx0, sy0, maxScrollLeftPost,
  maxScrollTopPost`) so the next test reveals whether the clamp fires
  and by how much.
- `:410-421` — `onWheel` handler seeds `sessionScrollAnchorRef` on
  first wheel of a session.
- `:478-488` — settle effect sources `sx0 / sy0` from the ref instead
  of reading live `el.scrollLeft / scrollTop` (live read kept as
  defensive fallback).
- `:519-521` — settle effect releases the ref after the scroll write.

## Telemetry expectations

In `[zoom:apply]` payloads after Plan 02-21:

- When zooming inside a content interior, `clampedTx === newTx` (clamp
  inactive) — behavior identical to Plan 02-20.
- When zooming near a content edge (especially zooming out, which
  shrinks `maxScrollLeftPost`), `clampedTx !== newTx` — the clamp
  delta `newTx - clampedTx` is exactly the magnitude that would have
  jumped on settle without this fix.

In `[zoom:settle:end]` payloads after Plan 02-21:

- `deltaScrollX === -txCaptured` and `deltaScrollY === -tyCaptured`
  EXACTLY for every zoom session, regardless of position relative to
  content edges. (Previously this only held when the canonical target
  was reachable.)

## Trade-off

When the clamp fires, the cursor visually slips off the doc point by
the clamp magnitude. The user explicitly preferred this over the
settle jump, and the slip is bounded — it only happens when the user
is already near a content edge AND zooming in a direction that would
overshoot the reachable scroll range, which is a degraded-but-honest
behavior compared to a discontinuous post-settle teleport.

## Verification

| Check | Result |
|-------|--------|
| typecheck | PASS — `tsc --noEmit` exit 0 |
| lint | PASS — 2 tolerated `<img>` warnings (image-renderer / heic-renderer, pre-existing); 0 errors |
| build | PASS — `next build` 2.1s, all 5 routes (`/`, `/_not-found`, `/api/dev/save-logs`, `/auth`, `/walkthroughs/[id]`) compile |
| shared tests | PASS — 7/7 files, 46/46 tests |
| Plan 05 REQUIRED_MARKERS | PASS — same 24 testid-bearing files / 35 unique markers as Plan 02-20; `deferred-items.md` continues to track the 10 Phase-3-owned markers |

## Acceptance criteria

- **Given** the user wheel-zooms outward at a content edge, **when**
  the canonical scroll target `sx0 - newTx` would exceed
  `maxScrollLeftPost`, **then** the rAF clamp limits `newTx` so the
  post-commit settle write lands without browser clamping —
  `[zoom:settle:end]` shows `deltaScrollX === -txCaptured` exactly,
  no visible jump.
- **Given** the user wheel-zooms inward in mid-content, **when** the
  canonical target is reachable, **then** the clamp is inactive and
  behavior is identical to Plan 02-20 — cursor anchor stays put.
- **Given** dev mode, **when** the user wheel-zooms once, **then**
  `[zoom:apply]` telemetry exposes `clampedTx / clampedTy / sx0 / sy0
  / maxScrollLeftPost / maxScrollTopPost`, allowing future regressions
  to be diagnosed by inspecting whether the clamp fired at all.

## Self-Check: PASSED

Files exist:
- `.planning/phases/02-web-viewer-shell-format-support/02-PLAN-21-clamp-tx-to-reachable.md` ✓
- `.planning/phases/02-web-viewer-shell-format-support/02-21-SUMMARY.md` ✓
- `apps/web/src/components/viewer/walkthrough-viewer.tsx` ✓

Commits exist (`git log --oneline`):
- `8af2366 docs(02-21): clamp tx/ty plan` ✓
- `74809ad fix(02-21): clamp tx/ty to reachable post-commit scroll range` ✓

## One-line user instruction

Hold ctrl and spin the wheel hard near the edge of the floor plan in
both directions; the settle should land cleanly with no visible jump.
If a jump returns, hit Ctrl+Shift+L and inspect the `[zoom:apply]` log
for `clampedTx !== newTx` (the clamp magnitude is the eventual jump
that did NOT happen) and the `[zoom:settle:end]` log to confirm
`deltaScrollX === -txCaptured` exactly.
