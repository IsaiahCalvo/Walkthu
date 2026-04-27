---
id: 02-11
phase: 02
plan: 11
title: Pin viewer chrome + log folder retention
type: fix
autonomous: true
depends_on: [02-10]
requirements: []
---

# Plan 02-11 — Pin viewer chrome + log folder retention

## Objective

Two unrelated, scoped fixes uncovered after Plan 02-10:

1. **Toolbar + ZoomControls scroll with the canvas content.** They're rendered as siblings of the floor list inside the same `overflow-auto` container. They use `absolute` positioning, but absolute positions are relative to the nearest positioned ancestor — which IS the scrolling container. So they translate WITH the scroll. Fix by splitting the canvas region into a non-scrolling outer wrapper (overlay layer) and an inner scrolling wrapper (content layer) — toolbar + zoom controls live in the outer wrapper; floors + place-node banner live in the inner wrapper.

2. **`Logs/` accumulates a new subfolder on every Ctrl+Shift+L press, with no upper bound.** Add a retention policy in the save-logs route: keep the 20 newest per-press subfolders, recursively delete the rest. Wrap pruning in try/catch so the route still returns `{ ok: true }` even if cleanup fails.

## Context

@.planning/phases/02-web-viewer-shell-format-support/02-10-SUMMARY.md
@apps/web/src/components/viewer/walkthrough-viewer.tsx
@apps/web/src/components/viewer/viewer-toolbar.tsx
@apps/web/src/components/viewer/zoom-controls.tsx
@apps/web/src/components/viewer/use-pan-drag.ts
@apps/web/src/app/api/dev/save-logs/route.ts

User report: "The toolbar with the tools that allows you to put nodes and draw with a pen and record and take a photo is still scrolling. That needs to be locked in place, as well as the zoom controls, which are not locked in place."

## Tasks

### Task 1 — FIX 1: Pin toolbar + zoom controls to canvas viewport

**Type:** auto

**Action:** In `apps/web/src/components/viewer/walkthrough-viewer.tsx`, refactor the canvas region from a single `overflow-auto` container into a two-layer structure:

- **Outer wrapper** (new): `relative flex-1 min-w-0 min-h-0 overflow-hidden` — positioned ancestor for the chrome overlays, NOT a scroll container.
- **Inner wrapper** (new): `absolute inset-0 overflow-auto cursor-grab` — fills the outer, this is what scrolls. Replaces the old single container's scroll behavior. Pan-drag + ctrl+wheel listeners attach here.

Move `<ViewerToolbar />` and `<ZoomControls />` OUT of the inner wrapper into the outer wrapper as siblings of the inner. Their existing `absolute` classes (`absolute left-4 top-4` and `absolute right-4 bottom-4`) now resolve against the outer wrapper, which doesn't scroll — so they pin to the viewport corners.

Keep place-node banner inside the inner wrapper with its current `sticky top-0` class (it's content-level, not chrome). Keep `<AssetCanvas>` floor list inside the inner wrapper.

Hide `<ZoomControls />` when `floors.length === 0` (nothing to zoom). Toolbar can stay visible in empty-state (it's harmless).

Re-wire `usePanDrag(canvasScrollRef, true)` to point at the new inner scroll ref. Re-attach the ctrl+wheel zoom listener to the same inner ref.

Bump `z-10` to `z-20` on toolbar + zoom-controls so they sit above the place-node banner (`z-20`) without clashing — actually banner is sticky inside scroll so it can't visually overlap the chrome anyway, but keep `z-20` on chrome for forward compat.

**Verify:**

```bash
npm --workspace=@walkthrough/web run lint
npm --workspace=@walkthrough/web run typecheck
npm --workspace=@walkthrough/web run build
```

**Done when:**
- Toolbar + zoom controls stay pinned to top-left / bottom-right of the canvas viewport while floors scroll.
- `usePanDrag` and ctrl+wheel zoom still work.
- Empty-state still centers; "Add floor" form still works.
- Lint, typecheck, build all pass.

**Commit:** `fix(02-11): pin viewer toolbar and zoom controls to canvas viewport`

---

### Task 2 — FIX 2: Auto-prune oldest log folders, keep last 20

**Type:** auto

**Action:** In `apps/web/src/app/api/dev/save-logs/route.ts`, after writing the new per-press subfolder, enumerate all per-press subfolders inside `Logs/` (regex `^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(-\d{3})?$`), sort newest-first lexicographically (ISO timestamps sort correctly), keep the first 20, recursively `rm` the rest. Use `node:fs/promises` `readdir({ withFileTypes: true })` + `rm({ recursive: true, force: true })`. Wrap the prune step in try/catch — log a warning and proceed if it throws.

DO NOT delete `dev-server.log` (top-level file, not a directory — `readdir` filtering on `.isDirectory()` already excludes it).

DO NOT delete the orphan top-level `*-console.json` / `*-network.json` / `*-terminal.log` files left behind by Plan 02-08 — those are user history. Skip the optional `_legacy/` move to keep the diff tight.

Update response shape to include `pruned: <count>`:

```json
{ "ok": true, "dir": "<timestamp>", "files": [...], "pruned": <count> }
```

DevLogger toast text already shows `Logs saved → /Logs/<timestamp>/` — no change needed there.

**Verify:**

```bash
npm --workspace=@walkthrough/web run lint
npm --workspace=@walkthrough/web run typecheck
npm --workspace=@walkthrough/web run build
npm --workspaces --if-present test
```

**Done when:**
- Route prunes folder count to 20 on each press.
- Orphan top-level files preserved.
- `dev-server.log` preserved.
- Response includes `pruned` count.
- Build, lint, typecheck, test pass.

**Commit:** `feat(02-11): auto-prune log folders beyond 20 newest`

---

### Task 3 — Wrap-up: marker re-grep + summary

**Type:** auto

**Action:**
1. Re-grep Plan 05 REQUIRED_MARKERS — confirm `data-testid="viewer-toolbar"` and `data-testid="zoom-controls"` still present after the refactor.
2. Write `.planning/phases/02-web-viewer-shell-format-support/02-11-SUMMARY.md` with: both fixes + file:line citations; root cause for the toolbar bug (it lived inside the `overflow-auto` container so absolute positioning scrolled with content); retention policy details; one-line user verification step.

**Done when:**
- Markers grep is green.
- SUMMARY.md exists with substantive content.

**Commit:** `docs(02-11): plan summary`

## Success Criteria

- Toolbar + zoom controls pinned to canvas viewport corners; do not move while floors scroll.
- Pan-drag + ctrl+wheel zoom still work post-refactor.
- `Logs/` retains exactly 20 newest per-press folders after each Ctrl+Shift+L press.
- `dev-server.log` and pre-Plan-02-09 orphan files untouched.
- Lint / typecheck / build / test all green.
- Plan 05 REQUIRED_MARKERS still present.
