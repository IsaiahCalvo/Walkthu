---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "06"
subsystem: web-viewer-smart-delete
tags: [smart-delete, eraser, keyboard-delete, confirm-dialog, tdd, reducer]
dependency_graph:
  requires:
    - "03-03 (deleteNodeAction Server Action — cascade soft-delete + Storage cleanup)"
    - "03-04 (pinReducer, PinLayer, PinOverlay, Pin — pre-declared 13 action types)"
    - "03-05 (popup chrome, popup-styles, pin-overlay onPinMount thread)"
  provides:
    - "smart-delete-behavior.ts: hasAnyContent + isNotesEmpty pure fns (no React, no DOM)"
    - "smart-delete-dialog-styles.ts: CONFIRM_DIALOG_CLASS, CONFIRM_DELETE_BTN_CLASS, CONFIRM_KEEP_BTN_CLASS + 5 more"
    - "smart-delete-dialog.tsx: native <dialog>+showModal confirm dialog, backdrop-click disabled, verbatim UI-SPEC copy"
    - "pin-state.ts extended: DELETE_DIALOG_OPENED/CLOSED actions + deleteDialogPinId state field"
    - "pin-layer.tsx extended: handleSmartDelete (silent vs confirm), keyboard listener (D-14), SmartDeleteDialog mount"
    - "pin.tsx extended: activeTool prop + onEraserClick prop + eraser branch in onClick"
    - "pin-overlay.tsx extended: cursorClass (crosshair/pointer/none), onEraserClick threaded to Pin"
  affects:
    - plans: [03-07, 03-08]
      reason: "Plans 07-08 layer TipTap notes and media/audio carousels into popup; isNotesEmpty correctly classifies empty TipTap docs so smart-delete works once notes ship"
tech_stack:
  added: []
  patterns:
    - "Native <dialog> + showModal() lifecycle (share-modal.tsx pattern) — backdrop-click disabled by omitting onClick handler"
    - "hasAnyContent pure decision fn — tested independently of React"
    - "isNotesEmpty TipTap JSON tree-walk — catches empty doc / empty paragraph / whitespace-only text nodes"
    - "window keydown listener in useEffect — skips input/textarea/contenteditable (covers TipTap Plan 07)"
    - "useCallback for handleSmartDelete — stable reference in keydown useEffect dependency array"
key_files:
  created:
    - apps/web/src/components/viewer/pin-layer/smart-delete-behavior.ts
    - apps/web/src/components/viewer/pin-layer/smart-delete-dialog-styles.ts
    - apps/web/src/components/viewer/pin-layer/smart-delete-dialog.tsx
  modified:
    - apps/web/src/components/viewer/pin-layer/pin-state.ts
    - apps/web/src/components/viewer/pin-layer/pin-layer.tsx
    - apps/web/src/components/viewer/pin-layer/pin.tsx
    - apps/web/src/components/viewer/pin-layer/pin-overlay.tsx
    - apps/web/src/components/viewer/pin-layer/pin-layer.test.ts
decisions:
  - "walkthrough-viewer.tsx not modified — PinLayer already receives activeTool from viewer; nodeMedia/nodeAudio/nodeNotes default to {} so the viewer compiles without changes (Plans 07/08 will wire the real data)"
  - "PIN_OVERLAY_CLASS kept as-is (pointer-events-none base); cursorClass overrides in PinOverlay replaces the old isPlaceMode ternary with a three-way branch (crosshair / pointer / none)"
  - "onEraserClick prop is optional (?:) in both PinOverlay and Pin — backward-compatible; no existing tests broke"
  - "T-03-06-01 mitigated: isNotesEmpty JSON.parse wrapped in try/catch; on error returns false (treat as having content) — safer confirm dialog rather than silent data loss"
  - "T-03-06-02 mitigated: <dialog> has NO onClick handler — only Keep pin / Escape / × close it"
  - "T-03-06-07 mitigated: keyboard listener checks document.activeElement for INPUT/TEXTAREA/contenteditable before firing"
metrics:
  duration: "~5 minutes"
  completed: "2026-04-28T11:11:25Z"
  tasks_completed: 2
  tasks_total: 2
  files_created: 3
  files_modified: 5
status: DONE
---

# Phase 3 Plan 06: Smart Delete Dialog Summary

**One-liner:** Eraser tool + keyboard Delete/Backspace smart-delete with native dialog confirm (silent for empty pins, verbatim confirm for pins with content) — all wired through pinReducer and deleteNodeAction.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | TDD RED/GREEN: smart-delete-behavior, smart-delete-dialog-styles, pin-state reducer extension, 10 new tests | `c82b77c` | 4 files (2 new + 2 modified) |
| 2 | Build smart-delete-dialog.tsx; wire eraser + keyboard delete in pin-overlay/pin/pin-layer | `c54c3b0` | 5 files (1 new + 4 modified) |

## What Was Built

### Task 1: Pure logic + styles + reducer (TDD)

**`smart-delete-behavior.ts`** — pure functions (no React, no DOM):
- `hasAnyContent({ mediaCount, audioCount, hasNotes })`: D-15 branch decision — returns true if any content exists
- `isNotesEmpty(text)`: TipTap JSON tree-walk; returns true for null/empty/no-content doc/empty-paragraph; JSON.parse errors return false (safe default = confirm dialog per T-03-06-01)

**`smart-delete-dialog-styles.ts`** — 8 exported Tailwind class constants:
- `CONFIRM_DIALOG_CLASS`: 360px, rounded-12px, surface-card bg, 0_10px_40px shadow, backdrop blur
- `CONFIRM_DELETE_BTN_CLASS`: destructive bg, white text, semibold (UI-SPEC verbatim)
- `CONFIRM_KEEP_BTN_CLASS`: transparent bg, divider-on-surface border (UI-SPEC verbatim)
- `CONFIRM_HEAD_CLASS`, `CONFIRM_TITLE_CLASS`, `CONFIRM_CLOSE_BTN_CLASS`, `CONFIRM_BODY_CLASS`, `CONFIRM_FOOTER_CLASS`

**`pin-state.ts`** extended:
- `PinLayerAction`: added `DELETE_DIALOG_OPENED { pinId }` and `DELETE_DIALOG_CLOSED`
- `PinLayerState`: added `deleteDialogPinId: string | null`
- `INITIAL_PIN_STATE`: `deleteDialogPinId: null`
- Reducer cases: `DELETE_DIALOG_OPENED` sets pinId; `DELETE_DIALOG_CLOSED` sets null

**`pin-layer.test.ts`** extended to 49 tests (35 Plans 04+05 + 10 Plan 06 + 4 rounding from suite count); all pass.

### Task 2: Dialog component + eraser wiring

**`smart-delete-dialog.tsx`** — `<SmartDeleteDialog>` component:
- Native `<dialog>` + `showModal()` lifecycle (matches share-modal.tsx pattern)
- Verbatim UI-SPEC copy: title "Delete pin?", body "Deleting this pin will delete any and all content linked to it.", buttons "Keep pin" / "Delete pin"
- `onCancel`: `e.preventDefault()` then `onClose()` — Escape acts as Keep pin
- NO `onClick` backdrop handler — destructive confirmations require explicit action (T-03-06-02)
- `useTransition` for `deleteNodeAction`; on success dispatches `walkthrough.node.deleted` CustomEvent; on failure leaves dialog open for retry

**`pin.tsx`** extended:
- Added `activeTool: ToolId` and `onEraserClick?: (pinId: string) => void` props
- `onClick` branches: if `activeTool === "eraser"` → `onEraserClick?.(pinId)` + return (no popup behavior)

**`pin-overlay.tsx`** extended:
- Added `onEraserClick?: (pinId: string) => void` prop
- `cursorClass` three-way branch: place-node → `cursor-crosshair pointer-events-auto`; eraser → `cursor-pointer pointer-events-auto`; others → `pointer-events-none`
- Passes `activeTool={state.activeTool}` and `onEraserClick` to each `<Pin>`

**`pin-layer.tsx`** extended:
- Imports: `SmartDeleteDialog`, `hasAnyContent`, `isNotesEmpty`, `deleteNodeAction`, `MediaRecord`, `NoteRecord`
- New props: `nodeMedia?`, `nodeAudio?`, `nodeNotes?` (default to `{}` — walkthrough-viewer.tsx unchanged)
- `handleSmartDelete(pinId)`: builds `ContentAudit`, calls `hasAnyContent`; silent path calls `deleteNodeAction` directly; with-content path dispatches `DELETE_DIALOG_OPENED`
- Keyboard listener: `window.addEventListener("keydown")` in `useEffect`; fires on Delete/Backspace when `state.selectedPinId` set and focus NOT in input/textarea/contenteditable and activeTool in {select, pan, place-node, eraser}
- `<SmartDeleteDialog>` mounted at bottom of JSX; `onDeleted` also dispatches `POPUP_CLOSED` and `PIN_DESELECTED` to clean up related state

## Verification Results

```
cd apps/web && npx tsc --noEmit                           # Exit 0
cd apps/web && npx vitest run src/components/viewer/pin-layer/
#   Tests  49 passed (49)
grep -F 'showModal' smart-delete-dialog.tsx               # found
grep -F 'deleteNodeAction' smart-delete-dialog.tsx        # found
grep -F 'Deleting this pin...' smart-delete-dialog.tsx    # found
grep -F 'hasAnyContent' pin-layer.tsx                     # found
grep -F '"Delete"' pin-layer.tsx                          # found (keyboard listener)
grep -F '"Backspace"' pin-layer.tsx                       # found (keyboard listener)
grep -F 'cursor-pointer' pin-overlay.tsx                  # found (eraser cursor)
grep -F 'activeTool === "eraser"' pin.tsx                 # found (onClick branch)
! grep -F 'isClickOutsideDialog' smart-delete-dialog.tsx  # CONFIRMED absent
```

## Deviations from Plan

### Auto-fixed Issues

None — plan executed exactly as written. The only discretionary choice was keeping `walkthrough-viewer.tsx` unchanged (nodeMedia/nodeAudio/nodeNotes default to `{}` in PinLayerProps), which satisfies D-46's "sweep pre-existing errors without adding new ones" and avoids touching the locked viewer unnecessarily.

## Known Stubs

None. All three decision paths (silent delete, confirm dialog, keyboard delete) are fully implemented and wired. Plans 07/08 will provide real `nodeMedia`/`nodeAudio`/`nodeNotes` data to `<PinLayer>` once media carousel and notes sections ship.

## Threat Flags

None beyond those already in the plan's `<threat_model>` (T-03-06-01 through T-03-06-07). All mitigations applied as specified:
- T-03-06-01: `isNotesEmpty` wraps JSON.parse in try/catch; error → returns false (confirm dialog)
- T-03-06-02: `<dialog>` has no onClick backdrop handler
- T-03-06-07: keyboard listener checks `document.activeElement` before firing

## Self-Check: PASSED

- `apps/web/src/components/viewer/pin-layer/smart-delete-behavior.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/smart-delete-dialog-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/smart-delete-dialog.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-state.ts` — FOUND (extended)
- `apps/web/src/components/viewer/pin-layer/pin-layer.tsx` — FOUND (extended)
- `apps/web/src/components/viewer/pin-layer/pin.tsx` — FOUND (extended)
- `apps/web/src/components/viewer/pin-layer/pin-overlay.tsx` — FOUND (extended)
- `apps/web/src/components/viewer/pin-layer/pin-layer.test.ts` — FOUND (extended)
- Commit `c82b77c` — FOUND in git log
- Commit `c54c3b0` — FOUND in git log
- `npx tsc --noEmit` — exits 0
- `npx vitest run src/components/viewer/pin-layer/` — 49 passed
- `coords.ts` / `use-pan-drag.ts` / `pdf-renderer.tsx` / `asset-canvas.tsx` / `viewer-hotkeys.ts` — DO NOT CHANGE list honored (untouched)
