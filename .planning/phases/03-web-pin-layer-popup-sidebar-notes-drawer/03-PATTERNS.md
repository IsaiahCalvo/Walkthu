# Phase 3: Web Pin Layer, Popup, Sidebar & Notes Drawer — Pattern Map

**Mapped:** 2026-04-27
**Files analyzed:** 28 new + 6 modified
**Analogs found:** 32 / 34

---

## Scope Note

Phase 2 introduced a three-file split for one widget — `share-modal.tsx` + `share-modal-behavior.ts` + `share-modal-styles.ts`. The Phase 3 prompt asks the planner to honor this convention for new UI components. The split is:

- `<thing>.tsx` — `"use client"` React component, JSX, hooks, props.
- `<thing>-behavior.ts` — pure functions (no React, no DOM mutation, no Tailwind classes). Examples: `isClickOutsideDialog(bounds, point)`. Unit-testable in vitest with no DOM.
- `<thing>-styles.ts` — exported Tailwind class-fragment constants and CSS-token strings. Lets `viewer-toolbar.test.ts` assert "the share modal is `fixed left-1/2 top-1/2 …`" without rendering DOM.

Phase 3 should apply this split to: `popup`, `pin-sidebar`, `notes-drawer`, `audio-attach-modal`, `smart-delete-dialog`, `media-carousel`, `audio-carousel`, `tiptap-editor`, `tiptap-toolbar`. Where a component has no pure behavior / no externally-asserted style fragment, the `*-behavior.ts` / `*-styles.ts` files may be omitted; planner judgment.

---

## File Classification

### NEW files (under `apps/web/src/components/viewer/pin-layer/`)

| New File | Role | Data Flow | Closest Analog | Match Quality |
|----------|------|-----------|----------------|---------------|
| `pin-layer/index.ts` | barrel | n/a | `packages/shared/src/index.ts` | exact |
| `pin-layer/pin-layer.tsx` | container component | event-driven (state machine) | `walkthrough-viewer.tsx` (state lift) | role-match |
| `pin-layer/pin-overlay.tsx` | component | event-driven (pointerup → action) | `viewer-toolbar.tsx` (per-floor click overlay) | role-match |
| `pin-layer/pin.tsx` | component | request-response (click + drag) | `inline-title.tsx` (single interactive element with dual modes) | role-match |
| `pin-layer/pin-drag.ts` | hook | event-driven (pointer events) | `use-pan-drag.ts` | exact |
| `pin-layer/pin-coords.ts` | utility (pure) | transform | `share-modal-behavior.ts` (pure fn) + `packages/shared/src/coords.ts` | exact |
| `pin-layer/pin-state.ts` | hook (`useReducer`) | event-driven (state machine) | `walkthrough-viewer.tsx` `useState` cluster | partial |
| `pin-layer/pin-hover-tooltip.tsx` | component | event-driven (300ms timer) | `saved-indicator.tsx` (timer + portal-style render) | role-match |
| `pin-layer/popup.tsx` | component (Floating UI) | request-response (auto-save) | `share-modal.tsx` (portal-style scaffold) + `inline-title.tsx` (auto-save) | role-match |
| `pin-layer/popup-header.tsx` | component | request-response | `share-modal.tsx` lines 73-83 (head w/ title + close) | exact |
| `pin-layer/popup-drag.ts` | hook | event-driven (pointer events) | `use-pan-drag.ts` | exact |
| `pin-layer/popup-styles.ts` | styles constants | n/a | `share-modal-styles.ts` | exact |
| `pin-layer/popup-behavior.ts` | utility (pure) | transform | `share-modal-behavior.ts` (clamp, hit-test) | exact |
| `pin-layer/pin-sidebar.tsx` | component (slide-in `<aside>`) | request-response | `floor-rail.tsx` (slide `<aside>` w/ section headers) + `share-modal.tsx` (close button) | role-match |
| `pin-layer/notes-drawer.tsx` | component (slide-in `<aside>`) | request-response | `pin-sidebar.tsx` (sibling) + `floor-rail.tsx` | role-match |
| `pin-layer/tiptap-editor.tsx` | component | request-response (debounced auto-save) | `inline-title.tsx` (controlled-input + auto-save) | partial |
| `pin-layer/tiptap-toolbar.tsx` | component | request-response | `viewer-toolbar.tsx` (icon-button row) | role-match |
| `pin-layer/media-carousel.tsx` | component | CRUD (add/delete) | `floor-rail.tsx` (item list with thumbs) | partial |
| `pin-layer/audio-carousel.tsx` | component | CRUD + streaming (audio playback) | `media-carousel.tsx` (sibling) | exact |
| `pin-layer/audio-attach-modal.tsx` | modal component | request-response | `share-modal.tsx` (`<dialog>` + showModal) | exact |
| `pin-layer/audio-recorder.ts` | utility (browser API wrapper) | streaming (MediaRecorder Blob) | `upload-flow.ts` (browser-side async pipeline) | partial |
| `pin-layer/smart-delete-dialog.tsx` | modal component | request-response | `share-modal.tsx` | exact |
| `pin-layer/pin-draft-persistence.ts` | utility (localStorage) | file-I/O (browser) | (no analog — Phase 3 introduces `localStorage` keying) | none |
| `pin-layer/pin-layer-styles.ts` | styles constants | n/a | `share-modal-styles.ts` | exact |
| `pin-layer/pin-layer.test.ts` | test (vitest, no DOM) | n/a | `viewer-toolbar.test.ts` | exact |
| `apps/web/src/lib/pin-media.ts` | data-layer client (per-pin upload) | streaming (XHR) | `upload-flow.ts` | exact |
| `apps/web/src/lib/pin-audio.ts` | data-layer client (per-pin audio upload) | streaming (Blob upload) | `upload-flow.ts` | exact |
| `supabase/migrations/<ts>_phase3_node_coord_shape_and_audio_kind.sql` (PROVISIONAL — needs waiver) | migration | schema | `supabase/migrations/20260426000000_extend_floor_assets_format_heic.sql` | exact |

### MODIFIED files

| Modified File | Role | Reason | Closest Analog (for the addition) |
|---------------|------|--------|-----------------------------------|
| `apps/web/src/app/actions.ts` | server actions | Add 9 new node/notes/media/audio actions per D-47 | Existing `renameWalkthroughAction` (lines 524-566), `generateReadOnlyShareLinkAction` (lines 498-522), `createSignedUploadUrlAction` (lines 213-392) |
| `apps/web/src/lib/walkthroughs.ts` | data layer | Extend `getWalkthroughDetails` shape to include per-node notes / media / audio joined for the viewer | Existing parallel-Promise.all pattern (lines 149-196) |
| `apps/web/src/components/viewer/floor-rail.tsx` | component | Rename heading "Floors" → "Sheets" (D-40); also fix per-page node count using new `pageIndex` once schema lands | Self (line 89) |
| `apps/web/src/components/viewer/walkthrough-viewer.tsx` | container | Remove place-node banner (line 905-912); fix `<ZoomControls>` typecheck error (line 1012-1022); mount `<PinLayer>` inside `zoomLayerRef` div (line 970-1003) | Self |
| `apps/web/src/components/viewer/saved-indicator.tsx` | component | Listen for new CustomEvents (`walkthrough.node.saved`, `walkthrough.notes.saved`) — OR keep prop-driven and let `walkthrough-viewer.tsx` lift the latest savedAt | Self (the pattern at lines 41-48 already handles polling; Phase 3 just adds new event sources) |
| `apps/web/package.json` | config | Add 6 new deps: `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-text-align`, `@tiptap/extension-placeholder`, `@floating-ui/react` | Self |

---

## Pattern Assignments

### `pin-layer/popup.tsx` (component, Floating UI portal)

**Analog:** `apps/web/src/components/viewer/share-modal.tsx` (modal scaffolding, close handling, dark-on-light visual contract)

**Imports pattern** (share-modal.tsx lines 1-9):
```typescript
"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import {
  generateReadOnlyShareLinkAction,
  inviteViewerAction,
} from "@/app/actions";
import { isClickOutsideDialog } from "./share-modal-behavior";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";
```

Phase 3 popup's import block should look like (planner adapts):
```typescript
"use client";
import { useFloating, autoUpdate, flip, shift, arrow, offset, FloatingPortal, FloatingArrow } from "@floating-ui/react";
import { useRef, useTransition } from "react";
import { updateNodeAction } from "@/app/actions";
import { POPUP_CARD_CLASS } from "./popup-styles";
```

**Open/close lifecycle** (share-modal.tsx lines 27-35) — adapt to Floating UI:
```typescript
useEffect(() => {
  const dialog = dialogRef.current;
  if (!dialog) return;
  if (open && !dialog.open) {
    dialog.showModal();
  } else if (!open && dialog.open) {
    dialog.close();
  }
}, [open]);
```

For popup (not `<dialog>`), open/close is a render-conditional `if (!open) return null;` inside a `<FloatingPortal>` (from RESEARCH.md Pattern 2 line 444).

**Auto-save Server Action call** (share-modal.tsx lines 37-55):
```typescript
function handleCopyLink() {
  startLinkTransition(async () => {
    const result = await generateReadOnlyShareLinkAction({ walkthroughId });
    if (!result.ok) {
      setLinkStatus({ kind: "error", message: result.reason });
      return;
    }
    // ... success handling
  });
}
```

**Discriminated-union result handling** (share-modal.tsx lines 39-53; reproduced in every action call). Mirror this exactly — every Server Action returns `{ ok: true; … } | { ok: false; reason: string }` and the popup branches via `result.ok`.

---

### `pin-layer/popup.tsx` (auto-save title — sub-pattern)

**Analog:** `apps/web/src/components/viewer/inline-title.tsx`

**Controlled-input + commit-on-blur + Server Action** (inline-title.tsx lines 19-61):
```typescript
const [name, setName] = useState(initialName);
const [pending, startTransition] = useTransition();

function commit() {
  setEditing(false);
  const next = name.trim();
  if (!next) {
    setName(initialName);
    return;
  }
  if (next === initialName.trim()) return;

  startTransition(async () => {
    const result = await renameWalkthroughAction({ walkthroughId, name: next });
    if (!result.ok) {
      onError(result.reason);
      setName(initialName);
      return;
    }
    onSaved(next, Date.now());
    window.dispatchEvent(
      new CustomEvent("walkthrough.renamed", {
        detail: { walkthroughId, name: next },
      }),
    );
  });
}
```

**Cross-component CustomEvent broadcast** (inline-title.tsx lines 55-59) — Phase 3 adds:
- `walkthrough.node.created` — `{ walkthroughId, nodeId }`
- `walkthrough.node.updated` — `{ walkthroughId, nodeId, fields }`
- `walkthrough.node.deleted` — `{ walkthroughId, nodeId }`
- `walkthrough.notes.saved` — `{ walkthroughId, scope: "node" | "walkthrough", id }`

**React 19 idiomatic "reset state when prop changes"** (inline-title.tsx lines 24-32) — copy this when popup needs to sync external title changes:
```typescript
const [lastSeenInitial, setLastSeenInitial] = useState(initialName);
if (initialName !== lastSeenInitial) {
  setLastSeenInitial(initialName);
  setName(initialName);
}
```

This avoids `useEffect(() => setName(initialName), [initialName])` which trips React 19's set-state-in-effect rule.

**Title input attributes** (inline-title.tsx lines 64-83) — autoFocus, blur-to-commit, Enter blurs, Escape reverts:
```typescript
<input
  data-testid="inline-title"
  data-state="editing"
  autoFocus
  value={name}
  onChange={(e) => setName(e.target.value)}
  onBlur={commit}
  onKeyDown={(e) => {
    if (e.key === "Enter") {
      (e.currentTarget as HTMLInputElement).blur();
    } else if (e.key === "Escape") {
      setName(initialName);
      setEditing(false);
    }
  }}
  placeholder="Untitled walkthrough"
  disabled={pending}
  className="..."
/>
```

For Phase 3 popup title, change `placeholder` to `Untitled node` (UI-SPEC) and pre-fill on freshly-placed pin with `Node N` per D-04 — also wrap with localStorage draft persistence per Pattern 7 below.

---

### `pin-layer/audio-attach-modal.tsx` and `pin-layer/smart-delete-dialog.tsx` (modal component)

**Analog:** `apps/web/src/components/viewer/share-modal.tsx` + `share-modal-behavior.ts` + `share-modal-styles.ts`

**`<dialog>` + showModal lifecycle** (share-modal.tsx lines 22-35, 57-72):
```typescript
const dialogRef = useRef<HTMLDialogElement>(null);

useEffect(() => {
  const dialog = dialogRef.current;
  if (!dialog) return;
  if (open && !dialog.open) {
    dialog.showModal();
  } else if (!open && dialog.open) {
    dialog.close();
  }
}, [open]);

return (
  <dialog
    ref={dialogRef}
    data-testid="share-modal"
    onClose={onClose}
    onCancel={(e) => e.preventDefault()}        // for confirm dialog: keep this so Esc closes-as-cancel
    onClick={(e) => {
      if (
        e.target === e.currentTarget &&
        isClickOutsideDialog(e.currentTarget.getBoundingClientRect(), e)
      ) {
        onClose();
      }
    }}
    className={SHARE_MODAL_CLASS}
  >
    {/* ... */}
  </dialog>
);
```

**Test-able pure click-outside check** (share-modal-behavior.ts lines 1-13):
```typescript
type DialogBounds = Pick<DOMRect, "left" | "right" | "top" | "bottom">;

export function isClickOutsideDialog(
  bounds: DialogBounds,
  point: { clientX: number; clientY: number },
) {
  return (
    point.clientX < bounds.left ||
    point.clientX > bounds.right ||
    point.clientY < bounds.top ||
    point.clientY > bounds.bottom
  );
}
```

Phase 3 confirm dialog (smart-delete) MUST disable backdrop-click close per UI-SPEC ("destructive confirmation requires explicit action"). Adapt: omit the `onClick` handler entirely, OR call `onClose` only on the explicit "Keep pin" button click. `onCancel: e.preventDefault()` → keep so Esc maps to cancel ("Keep pin").

**Style constant export** (share-modal-styles.ts line 1-2):
```typescript
export const SHARE_MODAL_CLASS =
  "fixed left-1/2 top-1/2 w-[480px] max-w-[90vw] -translate-x-1/2 -translate-y-1/2 rounded-lg border border-[var(--border-1)] bg-[var(--bg-chrome)] p-6 text-[var(--text-primary)] backdrop:bg-[rgba(15,17,21,0.85)] backdrop:backdrop-blur-md";
```

For Phase 3 (light surface) — change `bg-[var(--bg-chrome)]` → `bg-[var(--surface-card)]`, `text-[var(--text-primary)]` → `text-[var(--text-on-surface)]`, `border-[var(--border-1)]` → `border-[var(--divider-on-surface)]`. Width: 360px per UI-SPEC.

**Dialog body section pattern** (share-modal.tsx lines 73-108) — title row + section eyebrow + form action / button:
```typescript
<div className="flex items-start justify-between gap-3">
  <h2 className="text-[15px] font-semibold">Share walkthrough</h2>
  <button type="button" onClick={onClose} aria-label="Close share dialog" className="...">×</button>
</div>

<section className="mt-5">
  <h3 className="text-[12px] uppercase tracking-[0.5px] text-[var(--text-muted)]">
    Invite by email
  </h3>
  <form action={inviteViewerAction} className="mt-2 flex items-center gap-2">
    <input type="hidden" name="walkthroughId" value={walkthroughId} />
    <input name="inviteeEmail" type="email" required placeholder="name@example.com" className="..." />
    <button type="submit" className="rounded-md bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold text-white">
      Send invite
    </button>
  </form>
</section>
```

For audio-attach-modal: three section cards stacked (record / upload / link-master). Title text per UI-SPEC (`Add audio`). Greyed link-master card uses `aria-disabled="true"` + `cursor: not-allowed` + 50% opacity per UI-SPEC.

---

### `pin-layer/pin-drag.ts` and `pin-layer/popup-drag.ts` (Pointer Events drag hook)

**Analog:** `apps/web/src/components/viewer/use-pan-drag.ts`

**Hook signature contract** (use-pan-drag.ts lines 28-32):
```typescript
export function usePanDrag(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  onPan: (dx: number, dy: number) => void,
): void {
```

Phase 3 `usePinDrag` follows the same shape (RESEARCH.md Pattern 3 lines 480-485) — `(pinRef, pinId, enabled, handlers)`. Same `enabled` flag idiom — early-return inside the `useEffect` if disabled.

**Skip on interactive children** (use-pan-drag.ts lines 46-55) — applies to popup-drag (don't drag when clicking title `<input>` or icon `<button>`):
```typescript
const target = e.target as Element | null;
if (
  target &&
  target.closest(
    "button, input, a, textarea, select, [data-no-pan]",
  )
) {
  return;
}
```

For pin-drag: pin element should set `data-no-pan` so the parent `usePanDrag` (still attached to the viewport) does NOT also fire. Phase 3 lesson #5 reinforces this: `<PinLayer>` lives inside the zoom layer and pin clicks must `e.stopPropagation()` on `pointerdown`.

**Mousedown → window listeners pattern** (use-pan-drag.ts lines 43-82):
```typescript
function onMouseDown(e: MouseEvent) {
  if (e.button !== 0) return;
  // skip-on-interactive (above)
  active = true;
  lastX = e.clientX;
  lastY = e.clientY;
  prevBodyCursor = document.body.style.cursor;
  document.body.style.cursor = "grabbing";
  window.addEventListener("mousemove", onMouseMove);
  window.addEventListener("mouseup", onMouseUp);
}

function onMouseMove(e: MouseEvent) {
  if (!active) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  onPan(dx, dy);
}

function onMouseUp() {
  if (!active) return;
  active = false;
  document.body.style.cursor = prevBodyCursor;
  window.removeEventListener("mousemove", onMouseMove);
  window.removeEventListener("mouseup", onMouseUp);
}

el.addEventListener("mousedown", onMouseDown);
return () => {
  el.removeEventListener("mousedown", onMouseDown);
  window.removeEventListener("mousemove", onMouseMove);
  window.removeEventListener("mouseup", onMouseUp);
  if (active) document.body.style.cursor = prevBodyCursor;
};
```

Phase 3 swap: `MouseEvent` → `PointerEvent` + `setPointerCapture(e.pointerId)` (RESEARCH.md Pattern 3). Same window-listener attach/detach lifecycle, same enabled-flag gating, same effect-cleanup pattern.

---

### `pin-layer/pin-coords.ts` (pure utility — coordinate math + page-key parsing)

**Analog:** `share-modal-behavior.ts` (pure-fn module, no React imports, vitest-testable)
**Math source:** `packages/shared/src/coords.ts` — `toCanonical`, `fromCanonical`, `PageRotation`, `PageRect`

**Imports pattern:**
```typescript
import { toCanonical, fromCanonical, type PageRotation } from "@walkthrough/shared";
```

**Module purity rule** (per `coords.ts` line 3): pin-coords.ts MUST stay pure-TS — no React, no Tailwind, no DOM mutation. It MAY read DOM via `document.querySelector` if it accepts a DOM ref as input — but no JSX or hooks.

**`data-page-key` lookup pattern** (asset-canvas.tsx line 95, pdf-renderer.tsx line 530):
- Image / HEIC pages: wrapper has `data-page-key="${floorId}:0"`.
- PDF pages: each page wrapper has `data-page-key="${floorId}:${pageIndex}"`.

```typescript
// pin-coords.ts — DOM hit-test for tap-to-place (RESEARCH.md Pattern 1)
const hit = document.elementFromPoint(clientX, clientY);
const wrapper = hit?.closest<HTMLElement>("[data-page-key]");
if (!wrapper) return null;
const [floorId, pageIdxStr] = wrapper.dataset.pageKey!.split(":");
```

For `pinScreenPosition` (the render side), prefer the percent-of-page approach from RESEARCH.md Pattern 1 lines 405 (`style.left = ${xPct*100}% ; style.top = ${yPct*100}%` inside a `position:relative` overlay that exactly overlays the page wrapper). This sidesteps zoom-transform math entirely.

---

### `pin-layer/pin-state.ts` (`useReducer` for pin/popup/sidebar/drawer state)

**Analog:** `apps/web/src/components/viewer/walkthrough-viewer.tsx` (carries all the parent-state for the viewer; Phase 3 lifts pin/popup state into a sibling reducer instead of expanding walkthrough-viewer further)

**State surface** (RESEARCH.md "REACT STATE in <PinLayer>" diagram lines 265-273):
```typescript
type PinLayerState = {
  selectedPinId: string | null;
  openPopupIds: Set<string>;
  sidebarPinId: string | null;
  drawerOpen: boolean;
  activeTool: ToolId;                // lifted from WalkthroughViewer
  pendingMutations: Map<string, OptimisticPatch>;
};
```

**Reducer dispatch pattern** is novel for this codebase but the actions enum should mirror the locked decisions:
- `PIN_SELECTED` (D-01)
- `PIN_DESELECTED` (D-23 empty-canvas click)
- `POPUP_OPENED { pinId, multi }` (D-01 / D-16)
- `POPUP_CLOSED { pinId }`
- `SIDEBAR_OPENED { pinId }` (D-18 — also closes drawer per D-35)
- `SIDEBAR_CLOSED` (D-21)
- `DRAWER_TOGGLED` (D-35 — also closes sidebar)
- `TOOL_CHANGED { tool }`

**Mutex enforcement** lives in the reducer (D-35): `SIDEBAR_OPENED` always sets `drawerOpen: false`; `DRAWER_TOGGLED` always sets `sidebarPinId: null`.

---

### `pin-layer/pin-hover-tooltip.tsx` (300ms-delay tooltip)

**Analog:** `apps/web/src/components/viewer/saved-indicator.tsx` (timer-based render; React 19 purity rule)

**Timer lifecycle pattern** (saved-indicator.tsx lines 41-48):
```typescript
useEffect(() => {
  if (savedAt === null) return;
  const t = setInterval(() => setNow(Date.now()), 30_000);
  return () => clearInterval(t);
}, [savedAt]);
```

For hover tooltip: `setTimeout(() => setShow(true), 300)` on `onPointerEnter`; `clearTimeout` on `onPointerLeave`. Suppress when popup for this pin is open OR pin is dragging (D-39).

**React 19 purity rule** (saved-indicator.tsx lines 18-39) — never call `Date.now()` during render. For tooltip: state holds `show: boolean`; the timer flips it. No render-time clock reads.

---

### `pin-layer/tiptap-editor.tsx` (rich-text component)

**Analog:** `apps/web/src/components/viewer/inline-title.tsx` (controlled input + auto-save + Server Action)
**Stack source:** RESEARCH.md Pattern 5 lines 588-651

**Hook usage (mandatory `immediatelyRender: false`)** — see RESEARCH.md Pattern 5 line 619.

**Debounced auto-save wrapping** mirrors `inline-title.tsx`'s `useTransition` + `commit()` pattern:
```typescript
// On every editor onUpdate → write draft to localStorage immediately
// Debounce ~750ms then call upsertNodeNotesAction / upsertWalkthroughNotesAction.
// On result.ok → clearDraft + dispatch CustomEvent.
```

The popup and sidebar both render `<TipTapEditor>` for the SAME nodeId. Per Pitfall 10 (RESEARCH.md line 864-867), notes content state must be hoisted into `<PinLayer>` so editor instances stay in sync. Use the `useEffect(() => editor.commands.setContent(incoming), [content])` sync from RESEARCH.md Pattern 5 lines 633-640.

---

### `pin-layer/tiptap-toolbar.tsx` (icon-button row)

**Analog:** `apps/web/src/components/viewer/viewer-toolbar.tsx`

**Toolbar wrapper + button pattern** (viewer-toolbar.tsx lines 217-246):
```typescript
return (
  <div
    data-testid="viewer-toolbar"
    className="absolute left-4 top-4 z-20 flex flex-col gap-1 rounded-lg border border-[var(--border-2)] bg-[var(--bg-chrome)] p-1 shadow-lg"
  >
    {VIEWER_TOOLS.map((tool) => {
      const isActive = tool.id === activeTool;
      return (
        <button
          key={tool.id}
          type="button"
          onClick={() => onToolChange(tool.id)}
          data-tool={tool.id}
          data-active={isActive}
          aria-label={tool.ariaLabel}
          title={tool.label}
          className={`flex h-10 w-10 items-center justify-center rounded-md transition-colors ${
            isActive
              ? "bg-[var(--accent)] text-white"
              : "text-[var(--text-secondary)] hover:bg-[var(--bg-elev-2)]"
          }`}
        >
          <ViewerToolIcon icon={tool.icon} />
        </button>
      );
    })}
  </div>
);
```

For TipTap toolbar: same `<button>` shape + `data-active` on the editor's `isActive("bold")` etc. Two density variants (compact 3 buttons in popup, full 9 in sidebar/drawer per UI-SPEC). Active state: `bg-[var(--accent)] text-white` (UI-SPEC §"Accent reserved for" #16). Light surface so hover should be `hover:bg-[var(--surface-hover-strong)]` not the dark variant.

**Tool definition table pattern** (viewer-toolbar.tsx lines 14-73) — declare tools as a typed array with `id`, `icon`, `label`, `ariaLabel`. TipTap toolbar should follow the same shape so `viewer-toolbar.test.ts`-style contract tests can assert "the popup compact toolbar = `[bold, italic, bullet]`".

---

### `pin-layer/pin-sidebar.tsx` and `pin-layer/notes-drawer.tsx` (slide-in `<aside>`)

**Analog:** `apps/web/src/components/viewer/floor-rail.tsx` (the only existing `<aside>` panel in the viewer)

**Container pattern** (floor-rail.tsx lines 84-130):
```typescript
return (
  <aside
    data-testid="floor-rail"
    className="w-[200px] shrink-0 border-r border-[var(--border-1)] bg-[var(--bg-chrome)] py-4 overflow-y-auto"
  >
    <h2 className="px-4 text-[12px] font-semibold uppercase tracking-[0.5px] text-[var(--text-muted)]">
      Floors                                {/* ← D-40: rename to "Sheets" */}
    </h2>
    <ul className="mt-3 space-y-1 px-2">
      {/* items */}
    </ul>
  </aside>
);
```

For Phase 3 sidebar (380px) and drawer (360px), replace:
- `bg-[var(--bg-chrome)]` → `bg-[var(--surface-card)]` (light surface, UI-SPEC §Color)
- `text-[var(--text-muted)]` → `text-[var(--text-on-surface-muted)]`
- `border-r` → `border-l border-[var(--divider-on-surface)]` (right-edge slide-in)

**Slide-from-right CSS** (UI-SPEC: `transition: transform 0.25s ease`) — mount the `<aside>` at fixed right:0 with conditional `translate-x-full` (closed) vs `translate-x-0` (open).

---

### `pin-layer/pin-overlay.tsx` (per-page absolute overlay capturing pointerup)

**Analog:** `apps/web/src/components/viewer/walkthrough-viewer.tsx` lines 970-1003 — the zoom-layer mount-point (Phase 3 mounts `<PinLayer>` here)

**Mount point** (walkthrough-viewer.tsx lines 970-1003):
```typescript
<div
  ref={zoomLayerRef}
  style={{
    position: "absolute",
    top: 0,
    left: 0,
    transform: `translate(${transform.tx}px, ${transform.ty}px) scale(${transform.scale})`,
    transformOrigin: "0 0",
    willChange: "transform",
  }}
>
  <div className="flex flex-col items-center gap-6">
    {initialData.floors.map((floor) => {
      // ... AssetCanvas render
      return (
        <AssetCanvas key={floor.id} ... />
      );
    })}
  </div>
</div>
```

`<PinLayer>` mounts as a sibling to (or inside) `AssetCanvas` so it inherits the zoom transform (RESEARCH.md Pitfall 2). Per RESEARCH.md Pattern 1 line 405, position pins as `left: ${xPct*100}%, top: ${yPct*100}%` inside a `position:relative` overlay that exactly overlays the page wrapper.

**`pointerup` to place pin** (RESEARCH.md Common Operation 1 lines 880-928):
```typescript
function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
  if (activeTool !== "place-node") return;
  if (e.button !== 0) return;
  // D-07: skip if landing on existing pin
  const pinHit = (e.target as Element).closest("[data-pin-id]");
  if (pinHit) {
    const pinId = pinHit.getAttribute("data-pin-id")!;
    handleDoubleClickOnExistingPin(pinId);
    return;
  }
  const coord = tapToCanonical(e.clientX, e.clientY, zoomLayer);
  if (!coord) return;
  startTransition(async () => {
    const result = await createNodeAction({ walkthroughId, ...coord });
    if (result.ok) dispatch({ type: "PIN_CREATED_OPEN_POPUP", nodeId: result.node.id });
  });
}
```

---

### `apps/web/src/app/actions.ts` (NEW Server Actions per D-47)

**Analog:** Existing `renameWalkthroughAction` (lines 524-566) — the cleanest discriminated-union model in the file.

**File-header convention** (actions.ts line 1):
```typescript
"use server";
```

Top of file. All exports in the file are server actions — Phase 3 ADDITIONS slot in beneath the existing exports. Maintain the section split:
- "FORM-DRIVEN ACTIONS" (lines 14-206) — legacy `formData` actions that call `redirect()`. Phase 3 adds NONE of these.
- "CLIENT-ORCHESTRATOR-DRIVEN ACTIONS" (lines 208-…) — return `{ ok, reason }`. **Phase 3 adds all 9 actions here.**

**Discriminated-union result shape** (actions.ts lines 26-51):
```typescript
export type RenameWalkthroughResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };
```

Phase 3 mirrors with:
```typescript
export type CreateNodeResult =
  | { ok: true; node: { id: string; title: string; pageIndex: number; xPct: number; yPct: number } }
  | { ok: false; reason: string };

export type UpdateNodeResult =
  | { ok: true; updatedAt: string }
  | { ok: false; reason: string };
// ... similarly for the other 7 actions per D-47
```

**Server-action body template** (actions.ts lines 524-566 for `renameWalkthroughAction`):
```typescript
export async function renameWalkthroughAction(input: {
  walkthroughId: string;
  name: string;
}): Promise<RenameWalkthroughResult> {
  const user = await requireUser();
  const supabase = await createClient();

  // 1. Input validation (return ok:false on bad input — never throw to client)
  const trimmed = input.name.trim();
  if (!trimmed) {
    return { ok: false, reason: "Name cannot be blank." };
  }
  if (trimmed.length > 200) {
    return { ok: false, reason: "Name is too long (max 200 chars)." };
  }
  if (/[\x00-\x1f]/.test(trimmed)) {
    return { ok: false, reason: "Name contains invalid characters." };
  }

  // 2. Mutate via supabase client (already auth'd via @supabase/ssr)
  const { data, error } = await supabase
    .from("walkthroughs")
    .update({ name: trimmed })
    .eq("id", input.walkthroughId)
    .eq("owner_id", user.id)        // ← always re-filter by owner — RLS belt-and-suspenders
    .select("updated_at")
    .single();

  if (error || !data) {
    return { ok: false, reason: error?.message ?? "Save failed." };
  }

  // 3. Revalidate paths so RSC re-fetches on next nav
  revalidatePath("/");
  revalidatePath(`/walkthroughs/${input.walkthroughId}`);
  return { ok: true, updatedAt: data.updated_at };
}
```

Phase 3 actions follow this template verbatim. `revalidatePath` paths:
- `createNodeAction` / `updateNodeAction` / `deleteNodeAction` / `attach*Action` / `delete*Action` → `revalidatePath('/walkthroughs/${input.walkthroughId}')`
- Per-pin notes / drawer notes → same.

**Auth + Supabase client** (actions.ts lines 1-12, every action's first two lines):
```typescript
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

const user = await requireUser();           // throws redirect to /auth if no session
const supabase = await createClient();
```

`requireUser()` (auth.ts lines 25-33):
```typescript
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/auth");
  }
  return user;
}
```

**Anti-pattern reminder** (RESEARCH.md "Anti-Patterns" line 768) — NEVER call `redirect()` mid-action in client-orchestrator paths. CONC-01 was the lesson. Phase 3 actions return `{ ok: false, reason }` and let the client handle errors (e.g., toast / inline banner / restore localStorage draft).

**Multi-step rollback pattern** (actions.ts lines 266-381 from `createSignedUploadUrlAction`) — for `deleteNodeAction` cascading to `note_blocks` + `media_assets` + `audio_ranges`, use the existing pattern: insert/delete in dependency order, log + roll back on failure. Note: the `nodes` FK schema lines 145-219 already does ON DELETE CASCADE for `notes.node_id`, `media_assets.node_id`, `audio_ranges.node_id`, so a single `delete from nodes` is enough at the SQL level. The action just needs to ALSO delete Storage objects (matches the deleteWalkthroughsAction pattern at actions.ts lines 579+ for Storage cleanup).

**`createNodeAction` walkthrough-wide counter** — RESEARCH.md Common Operation 2 lines 930-984 recommends a Postgres RPC `create_node_with_auto_name` for atomicity. This requires a small migration (function definition) — schema waiver point per CONTEXT.md DO NOT CHANGE list. Surface to user during planning. Alternative: do `select count + insert` in two-statement sequence and accept the tiny race window per A2 in RESEARCH.md.

---

### `apps/web/src/lib/walkthroughs.ts` (extend `getWalkthroughDetails`)

**Analog:** `walkthroughs.ts` lines 149-282 — the existing parallel-Promise.all data fetcher.

**Parallel query pattern** (walkthroughs.ts lines 149-196):
```typescript
const [
  { data: floors, error: floorsErr },
  { data: shares, error: sharesErr },
  { data: nodes, error: nodesErr },
  { data: mediaAssets, error: mediaErr },
  { data: notes, error: notesErr },
  { data: audioRecordings, error: audioErr },
] = await Promise.all([
  supabase.from("floors").select("...").eq("walkthrough_id", walkthroughId).is("deleted_at", null).order("level_index"),
  supabase.from("walkthrough_shares").select("...").eq("walkthrough_id", walkthroughId).order("created_at"),
  supabase.from("nodes").select("id,floor_id,title,x,y,updated_at").eq("walkthrough_id", walkthroughId).is("deleted_at", null).order("updated_at", { ascending: false }),
  supabase.from("media_assets").select("id,kind,node_id,captured_at_ms,storage_path").eq("walkthrough_id", walkthroughId).is("deleted_at", null).order("captured_at_ms", { ascending: false }),
  supabase.from("notes").select("id,node_id,input_kind,text").eq("walkthrough_id", walkthroughId).is("deleted_at", null).order("updated_at", { ascending: false }),
  supabase.from("audio_recordings").select("id,duration_ms,storage_path,started_at,ended_at").eq("walkthrough_id", walkthroughId).is("deleted_at", null).order("started_at", { ascending: false }),
]);
```

Phase 3 changes to this block:
1. **Nodes select**: add `page_index, x_pct, y_pct` to the column list (after migration), drop `x, y` (or alias them transitionally — planner's call).
2. **Notes select**: extend to include `walkthrough_id` so the data layer can split per-pin notes (`node_id IS NOT NULL`) from walkthrough notes (`node_id IS NULL AND floor_id IS NULL`) on the client.
3. **Media assets select**: extend `kind` filter or extend column list if `kind='audio'` is added (schema waiver per Open Question #2).
4. **Signed URLs** for media items per node: extend the `signedAssetUrl` pattern (walkthroughs.ts lines 285-292) to a parallel `Promise.all` over `mediaAssets`.

**Error handling pattern** (walkthroughs.ts lines 8-20, 198-237) — `pgrErrorFields` extracts non-enumerable PostgREST error fields. Phase 3 keeps using this for any new error logging. Don't `JSON.stringify` Supabase errors directly.

**Type record pattern** (walkthroughs.ts lines 22-96) — extend `NoteRecord` to surface `walkthroughId` field (already in DB; not currently in the `select`). Add a new `nodeMedia: MediaRecord[]` aggregation if planner wants pre-grouped per-pin media for the popup carousel.

---

### `apps/web/src/lib/pin-media.ts` and `pin-audio.ts` (per-pin upload pipelines)

**Analog:** `apps/web/src/lib/upload-flow.ts`

**Pre-upload validation + signed-URL + XHR + register pattern** (upload-flow.ts lines 49-162):
```typescript
export async function uploadAndCreateWalkthrough({
  file,
  onProgress,
}: {
  file: File;
  onProgress: (p: UploadProgress) => void;
}): Promise<UploadResult> {
  // 1. Pre-upload validation (extension, size, magic-byte SVG sniff)
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!SUPPORTED_EXTENSIONS.includes(ext)) { return { ok: false, reason: "...", code: "unsupported_format" }; }
  if (file.size <= 0) { return { ok: false, reason: "Empty file", code: "empty" }; }
  if (file.size > MAX_BYTES) { return { ok: false, reason: "File too large — 100 MB max.", code: "too_large" }; }

  // 2. Server Action prep — returns signed URL + DB row IDs
  const prep = await createSignedUploadUrlAction({ fileName, fileSize, fileType });
  if (!prep.ok) { return { ok: false, reason: prep.reason, code: "server" }; }

  // 3. Browser XHR PUT to Storage with progress callback
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", prep.uploadUrl, true);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress({
          percent: Math.round((e.loaded / e.total) * 100),
          bytesUploaded: e.loaded,
          bytesTotal: e.total,
        });
      }
    };
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed: ${xhr.status}`));
    xhr.onerror = () => reject(new Error("Upload failed — check your connection."));
    xhr.send(file);
  });

  // 4. Server Action register — sets DB row to "complete" state
  const finalize = await registerFloorAssetAction({ walkthroughId, floorId, assetId });
  if (!finalize.ok) { return { ok: false, reason: "...", code: "server" }; }

  return { ok: true, walkthroughId, floorId };
}
```

Phase 3 `uploadPinMedia` (pin-media.ts) and `uploadPinAudio` (pin-audio.ts) follow this exact 4-step pattern:
1. Pre-validate (image/video for media; mp3/wav/webm for audio; 100MB cap).
2. Call `createSignedUploadUrlForPinMediaAction({ nodeId, fileName, fileSize, fileType })` → returns `mediaAssetId` + signed URL.
3. XHR PUT with progress.
4. Call `attachMediaAction({ nodeId, mediaAssetId })` to mark it visible.

For audio "Record now" path: input is a `Blob` from MediaRecorder (RESEARCH.md Common Operation 3 lines 988-1029) instead of a `File`. Adapt step 1 (skip extension check; check Blob.size) and step 3 (`xhr.send(blob)`).

**Storage path convention** (D-49): `walkthroughs/{walkthroughId}/nodes/{nodeId}/media/{mediaAssetId}.{ext}` and `…/audio/{audioId}.{ext}`. The Server Action computes this server-side via the existing `walkthroughStoragePath` helper from `@walkthrough/shared` (called from `floor-assets.ts` line 33 — extend or sibling-add).

---

### `pin-layer/pin-layer.test.ts` (vitest contract test)

**Analog:** `apps/web/src/components/viewer/viewer-toolbar.test.ts` (no DOM, asserts pure-fn / constant outputs)

**Test file shape** (viewer-toolbar.test.ts lines 1-65):
```typescript
import { describe, expect, it } from "vitest";
import { isClickOutsideDialog } from "./share-modal-behavior";
import { SHARE_MODAL_CLASS } from "./share-modal-styles";
import { VIEWER_TOOLS } from "./viewer-toolbar";
// ...

describe("viewer toolbar icon contract", () => {
  it("uses the approved tool order and icons", () => {
    expect(VIEWER_TOOLS.map((tool) => [tool.id, tool.label, tool.icon])).toEqual([
      ["select", "Select", "select-option-1"],
      // ...
    ]);
  });

  it("centers the share modal over the blurred viewer", () => {
    expect(SHARE_MODAL_CLASS).toContain("fixed");
    expect(SHARE_MODAL_CLASS).toContain("left-1/2");
    // ...
  });

  it("only treats clicks outside the share modal box as backdrop clicks", () => {
    const bounds = { left: 100, right: 500, top: 100, bottom: 400 };
    expect(isClickOutsideDialog(bounds, { clientX: 120, clientY: 120 })).toBe(false);
    expect(isClickOutsideDialog(bounds, { clientX: 90, clientY: 250 })).toBe(true);
  });
});
```

Phase 3 contract tests should cover:
- localStorage key shape: `draftKey.node(wId, nId, "title")` returns `walkthrough:wId:node:nId:title` etc.
- Reducer transitions: `SIDEBAR_OPENED` clears `drawerOpen` (D-35 mutex).
- TipTap toolbar density variants: compact = 3 buttons, full = 9 buttons.
- Carousel pagination string formatter: `2 / 5`.
- Confirm-dialog copy: exact verbatim "Deleting this pin will delete any and all content linked to it." (UI-SPEC §Confirm dialog).
- Drag-radius clamp behavior in popup-behavior.ts.

**Vitest mock pattern for actions** (upload-flow.test.ts lines 3-12):
```typescript
vi.mock("@/app/actions", () => ({
  createSignedUploadUrlAction: vi.fn(),
  registerFloorAssetAction: vi.fn(),
}));
```

Phase 3 tests that exercise the upload pipeline mock `attachMediaAction` etc. similarly.

---

## Shared Patterns

### Pattern A — Cross-component CustomEvent broadcast for save state

**Source:** `apps/web/src/components/viewer/inline-title.tsx` lines 55-59
**Apply to:** All Phase 3 mutations (popup title, pin notes, drawer notes, pin drag, pin delete)

```typescript
window.dispatchEvent(
  new CustomEvent("walkthrough.renamed", {
    detail: { walkthroughId, name: next },
  }),
);
```

Phase 3 adds new event names listed in RESEARCH.md "Pattern 9" line 754. The `saved-indicator.tsx` (saved-indicator.tsx lines 41-48) listens via setInterval on `savedAt` prop today; Phase 3 either continues prop-drilling or switches to event-listening (planner picks).

### Pattern B — Discriminated-union Server Action result

**Source:** `apps/web/src/app/actions.ts` lines 26-51, every action body
**Apply to:** All 9 new Phase 3 Server Actions

```typescript
export type FooResult =
  | { ok: true; <success-fields> }
  | { ok: false; reason: string };
```

Never throw to client; never call `redirect()` from client-orchestrator actions. Always re-filter mutations by `owner_id = user.id` for RLS belt-and-suspenders.

### Pattern C — Authentication + Supabase client init

**Source:** `apps/web/src/lib/auth.ts` lines 25-33 + every action header
**Apply to:** All 9 new Phase 3 Server Actions

```typescript
"use server";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

export async function fooAction(input: …) {
  const user = await requireUser();           // redirects to /auth if no session
  const supabase = await createClient();
  // ... mutation
}
```

Do NOT introduce a separate Supabase client (D-43 mandate, CONVENTIONS.md echoes).

### Pattern D — Skip-on-interactive in pointer event handlers

**Source:** `apps/web/src/components/viewer/use-pan-drag.ts` lines 46-55
**Apply to:** popup-drag.ts, pin-drag.ts (both must skip when target is `<input>` / `<button>` inside the popup head)

```typescript
const target = e.target as Element | null;
if (
  target &&
  target.closest("button, input, a, textarea, select, [data-no-pan]")
) {
  return;
}
```

For pin overlay: also `e.stopPropagation()` so canvas-pan and pin-place don't fight. Pin element should set `data-no-pan` so the parent `usePanDrag` (still attached to the viewport) defers.

### Pattern E — `data-page-key` lookup for page-relative coordinates

**Source:** `pdf-renderer.tsx:530`, `asset-canvas.tsx:95` (both set `data-page-key="${floorId}:${pageIndex}"`)
**Apply to:** pin-coords.ts (tap-to-place), pin-overlay.tsx (which page wrapper to mount inside)

Phase 2 lesson #6 (load-bearing). The pin layer queries DOM via `closest("[data-page-key]")` — never reads the zoom-layer transform directly.

### Pattern F — React 19 idiomatic prop-sync without `useEffect`

**Source:** `inline-title.tsx` lines 24-32, `saved-indicator.tsx` lines 33-39
**Apply to:** TipTap editor sync (popup ↔ sidebar share notes), title input sync, any state that mirrors a prop

```typescript
const [lastSeenInitial, setLastSeenInitial] = useState(initialName);
if (initialName !== lastSeenInitial) {
  setLastSeenInitial(initialName);
  setName(initialName);
}
```

Avoids the `react-hooks/set-state-in-effect` rule that fails CI on `useEffect(() => setState(prop), [prop])`.

### Pattern G — `useTransition` for non-blocking Server Action calls

**Source:** `inline-title.tsx` line 22, `share-modal.tsx` lines 24, 38
**Apply to:** Every Server Action call from a click handler

```typescript
const [pending, startTransition] = useTransition();
function commit() {
  startTransition(async () => {
    const result = await someAction(input);
    if (result.ok) { /* ... */ } else { /* ... */ }
  });
}
```

`pending` lights up a busy state on the action button (e.g., `disabled={pending}` on the title input).

### Pattern H — File `.test.ts` colocation + vitest mock idiom

**Source:** `viewer-toolbar.test.ts`, `upload-flow.test.ts`
**Apply to:** `pin-layer.test.ts`

Test file sits next to the module it tests; imports relative siblings; `vi.mock("@/app/actions", () => ({ ... }))` for any Server Action dependencies.

---

## No Analog Found

Files with no close match in the codebase (planner should use RESEARCH.md patterns instead):

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `pin-layer/pin-draft-persistence.ts` | localStorage helper | file-I/O (browser) | Phase 2 used `tab-state` localStorage but no shared key-namespace utility exists. Planner uses RESEARCH.md Pattern 7 (lines 683-715) verbatim. |
| `pin-layer/audio-recorder.ts` | MediaRecorder wrapper | streaming (browser API) | No existing browser-API-wrapper module; planner uses RESEARCH.md Common Operation 3 (lines 986-1029). |
| `pin-layer/popup.tsx` (Floating UI portion) | Floating UI consumer | event-driven | Floating UI is brand-new in Phase 3. Planner uses RESEARCH.md Pattern 2 (lines 414-460). |
| `pin-layer/tiptap-editor.tsx` (TipTap integration) | TipTap consumer | request-response | TipTap is brand-new in Phase 3. Planner uses RESEARCH.md Pattern 5 (lines 590-651) — **ALWAYS pass `immediatelyRender: false` per Pitfall 1**. |
| `supabase/migrations/<ts>_phase3_node_coord_shape_and_audio_kind.sql` (provisional) | schema migration | DDL | One Phase 2 migration (`extend_floor_assets_format_heic.sql`) demonstrates the format, but Phase 3's migration is much larger if approved. **NEEDS WAIVER per CONTEXT.md DO NOT CHANGE list.** |

---

## Open Pattern Decisions for Planner

These are pattern-level decisions the planner must make (the analog exists for both paths; pick one):

1. **Notes table reuse vs new table** — D-32 / D-33 store both per-pin and per-walkthrough notes in the existing `public.notes` table (not a new `note_blocks` table). Confirm this is what CONTEXT.md means when it says "note_blocks rows" — the schema migration on line 141-155 names the table `notes`. Planner should treat `note_blocks` and `notes` as the same table (Phase 1 may have used different terminology).

2. **Walkthrough-wide pin counter** — RPC stored procedure (atomic; needs migration waiver) vs `select count + insert` two-statement (tiny race; no migration). RESEARCH.md A2 / Pitfall 11 describe the tradeoff. Default per RESEARCH.md: RPC; surface as schema waiver.

3. **`nodes` coordinate columns** — keep legacy `x, y` and wrap (no migration) vs add `page_index, x_pct, y_pct` (one migration; matches Phase 1 D-01 contract). RESEARCH.md Open Question #1 / A3 describe the tradeoff. **Both paths need the planner to surface to user.**

4. **Per-pin audio storage** — extend `media_assets.kind` to `'photo' | 'video' | 'audio'` (one CHECK-constraint change) vs add a new `node_audio` table vs reuse `audio_recordings` (breaks the master-recording invariant). RESEARCH.md Open Question #2 / A8.

5. **`pin-layer/` subdirectory vs flat under `viewer/`** — RESEARCH.md recommends a subdirectory because 17 new files would clutter `viewer/`. Either way matches the existing `share-modal*` flat-three-file pattern.

---

## Metadata

**Analog search scope:**
- `apps/web/src/components/viewer/` — 17 files (Phase 2 viewer components)
- `apps/web/src/lib/` — 5 files (data layer, auth, upload pipeline, asset helpers)
- `apps/web/src/app/` — actions.ts (729 lines), auth/actions.ts, page.tsx
- `packages/shared/src/` — 16 files (locked contracts: coords, types, naming, storage, sync, audio, notes, outbox)
- `supabase/migrations/` — 4 SQL files (Phase 1 schema + Phase 2 format extension)

**Files scanned:** ~50 files, ~6,000 lines (full reads), ~12,000 lines (greps).

**Pattern extraction date:** 2026-04-27

**Confidence:** HIGH for every analog under `apps/web/src/components/viewer/` (the Phase 2 codebase is small and recent). MEDIUM for the new `pin-draft-persistence.ts` and `audio-recorder.ts` modules — no in-tree analog; planner relies on RESEARCH.md patterns.
