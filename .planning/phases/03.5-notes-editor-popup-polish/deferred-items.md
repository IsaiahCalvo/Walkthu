# Phase 03.5 — Deferred items (out of scope, found during execution)

## ESLint react-hooks/refs errors (pre-existing at baseline 02e649d)

- `apps/web/src/components/viewer/pin-layer/pin-layer.tsx:277` — `pinElementRefsMap.current.get(pinId)` during render
- `apps/web/src/components/viewer/pin-layer/pin-layer.tsx:313` — `pinElementRefsMap.current.get(n.id)` during render
- `apps/web/src/components/viewer/pin-layer/popup.tsx:233` — `notesInitLoggedRef.current` during render

These are confirmed pre-existing at the Phase 03.5 baseline (commit 02e649d) and
were NOT introduced by 03.5-01. The pattern is intentional in pin-layer.tsx —
refs are bumped via `setPinRefVersion` to force a re-render that picks up the
new ref. Suggest converting to state or a `useSyncExternalStore` in a follow-up
polish plan.

Total: 11 errors + 2 warnings reported by `eslint src/components/viewer/pin-layer/`
across multiple files; only the 2 in pin-layer.tsx are in this plan's touch
surface, but were not introduced by it.
