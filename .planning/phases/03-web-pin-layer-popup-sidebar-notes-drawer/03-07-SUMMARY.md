---
phase: 03-web-pin-layer-popup-sidebar-notes-drawer
plan: "07"
subsystem: web-viewer-tiptap-sidebar-drawer
tags: [tiptap, rich-text, sidebar, notes-drawer, popup-notes, mutex, draft-persistence]
dependency_graph:
  requires:
    - "03-04 (pinReducer pre-declares SIDEBAR_OPENED/CLOSED + DRAWER_TOGGLED with D-35 mutex)"
    - "03-05 (popup chrome, popup-styles, popup-header, pin-draft-persistence)"
    - "03-06 (smart-delete-behavior.isNotesEmpty — consumed by popup.tsx D-25 logic)"
    - "03-03 (upsertNodeNotesAction + upsertWalkthroughNotesAction Server Actions)"
    - "03-02 (TipTap @tiptap/react 3.22.x + extensions installed)"
  provides:
    - "tiptap-editor.tsx: SSR-safe useEditor with immediatelyRender:false, content sync useEffect, compact/full density"
    - "tiptap-toolbar.tsx: TIPTAP_COMPACT_BUTTONS (3) + TIPTAP_FULL_BUTTONS (9) with aria-labels per UI-SPEC"
    - "tiptap-editor-styles.ts: toolbar + editor Tailwind class constants"
    - "pin-sidebar.tsx: 380px slide-in with full TipTap editor, title edit, ⇲ collapse (POP-04), × no-reopen (POP-05)"
    - "pin-sidebar-styles.ts: sidebar Tailwind constants"
    - "notes-drawer.tsx: 360px slide-in with walkthrough-wide TipTap editor, DRAWER_TOGGLED close"
    - "notes-drawer-styles.ts: drawer Tailwind constants"
    - "popup.tsx extended: Add notes → compact TipTap editor (D-25), 750ms auto-save, notes prop"
    - "pin-layer.tsx extended: mounts PinSidebar + NotesDrawer; dispatchRef; walkthroughNotes prop"
    - "viewer-toolbar.tsx extended: onNotesClick prop intercepts notes button (NOTE-01)"
    - "walkthrough-viewer.tsx extended: pinLayerDispatchRef wires onNotesClick → DRAWER_TOGGLED"
  affects:
    - plans: [03-08]
      reason: "Plan 08 mounts media + audio carousel sections inside popup body and sidebar body built here"
tech_stack:
  added: []
  patterns:
    - "TipTap useEditor with immediatelyRender:false (RESEARCH.md Pitfall 1 — SSR hydration safety)"
    - "content sync useEffect: editor.commands.setContent when content prop changes (RESEARCH.md Pitfall 10 / T-03-07-01)"
    - "750ms debounced auto-save via useTransition + Server Action; localStorage draft cleared on ok (D-37/D-38)"
    - "translate-x-full/translate-x-0 slide-in with transition-transform duration-250ms ease-out"
    - "dispatchRef pattern: PinLayer populates a MutableRefObject with its dispatch; parent dispatches across component boundary without coupling to reducer"
    - "D-25 conditional notes: isNotesEmpty check on mount decides Add notes button vs TipTap editor"
    - "handleClick interceptor in ViewerToolbar routes notes tool to onNotesClick instead of onToolChange"
key_files:
  created:
    - apps/web/src/components/viewer/pin-layer/tiptap-editor-styles.ts
    - apps/web/src/components/viewer/pin-layer/tiptap-editor.tsx
    - apps/web/src/components/viewer/pin-layer/tiptap-toolbar.tsx
    - apps/web/src/components/viewer/pin-layer/pin-sidebar-styles.ts
    - apps/web/src/components/viewer/pin-layer/pin-sidebar.tsx
    - apps/web/src/components/viewer/pin-layer/notes-drawer-styles.ts
    - apps/web/src/components/viewer/pin-layer/notes-drawer.tsx
  modified:
    - apps/web/src/components/viewer/pin-layer/popup.tsx
    - apps/web/src/components/viewer/pin-layer/pin-layer.tsx
    - apps/web/src/components/viewer/pin-layer/pin-layer.test.ts
    - apps/web/src/components/viewer/viewer-toolbar.tsx
    - apps/web/src/components/viewer/walkthrough-viewer.tsx
decisions:
  - "dispatchRef MutableRefObject pattern chosen over React.forwardRef/useImperativeHandle — simpler, no extra component wrapper, PinLayer remains a plain function component"
  - "setContent second arg uses { emitUpdate: false } (TipTap 3.x API) instead of boolean false — fixed TypeScript TS2559 error"
  - "PinSidebar uses React-19 idiomatic prop sync (lastSeenNodeId check) to reset local title/notes state when nodeId changes without useEffect"
  - "NotesDrawer mounts TipTap editor only when open=true to save memory and avoid stale content on re-open"
  - "popup.tsx initialises notesEditing from isNotesEmpty(readDraft ?? notes?.text) on mount — captures both draft and DB state (D-25/D-38)"
metrics:
  duration: "~9 minutes"
  completed: "2026-04-28T11:24:04Z"
  tasks_completed: 3
  tasks_total: 3
  files_created: 7
  files_modified: 5
status: DONE
---

# Phase 3 Plan 07: TipTap Editor + Sidebar + Notes Drawer Summary

**One-liner:** SSR-safe TipTap rich-text editor (compact 3-btn / full 9-btn toolbar) embedded in popup, 380px per-pin sidebar, and 360px walkthrough-wide notes drawer — all wired through the pre-declared reducer mutex and 750ms debounced auto-save.

## Tasks Completed

| # | Task | Commit | Files |
|---|------|--------|-------|
| 1 | TipTap editor + toolbar + styles + 6 new tests | `73eaa59` | 4 files (3 new + test extended) |
| 2 | PinSidebar + NotesDrawer + pin-layer mutex wiring | `a91bee0` | 5 files (4 new + pin-layer.tsx) |
| 3 | Popup notes section + viewer-toolbar onNotesClick + walkthrough-viewer wiring | `6d1dfb3` | 4 files (3 modified + popup.tsx rewritten) |

## What Was Built

### Task 1: TipTap editor + toolbar + styles

**`tiptap-editor-styles.ts`** — 8 exported Tailwind class constants:
- `TIPTAP_TOOLBAR_CLASS`: 32px h, gap-1, border-b divider
- `TIPTAP_TOOLBAR_BTN_CLASS`: 24×24px, muted text, hover:surface-hover-strong
- `TIPTAP_TOOLBAR_BTN_ACTIVE_CLASS`: accent bg + white text (UI-SPEC §"Accent reserved for" #16)
- `TIPTAP_EDITOR_PROSE_CLASS`: prose-sm, 13px, text-on-surface
- `TIPTAP_EDITOR_COMPACT_MIN_H` = 80px (popup), `TIPTAP_EDITOR_FULL_MIN_H` = 160px (sidebar/drawer)
- `TIPTAP_EDITOR_FOCUS_UNDERLINE_CLASS`, `TIPTAP_PLACEHOLDER_CLASS`

**`tiptap-editor.tsx`** — `<TipTapEditor content density placeholder onChange onFocus />`:
- `"use client"` + `useEditor({ immediatelyRender: false, ... })` (RESEARCH.md Pitfall 1)
- Extensions: StarterKit + TextAlign.configure({ types: ["heading","paragraph"] }) + Placeholder
- `useEffect` content sync via `editor.commands.setContent(..., { emitUpdate: false })` when `content` prop changes externally (RESEARCH.md Pitfall 10 / T-03-07-01)
- Returns `null` while editor is mounting (SSR-safe)

**`tiptap-toolbar.tsx`** — `<TipTapToolbar editor density />`:
- `TIPTAP_COMPACT_BUTTONS` (3): bold, italic, bullet-list
- `TIPTAP_FULL_BUTTONS` (9): + ordered-list, align-left/center/right, undo, redo
- All buttons: `data-active`, `data-tt-tool`, `aria-label`, `data-no-drag`
- Exports both arrays for contract tests

**`pin-layer.test.ts`** extended to 55 tests — 6 new Plan 07 tests:
- `TIPTAP_COMPACT_BUTTONS.length === 3`, ids = ["bold","italic","bullet-list"], aria-labels verbatim
- `TIPTAP_FULL_BUTTONS.length === 9`, ids in UI-SPEC order, align/undo/redo aria-labels verbatim

### Task 2: PinSidebar + NotesDrawer + mutex wiring

**`pin-sidebar-styles.ts`** — 8 exported constants:
- `SIDEBAR_OUTER_CLASS`: fixed right-0, z-50, w-380px, surface-card, shadow, transition-transform 250ms ease-out
- `SIDEBAR_OPEN_CLASS` = `translate-x-0`, `SIDEBAR_CLOSED_CLASS` = `translate-x-full`

**`pin-sidebar.tsx`** — `<PinSidebar walkthroughId open node notes dispatch />`:
- Renders always (slide animation plays on close); inner content gated by `showInner = open && node !== null`
- React-19 idiomatic prop sync resets `titleVal` and `notesContent` when `node.id` changes
- Header: editable title input + ⇲ collapse button (SIDEBAR_CLOSED + POPUP_OPENED = POP-04) + × close button (SIDEBAR_CLOSED only = POP-05)
- Body: persistent Add media + Add audio buttons (Plan 08 stubs) + NOTES section with full TipTap editor
- 750ms debounced `upsertNodeNotesAction`; `writeDraft` on every keystroke; `clearDraft` on ok

**`notes-drawer-styles.ts`** — 7 exported constants matching sidebar pattern at 360px width

**`notes-drawer.tsx`** — `<NotesDrawer walkthroughId open notes dispatch />`:
- Header: "Walkthrough notes" + × close (DRAWER_TOGGLED force:false)
- Body: full TipTap editor mounted only when `open=true` (memory savings)
- localStorage draft via `draftKey.drawer(walkthroughId)` initialised on mount (D-38)
- 750ms debounced `upsertWalkthroughNotesAction`; `clearDraft` on ok

**`pin-layer.tsx`** extended:
- `dispatchRef?: React.MutableRefObject<Dispatch<PinLayerAction> | null>` prop added
- `useEffect` populates `dispatchRef.current = dispatch` on mount; clears on unmount
- `walkthroughNotes` prop added (default null)
- `<PinSidebar>` and `<NotesDrawer>` mounted at bottom of JSX; D-35 mutex enforced by reducer

### Task 3: Popup notes + toolbar wiring

**`popup.tsx`** rewritten with:
- `notes: NoteRecord | null` prop
- `notesKey = draftKey.node(walkthroughId, node.id, "notes")`
- `initialNotes = readDraft(notesKey) ?? notes?.text ?? null`
- `notesEditing = useState(!isNotesEmpty(initialNotes))` — starts true if notes exist (D-25)
- Add notes button shown only when `!notesEditing`
- NOTES section with compact TipTap editor shown when `notesEditing`
- 750ms debounced `upsertNodeNotesAction`; `writeDraft` on change; `clearDraft` on ok
- pin-layer.tsx passes `notes={nodeNotes[pinId] ?? null}` to each `<Popup>`

**`viewer-toolbar.tsx`** extended:
- `onNotesClick?: () => void` prop added
- `handleClick(toolId)` interceptor: if `toolId === "notes"` → call `onNotesClick?.()` and return (does NOT call `onToolChange` — notes is a momentary action, activeTool unchanged)

**`walkthrough-viewer.tsx`** extended:
- `pinLayerDispatchRef = useRef<Dispatch<PinLayerAction> | null>(null)`
- `<PinLayer>` receives `dispatchRef={pinLayerDispatchRef}`, `nodeNotes={initialData.nodeNotes}`, `walkthroughNotes={initialData.walkthroughNotes}`
- `<ViewerToolbar>` receives `onNotesClick={() => pinLayerDispatchRef.current?.({ type: "DRAWER_TOGGLED" })}`

## Verification Results

```
cd apps/web && npx tsc --noEmit          # Exit 0 (clean)
cd apps/web && npx vitest run src/components/viewer/pin-layer/
#   Tests  55 passed (55)
grep -F 'immediatelyRender: false' tiptap-editor.tsx                  # found
grep -F 'StarterKit' tiptap-editor.tsx                                # found
grep -F 'TextAlign' tiptap-editor.tsx                                 # found
grep -F 'Placeholder' tiptap-editor.tsx                               # found
grep -F 'TIPTAP_COMPACT_BUTTONS' tiptap-toolbar.tsx                   # found
grep -F 'translate-x-full' pin-sidebar-styles.ts                      # found
grep -F 'Walkthrough notes' notes-drawer.tsx                          # found
grep -F 'upsertNodeNotesAction' pin-sidebar.tsx                       # found
grep -F 'upsertWalkthroughNotesAction' notes-drawer.tsx               # found
grep -F '⇲' pin-sidebar.tsx                                           # found
grep -F 'aria-label="Close sidebar"' pin-sidebar.tsx                  # found
grep -F 'aria-label="Close notes"' notes-drawer.tsx                   # found
grep -F 'TipTapEditor' popup.tsx                                      # found
grep -F 'upsertNodeNotesAction' popup.tsx                             # found
grep -F 'isNotesEmpty' popup.tsx                                      # found
grep -F 'onNotesClick' viewer-toolbar.tsx                             # found
```

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] setContent second argument type mismatch**
- **Found during:** Task 1 — `npx tsc --noEmit` after creating tiptap-editor.tsx
- **Issue:** `editor.commands.setContent(content, false)` — TipTap 3.x changed the second argument from `boolean` to `SetContentOptions`; TypeScript error TS2559: `Type 'false' has no properties in common with type 'SetContentOptions'`
- **Fix:** Changed to `editor.commands.setContent(content, { emitUpdate: false })`
- **Files modified:** `tiptap-editor.tsx`
- **Commit:** `73eaa59`

## Known Stubs

| Stub | File | Line | Reason |
|------|------|------|--------|
| Add media onClick (popup) | popup.tsx | ~145 | Plan 08 wires media file picker |
| Add audio onClick (popup) | popup.tsx | ~152 | Plan 08 wires audio attach modal |
| Add media onClick (sidebar) | pin-sidebar.tsx | ~154 | Plan 08 wires media file picker |
| Add audio onClick (sidebar) | pin-sidebar.tsx | ~159 | Plan 08 wires audio attach modal |

These stubs are intentional per D-24 ("persistent Add buttons stay visible so user can keep adding"). Plan 08 wires the real media + audio carousel handlers.

## Threat Flags

None. All new surfaces are covered by the plan's `<threat_model>` (T-03-07-01 through T-03-07-06):
- T-03-07-01 (content sync popup↔sidebar): mitigated via `useEffect → editor.commands.setContent({ emitUpdate: false })`
- T-03-07-02 (no HTML pass-through): TipTap deserializer constructs typed ProseMirror doc; no innerHTML
- T-03-07-03 (auto-save spam): 750ms debounce per editor instance
- T-03-07-04 (mutex bypass): reducer enforces on SIDEBAR_OPENED (clears drawer) and DRAWER_TOGGLED open=true (clears sidebar)
- T-03-07-05 (wrong-node sidebar): PopupHeader bound node.id dispatches SIDEBAR_OPENED with that specific id
- T-03-07-06 (stale-tab overwrite): accepted for Phase 3; Phase 5 adds version-aware upserts

## Self-Check: PASSED

- `apps/web/src/components/viewer/pin-layer/tiptap-editor-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/tiptap-editor.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/tiptap-toolbar.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-sidebar-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/pin-sidebar.tsx` — FOUND
- `apps/web/src/components/viewer/pin-layer/notes-drawer-styles.ts` — FOUND
- `apps/web/src/components/viewer/pin-layer/notes-drawer.tsx` — FOUND
- Commit `73eaa59` — FOUND in git log
- Commit `a91bee0` — FOUND in git log
- Commit `6d1dfb3` — FOUND in git log
- `npx tsc --noEmit` — exits 0
- `npx vitest run src/components/viewer/pin-layer/` — 55 passed
- `coords.ts` / `use-pan-drag.ts` / `pdf-renderer.tsx` / `asset-canvas.tsx` / `viewer-hotkeys.ts` — DO NOT CHANGE list honored (untouched)
