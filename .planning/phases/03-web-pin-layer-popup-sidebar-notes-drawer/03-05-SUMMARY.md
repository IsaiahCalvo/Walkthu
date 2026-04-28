---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "05"
subsystem: web-viewer-popup
tags: [popup, floating-ui, drag, draft-persistence, hover-tooltip, tdd]
dependency_graph:
  requires:
    - "03-04 (pinReducer with pre-declared POPUP_OPENED/CLOSED/POPUPS_ALL_CLOSED/PIN_CREATED_OPEN_POPUP/FRESH_NODE_CONSUMED actions; PortalToPageWrapper/createPortal pattern)"
    - "03-03 (updateNodeAction Server Action)"
    - "@floating-ui/react (03-02 installed)"
  provides:
    - "popup.tsx: Floating UI-anchored popup card with 200px drag radius + FloatingPortal"
    - "popup-header.tsx: editable title + auto-save + draft restore + freshFocus select-all"
    - "pin-hover-tooltip.tsx: 300ms-delay hover tooltip with title + media count"
    - "pin-draft-persistence.ts: localStorage key helpers + readDraft/writeDraft/clearDraft"
    - "popup-styles.ts / popup-behavior.ts / popup-drag.ts: style constants + pure helpers + pointer drag hook"
    - "pin-layer.tsx extended: mounts <Popup> per openPopupId + <PinHoverTooltip> per node"
    - "pin.tsx extended: onPinMount callback + justDoubleClickedRef flag"
  affects:
    - plans: [03-06, 03-07, 03-08]
      reason: "Plans 06-08 mount content sections (TipTap notes, media carousel, audio carousel) inside the popup body built here"
tech_stack:
  added: []
  patterns:
    - "Floating UI useFloating + autoUpdate + flip + shift + arrow + offset + FloatingPortal + FloatingArrow for popup positioning"
    - "usePopupDrag: Pointer Events + setPointerCapture + clampToRadius (200px) — same pattern as usePinDrag (Plan 04)"
    - "justDoubleClickedRef flag in Pin suppresses post-dblclick onClick for 350ms (RESEARCH.md Pitfall 4)"
    - "onPinMount callback: Pin reports its DOM element to PinLayer via ref-map; forces re-render via version counter"
    - "React-19 idiomatic prop sync (lastSeenInitial pattern) in PopupHeader for title input"
    - "Draft persistence: localStorage keyed walkthrough:{wId}:node:{nId}:{field}; cleared on Server Action ok"
    - "useEffect+setTimeout for 3s draft indicator auto-hide (not render-time side effect)"
key_files:
  created:
    - apps/web/src/components/viewer/pin-layer/popup-styles.ts
    - apps/web/src/components/viewer/pin-layer/popup-behavior.ts
    - apps/web/src/components/viewer/pin-layer/popup-drag.ts
    - apps/web/src/components/viewer/pin-layer/popup-header.tsx
    - apps/web/src/components/viewer/pin-layer/popup.tsx
    - apps/web/src/components/viewer/pin-layer/pin-hover-tooltip.tsx
    - apps/web/src/components/viewer/pin-layer/pin-draft-persistence.ts
  modified:
    - apps/web/src/components/viewer/pin-layer/pin-layer.test.ts
    - apps/web/src/components/viewer/pin-layer/pin-layer.tsx
    - apps/web/src/components/viewer/pin-layer/pin.tsx
    - apps/web/src/components/viewer/pin-layer/pin-overlay.tsx
decisions:
  - "justDoubleClickedRef pattern chosen over 250ms timer (RESEARCH.md Pitfall 4) — 350ms window is generous enough for all tested browser double-click speeds"
  - "onPinMount callback + Map + version-counter state chosen over React context for pin DOM refs — simpler, no Provider needed, same performance"
  - "FRESH_NODE_CONSUMED dispatched via setTimeout(0) after mount — gives one render cycle for freshFocus=true to reach the input before clearing"
  - "popup-drag uses the same header element ref (headerRef) that PopupHeader attaches to its <header>; no extra wrapper div needed"
  - "PinHoverTooltip visible prop controlled by PinLayer (not local state) — centralised suppression logic (popup open OR dragging)"
metrics:
  duration: "~7 minutes"
  completed: "2026-04-28T11:03:00Z"
  tasks_completed: 2
  tasks_total: 2
  files_created: 7
  files_modified: 4
status: DONE
---

# Phase 3 Plan 05: Pin Popup Chrome Summary

**One-liner:** Floating UI popup card (auto-flip/shift/arrow, 200px drag clamp, draft-persist title) + 300ms hover tooltip + 3 stub body buttons — popup chrome complete for Plans 06-08 to layer content into.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | TDD RED/GREEN: popup-styles, popup-behavior, popup-drag, pin-draft-persistence + 20 new tests | `922bdd9` | 5 files (4 new + test extended) |
| 2 | Build popup.tsx, popup-header.tsx, pin-hover-tooltip.tsx; wire pin-layer.tsx + pin.tsx | `de48996` | 6 files (3 new + 3 modified + pin-overlay.tsx) |

## What Was Built

### Task 1: Pure-fn / hook helpers + tests (TDD)

**`popup-styles.ts`** — 12 exported Tailwind class constants:
- `POPUP_CARD_CLASS`: 280px, rounded-12px, surface-card bg, 0_10px_40px shadow, z-40
- `POPUP_HEAD_CLASS`: surface-section bg, cursor-move, border-b-1px, divider-on-surface border
- `POPUP_TITLE_INPUT_CLASS`: transparent bg, 15px semibold, text-on-surface
- `POPUP_HEAD_BTN_CLASS`: 28×28px icon button, hover:surface-hover
- `POPUP_BTN_GHOST_CLASS`: 13px, text-on-surface, hover:surface-hover (used by Add media/audio/notes stubs)
- `POPUP_BODY_CLASS`, `POPUP_SECTION_CLASS`, `POPUP_SECTION_EYEBROW_CLASS`
- `POPUP_TAIL_FILL` = `"var(--surface-card)"` (for FloatingArrow fill)
- `POPUP_TAIL_STROKE`, `POPUP_DRAFT_INDICATOR_CLASS`, `HOVER_TOOLTIP_CLASS`

**`popup-behavior.ts`** — pure functions:
- `clampToRadius({ dx, dy }, radius)`: Pythagorean clamp — returns `{dx, dy}` unchanged if within radius, else projects to the circle boundary
- `shouldStartPopupDrag(target)`: skips `input | button | a | textarea | select | [data-no-drag]`

**`popup-drag.ts`** — `usePopupDrag(headerRef, enabled, radius, handlers)`:
- Pointer Events: `pointerdown` → `setPointerCapture` → `pointermove` → `pointerup`/`pointercancel`
- 3px squared-distance threshold before `onDragStart` fires
- `onDragMove` receives already-clamped `{dx, dy}` offset

**`pin-draft-persistence.ts`** — localStorage helpers:
- `draftKey.node(wId, nId, field)` → `walkthrough:{wId}:node:{nId}:{field}`
- `draftKey.drawer(wId)` → `walkthrough:{wId}:notes`
- `readDraft(key)`: null-safe (SSR + localStorage errors)
- `writeDraft(key, value)`: logs warning in dev on quota errors
- `clearDraft(key)`: called on Server Action ok (D-37)

**`pin-layer.test.ts`** extended to 35 tests (15 Plan 04 + 20 Plan 05); all pass.

### Task 2: React components + wire-up

**`popup-header.tsx`** — `<PopupHeader>` component:
- Accepts `headerRef: RefObject<HTMLElement | null>` — applied to `<header>` so `usePopupDrag` can attach
- Controlled title input with `useState` + `useTransition` + `updateNodeAction` on blur
- React-19 prop sync (lastSeenInitial pattern) for external title updates
- Draft restore on mount: `readDraft(titleKey) ?? initialTitle`; `showDraftIndicator` if draft was present
- 3s draft indicator auto-hide via `useEffect + setTimeout` (not render-time side effect)
- `clearDraft` on: Server Action ok, no-change blur, empty blur, Escape
- D-04: `autoFocus={freshFocus}` + `onFocus: select()` for freshly-placed pin
- aria-labels per UI-SPEC: `"Pin title"`, `"Expand to sidebar"`, `"Close popup"`

**`popup.tsx`** — `<Popup>` component:
- Floating UI: `useFloating` + `autoUpdate` + `flip({ padding:16 })` + `shift({ padding:16 })` + `arrow` + `offset(12)` + `FloatingPortal` + `FloatingArrow`
- `headerRef` declared here, passed into `<PopupHeader>` so `usePopupDrag` can attach
- `usePopupDrag(headerRef, true, 200, ...)` — onDragMove sets inline translate offset; onDragEnd clears (snap-back)
- RESEARCH.md Pitfall 5: `useEffect` calls `update()` when `state.dragPinId === node.id`
- Body: 3 persistent ghost buttons (Add media / Add audio / Add notes) with stubbed onClick (Plans 07/08)

**`pin-hover-tooltip.tsx`** — `<PinHoverTooltip>` component:
- `HOVER_DELAY_MS = 300` — `pointerenter` sets a 300ms timer; `pointerleave` clears it
- `visible=false` prop immediately hides + clears timer (D-39 suppression by parent)
- Floating UI: `placement: "top"` + `offset(8)` + `flip`
- Copy format: `title` / `{title} · 1 media` / `{title} · {N} media`

**`pin.tsx`** extended:
- `onPinMount(pinId, el)` callback prop — reports DOM element via `ref` callback; `useEffect` cleanup sends `null` on unmount
- `justDoubleClickedRef`: set to `true` in `onDoubleClick`, cleared after 350ms; `onClick` returns early if set

**`pin-overlay.tsx`** extended:
- Threads `onPinMount` prop down to each `<Pin>`

**`pin-layer.tsx`** extended:
- `pinElementRefsMap = useRef<Map<string, HTMLElement>>()` — populated by `onPinMount`
- `onPinMount` also calls `setPinRefVersion(v => v+1)` to force re-render
- `nodeById` Map for O(1) node lookup
- Renders `<Popup>` for each `pinId in state.openPopupIds`
- Renders `<PinHoverTooltip>` for each node (visible = !popup open && not dragging)
- `useEffect` dispatches `FRESH_NODE_CONSUMED` via `setTimeout(0)` when `freshNodeId` is set

## Verification Results

```
cd apps/web && npx tsc --noEmit          # Exit 0
cd apps/web && npx vitest run src/components/viewer/pin-layer/
#   Tests  35 passed (35)
grep -F 'useFloating' popup.tsx           # found
grep -F 'FloatingPortal' popup.tsx        # found
grep -F 'updateNodeAction' popup-header.tsx # found
grep -F 'unsaved draft restored' popup-header.tsx # found
grep -F 'HOVER_DELAY_MS = 300' pin-hover-tooltip.tsx # found
ls pin-layer/                             # 16 files (9 from Plan 04 + 7 new)
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] TypeScript narrows `el` to `null` inside useEffect closures in popup-drag.ts**
- **Found during:** Task 1 — `npx tsc --noEmit` after creating popup-drag.ts
- **Issue:** `const el = headerRef.current` is `HTMLElement | null`; TypeScript doesn't narrow it inside nested function declarations (`onDown`, `onUp`) even after the early-return guard
- **Fix:** Added `const header = el` alias (narrowed non-null) after the guard; inner callbacks use `header.setPointerCapture/releasePointerCapture`
- **Files modified:** `popup-drag.ts`
- **Commit:** `922bdd9`

**2. [Rule 2 - Missing Functionality] pin-overlay.tsx needed onPinMount prop thread-through**
- **Found during:** Task 2 — PinOverlay renders Pin but didn't pass onPinMount
- **Fix:** Added `onPinMount` to `PinOverlayProps` and forwarded it to each `<Pin>`
- **Files modified:** `pin-overlay.tsx`
- **Commit:** `de48996`

## Known Stubs

| Stub | File | Line | Reason |
|------|------|------|--------|
| Add media onClick | popup.tsx | ~107 | Plan 08 wires media file picker |
| Add audio onClick | popup.tsx | ~114 | Plan 08 wires audio attach modal |
| Add notes onClick | popup.tsx | ~121 | Plan 07 wires TipTap editor transform |

These stubs are intentional per D-24 and the plan objective ("popup body is chrome only"). Plans 07/08 will replace them with real handlers and content sections.

## Threat Flags

None. All new surface is covered by the plan's `<threat_model>` (T-03-05-01 through T-03-05-06):
- Title input drafts flow into a controlled `<input>` (no innerHTML) — T-03-05-01 mitigated
- `clearDraft` on Server Action ok prevents stale localStorage buildup — T-03-05-02 accepted
- Each `useFloating({ whileElementsMounted: autoUpdate })` cleans up on unmount — T-03-05-03 mitigated

## Self-Check: PASSED

- `apps/web/src/components/viewer/pin-layer/popup-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/popup-behavior.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/popup-drag.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/popup-header.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/popup.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-hover-tooltip.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-draft-persistence.ts` — FOUND
- Commit `922bdd9` — FOUND in git log
- Commit `de48996` — FOUND in git log
- `npx tsc --noEmit` — exits 0
- `npx vitest run src/components/viewer/pin-layer/` — 35 passed
- `useFloating` in popup.tsx — FOUND
- `FloatingPortal` in popup.tsx — FOUND
- `updateNodeAction` in popup-header.tsx — FOUND
- `unsaved draft restored` in popup-header.tsx — FOUND
- `HOVER_DELAY_MS = 300` in pin-hover-tooltip.tsx — FOUND
- `coords.ts` / `use-pan-drag.ts` / `pdf-renderer.tsx` / `asset-canvas.tsx` — untouched (DO NOT CHANGE list honored)
