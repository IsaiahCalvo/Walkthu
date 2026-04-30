# Phase 03 Manual Verification Walk (run at Phase 03.5 close)

**Walk artifact for D-18** — re-verifies Phase 03's 17 outstanding manual UI checkpoints against the **fully assembled Phase 03.5 surface** (compact popup + restored sidebar + new TipTap editor + new toolbar + drawing canvas + block images + inline video).

This file is **NEW** at 03.5 close. The original `03-VERIFICATION.md` (Phase 03 close artifact) stays canonical and unchanged. This walk is the 03.5-close re-verification artifact.

---

## Walk Metadata

| Field | Value |
|-------|-------|
| **Date** | _TBD — fill in on walk start_ |
| **Walker** | _TBD — fill in (user)_ |
| **Dev server URL** | http://localhost:3000 |
| **Build commit SHA** | `b6a135d` (HEAD at walk-script authorship) |
| **Phase 03 ACs in scope** | 17 — #1–8, #9 (LIVE), #10 (LIVE), #11 (LIVE), #12–16, #18, #19 |
| **Phase 03 ACs SKIPPED** | #17, #20, #21 — already PASS via automated gates |
| **Surface state** | Phase 03.5 Plans 01–08 shipped; diagnostic seams still in place (D-19); Plan 10 strips after this walk passes |

### Per RESEARCH §G.7 — disposition update

ACs #9 / #10 / #11 are **LIVE** again because Plan 03.5-01 restored the per-node sidebar (D-21..D-25). They are NOT marked DEFERRED. Walk all three explicitly.

### Diagnostic seams in play (per `feedback_debug_when_asking_test.md`)

The walker should keep DevTools console open. Scoped log prefixes:

- `[pin:*]` — pin reducer + drag + click handling
- `[popup:*]` — popup open/close/stage/scale/portal/expand-to-sidebar
- `[diag:*]` — diagnostic envelope from `pin-overlay.tsx`
- `[notes:*]` — notes save / drawer save
- `[tiptap:*]` — TipTap editor mount / setContent
- `[sidebar:*]` — sidebar render + close (added by Plan 01)
- `[draw:*]` — drawing canvas bake (added by Plan 07)
- `[drawio:*]` — drawio extension load attempt (added by Plan 08)

**If any AC fails:** press **Ctrl+Shift+L** in DevTools to dump the in-memory log buffer; paste under "Diagnostic log dump" at the bottom of this file.

---

## Quick-Glance Walk Tracker

| # | AC | One-line | Result |
|---|-----|----------|--------|
| 1 | AC#1 | Place pin → compact popup at click ±2px (stage 2) | [ ] PASS  [ ] FAIL |
| 2 | AC#2 | Single-click pin → blue halo, no popup | [ ] PASS  [ ] FAIL |
| 3 | AC#3 | Double-click near edge → popup auto-flips | [ ] PASS  [ ] FAIL |
| 4 | AC#4 | Eraser on empty pin → silent delete | [ ] PASS  [ ] FAIL |
| 5 | AC#5 | Eraser on pin-with-content → confirm dialog | [ ] PASS  [ ] FAIL |
| 6 | AC#6 | Delete/Backspace on selected pin → smart-delete | [ ] PASS  [ ] FAIL |
| 7 | AC#7 | Drag pin → label + popup track + persist | [ ] PASS  [ ] FAIL |
| 8 | AC#8 | Shift+dblclick → multi-popup | [ ] PASS  [ ] FAIL |
| 9 | AC#9 (LIVE) | Sidebar open + dblclick another pin → popup auto-shifts | [ ] PASS  [ ] FAIL |
| 10 | AC#10 (LIVE) | Empty-canvas click → popups close; sidebar stays | [ ] PASS  [ ] FAIL |
| 11 | AC#11 (LIVE) | Sidebar↔drawer mutex (forward AND reverse) | [ ] PASS  [ ] FAIL |
| 12 | AC#12 | Add notes → TipTap editor focused; saves note_blocks row | [ ] PASS  [ ] FAIL |
| 13 | AC#13 | Add media via stage-2 icon row OR full-stage button | [ ] PASS  [ ] FAIL |
| 14 | AC#14 | Add audio modal — Link-master greyed | [ ] PASS  [ ] FAIL |
| 15 | AC#15 | Notes drawer with new toolbar; image button hidden | [ ] PASS  [ ] FAIL |
| 16 | AC#16 | Draft persistence: typed-but-unsaved restores | [ ] PASS  [ ] FAIL |
| 17 | AC#18 | Walkthrough-wide pin numbering (N+1 across sheets) | [ ] PASS  [ ] FAIL |
| 18 | AC#19 | Selected pin + empty-canvas click → halo clears, no popup | [ ] PASS  [ ] FAIL |

---

## AC #1 — Place pin produces popup at click ±2px

**Verbatim (from 03-CONTEXT.md line 289):**
> Given the place-node tool is active, when the user releases the mouse on an empty page area (mouseup), then a new pin appears at the exact tap coordinates (within ±2 px on a non-zoomed canvas), the popup auto-opens with title input focused and pre-filled with "Node N" (walkthrough-wide N), and the Add media / Add audio / Add notes buttons are visible.

**Updated for Phase 03.5:** popup opens in **stage 2 (compact-mid)** — the new mockup-B-stage-2 default (D-01). Title input is auto-focused with the auto-name fallback (D-02). The "Add media / Add audio / Add notes buttons" from Phase 03 are now realized as the **4-icon row** below the title (Notes / Audio / Media / Delete — D-03). Pin position math is unchanged from Phase 03.

**Steps:**
1. Open a walkthrough viewer in Chrome with DevTools console visible.
2. Activate the place-node tool from the toolbar.
3. Click an empty page area on a PDF/image sheet.
4. Verify: pin appears at click location within ±2px (use the page render as reference).
5. Verify: popup is in **stage 2** — `data-popup-stage="compact-mid"` on the popup root, width = 280px.
6. Verify: title input has focus and contains the auto-name (`Node N`).
7. Verify: 4-icon row visible below title — Notes (📝) / Audio (🎙) / Media (🖼) / Delete (🗑).
8. Click a different empty area to place a second pin → previous popup closes, new popup opens.
9. Shift+double-click a third pin (a previously-placed one) → both popups stay open (handled also in AC#8, but a quick smoke is fine here).

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[popup:stage]` (should log `compact-mid`), `[popup:icon-*]`, `[pin:created]`, `[pin:reducer]`, `[diag:place]`
**Observations:**

```
```

---

## AC #2 — Single-click pin → blue halo, no popup

**Verbatim:**
> Given any of the select / pan / place-node tools are active and a pin exists, when the user single-clicks the pin, then the pin gains a blue glow halo (selected state) and no popup opens.

**Updated for Phase 03.5:** Unchanged. Halo CSS class `PIN_HALO_SELECTED_CLASS` from Phase 03 is unmodified.

**Steps:**
1. With at least one pin on the canvas, switch to the **select** tool.
2. Single-click the pin (one click, do not drag).
3. Verify: blue glow halo appears around the pin circle.
4. Verify: NO popup opens.
5. Repeat with **pan** tool active → same outcome.
6. Repeat with **place-node** tool active → same outcome.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:click]`, `[pin:reducer]` (PIN_SELECTED action)
**Observations:**

```
```

---

## AC #3 — Double-click → popup opens via Floating UI auto-flip

**Verbatim:**
> Given any of the select / pan / place-node tools are active and a pin exists, when the user double-clicks the pin, then the popup opens anchored next to the pin via Floating UI (auto-flips at edges).

**Updated for Phase 03.5:** Popup width changes per stage (200px stage 1 / 280px stages 2 + 3 — Pitfall 7 mitigation locks 280 from stage 2 onward). Auto-flip and shift middlewares unchanged. Verify clip behavior with the smaller pill (stage 1 only triggers when both title is empty AND no content — rare on existing pins; primarily seen at AC#1 placement moment).

**Steps:**
1. Place a pin near the **right edge** of the visible canvas (within 50px of right edge).
2. Switch to select tool, double-click the pin.
3. Verify: popup opens to the **left** of the pin (auto-flipped) — does not get clipped by the viewport edge.
4. Repeat near the **left edge** → popup opens to the right.
5. Repeat near the **bottom edge** → popup flips above the pin.
6. Repeat near the **top edge** → popup flips below.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[popup:portal-root]`, `[popup:scale]`, `[popup:stage]`
**Observations:**

```
```

---

## AC #4 — Eraser on empty pin → silent delete

**Verbatim:**
> Given the eraser tool is active and a pin has no media / audio / notes content, when the user clicks the pin, then the pin deletes silently (no confirm) and disappears from the canvas immediately.

**Updated for Phase 03.5:** Unchanged. `hasAnyContent` predicate from Phase 03 is intact.

**Steps:**
1. Place a fresh pin (no notes, no media, no audio).
2. Switch to **eraser** tool.
3. Click the pin.
4. Verify: pin disappears immediately.
5. Verify: NO confirm dialog appears.
6. Verify: page reload preserves the deletion (server cascade ran).

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:reducer]` (PIN_DELETED), `[diag:erase]`
**Observations:**

```
```

---

## AC #5 — Eraser on pin-with-content → confirm dialog with verbatim copy

**Verbatim:**
> Given the eraser tool is active and a pin has any associated content, when the user clicks the pin, then a confirm dialog appears with the copy *"Deleting this pin will delete any and all content linked to it."* and only on confirm does the node + its note_blocks + media_assets + audio_ranges cascade-delete.

**Updated for Phase 03.5:** Unchanged. The Smart Delete dialog and BODY_COPY constant are untouched.

**Steps:**
1. Place a pin and add notes content (open popup → click Notes icon → type a sentence → blur to save).
2. Switch to **eraser** tool.
3. Click the pin.
4. Verify: confirm dialog appears with body copy verbatim — `"Deleting this pin will delete any and all content linked to it."`
5. Click outside the dialog (on the backdrop) → dialog stays open (non-dismissible).
6. Press **Escape** → dialog closes, pin remains.
7. Re-trigger eraser → press the **Delete** button in the dialog → pin disappears, content cascade-deletes.
8. Verify on reload: pin gone, notes/media/audio for that node also gone.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:reducer]` (DELETE_DIALOG_OPENED, PIN_DELETED), `[diag:erase]`
**Observations:**

```
```

---

## AC #6 — Delete/Backspace on selected pin → smart-delete

**Verbatim:**
> Given a pin is selected (single-clicked) and any pin-interaction tool is active, when the user presses Delete or Backspace, then the same smart-delete behavior runs (silent if empty; confirm if has content).

**Updated for Phase 03.5:** Unchanged.

**Steps:**
1. Place a fresh pin (no content). Single-click to select (blue halo).
2. Press **Delete** key → silent delete (no dialog).
3. Place another pin and add notes content. Single-click to select.
4. Press **Backspace** key → confirm dialog appears with same verbatim copy as AC#5.
5. Cancel and retry: press **Delete** key → same dialog.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:reducer]`, `[diag:keydown]`
**Observations:**

```
```

---

## AC #7 — Drag pin → label + popup track + persist via updateNodeAction

**Verbatim:**
> Given a pin is being dragged, when the user moves the pointer, then the pin's position, label, and any open popup track the cursor continuously without lag, and on mouseup the new `(xPct, yPct, pageIndex)` persists via `updateNodeAction`.

**Updated for Phase 03.5:** Unchanged. `pin-drag.ts` is in the Phase 03.5 DO NOT CHANGE list.

**Steps:**
1. Place a pin and double-click to open the popup.
2. Switch to **select** tool.
3. Click and hold on the pin circle, drag across the page.
4. Verify: pin circle, "Node N" label, and the open popup all track the cursor in lockstep without lag.
5. Release the mouse.
6. Reload the page (F5).
7. Re-open the popup on that pin.
8. Verify: pin appears at the new dragged location (server persisted the move).

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:drag-start]`, `[pin:drag-move]`, `[pin:drag-end]` (and `console.warn` from setPointerCapture failures, if any)
**Observations:**

```
```

---

## AC #8 — Shift+dblclick → multi-popup

**Verbatim:**
> Given a popup for Pin A is open, when the user shift+double-clicks Pin B, then Pin B's popup also opens (multi-popup) and Pin A's popup remains open.

**Updated for Phase 03.5:** Unchanged.

**Steps:**
1. Place Pin A and Pin B.
2. Double-click Pin A → its popup opens.
3. Shift+double-click Pin B → Pin B's popup also opens; Pin A's popup stays open.
4. Plain double-click Pin A → Pin A's popup stays/refreshes; Pin B's popup CLOSES (single-popup default reset).

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:reducer]` (POPUP_OPENED with `multi: true` vs `multi: false`)
**Observations:**

```
```

---

## AC #9 (LIVE per RESEARCH §G.7) — Sidebar open + dblclick another pin → popup auto-shifts

**Verbatim:**
> Given the per-pin sidebar is open showing Pin A, when the user double-clicks Pin B, then Pin B's popup opens via Floating UI (auto-shifted to avoid the 380px sidebar) and Pin A's sidebar stays open.

**Updated for Phase 03.5:** Sidebar is **restored** by Plan 01 (D-21). Sidebar opens via the popup's ⤢ button (Plan 01 D-25 contract): clicking ⤢ dispatches `POPUP_CLOSED + SIDEBAR_OPENED`. Sidebar shape is the old `pin-sidebar.tsx` body with the new D-23 header (title + ×, no ⇲).

**Steps:**
1. Place Pin A and Pin B.
2. Double-click Pin A → popup opens.
3. Click the **⤢** (expand) button in the popup header → popup closes, sidebar slides in showing Pin A.
4. Verify: sidebar header shows Pin A's title input on the left, **× only** on the right (no ⇲ collapse button — D-23).
5. With the sidebar still open, double-click Pin B.
6. Verify: Pin B's popup opens via Floating UI **auto-shifted to avoid the 380px sidebar** (popup does not visually overlap the sidebar).
7. Verify: Pin A's sidebar stays open.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[popup:expand-to-sidebar]`, `[sidebar:render]`, `[popup:portal-root]`, `[pin:reducer]` (SIDEBAR_OPENED, POPUP_OPENED)
**Observations:**

```
```

---

## AC #10 (LIVE per RESEARCH §G.7) — Empty-canvas click → popups close; sidebar stays; halo clears

**Verbatim:**
> Given a popup is open and the per-pin sidebar is open and the global notes drawer is closed, when the user clicks empty canvas (not on a pin/popup/toolbar/sidebar/drawer), then all open popups close, the sidebar stays open, the drawer stays closed, and any selected-pin glow clears.

**Updated for Phase 03.5:** Sidebar is restored. `POPUPS_ALL_CLOSED` reducer action does NOT touch `sidebarPinId` (verified in Plan 01 reducer test). Mutex unchanged.

**Steps:**
1. Open Pin A's popup (double-click).
2. Click ⤢ → sidebar opens for Pin A; popup closes (per D-25).
3. Double-click Pin B → its popup opens; sidebar still showing Pin A.
4. Single-click Pin C → C gains blue halo; sidebar still open; popup B still open.
5. Click on **empty canvas** (not on any pin, popup, sidebar, toolbar, or drawer area).
6. Verify: Pin B's popup closes.
7. Verify: Pin A's sidebar stays open.
8. Verify: drawer stays closed.
9. Verify: Pin C's blue halo clears.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:reducer]` (POPUPS_ALL_CLOSED — does NOT clear sidebarPinId), `[diag:empty-canvas]`
**Observations:**

```
```

---

## AC #11 (LIVE per RESEARCH §G.7) — Sidebar↔drawer mutex (forward AND reverse)

**Verbatim:**
> Given the per-pin sidebar is open showing Pin A, when the user clicks the toolbar's notes tool, then the sidebar slides closed and the global notes drawer slides in (mutual exclusion).

**Updated for Phase 03.5:** Plan 01 restored both `SIDEBAR_OPENED` (clears `drawerOpen`) and `DRAWER_TOGGLED` (clears `sidebarPinId` when opening) reducer actions. Plan 01 explicitly tests this mutex in BOTH directions. **Walk both directions here.**

**Steps (forward — sidebar → drawer):**
1. Double-click Pin A → popup opens.
2. Click ⤢ → sidebar opens for Pin A.
3. Click the **Notes** button in the viewer toolbar (the global drawer toggle).
4. Verify: sidebar closes.
5. Verify: global notes drawer slides in from the right with header "Walkthrough notes".

**Steps (reverse — drawer → sidebar):**
6. With the drawer open, double-click Pin B → popup opens for Pin B.
7. Click ⤢ on Pin B's popup.
8. Verify: drawer closes.
9. Verify: sidebar opens showing Pin B.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[sidebar:render]`, `[notes:drawer]`, `[pin:reducer]` (DRAWER_TOGGLED, SIDEBAR_OPENED — note that one clears the other)
**Observations:**

```
```

---

## AC #12 — Add notes → TipTap editor focused; first commit creates note_blocks row

**Verbatim:**
> Given a popup is open with no notes content, when the user clicks Add notes, then the button transforms into a TipTap rich-text editor (bold / italic / lists / alignment), focused, and a `note_blocks` row with `nodeId` set is created on first commit.

**Updated for Phase 03.5:** TipTap editor now has the **new toolbar** (Plan 03 contextual loadouts: Default / Table / Draw) and **new extensions** (Plan 02 Highlight / TaskList / TableKit / CustomBulletList / CustomOrderedList; Plan 04 ResizableImage; Plan 05 inline YouTube; Plan 07 drawing canvas). Save flow through `upsertNodeNotesAction` is unchanged. In stage 2, "Add notes" is now the **Notes icon** (📝) in the 4-icon row.

**Steps:**
1. Place a fresh pin → popup opens in stage 2.
2. Click the **Notes** icon (📝) in the icon row.
3. Verify: popup transitions to **stage 3 (full)** — `data-popup-stage="full"`, the section list renders.
4. Verify: TipTap editor is mounted and focused (cursor blinking).
5. Verify: toolbar is visible with marks (bold/italic/underline/strike/highlight), lists, alignment, insert-table, insert-image, insert-video, insert-draw.
6. Type a sentence → click bold → toggle to bold mid-sentence → click italic → click bullet list.
7. Click outside the editor (or the title) to trigger blur-save.
8. Open Supabase dashboard or run `select * from note_blocks where node_id = '<this pin>';`.
9. Verify: ONE row exists with `node_id` set (not null), `walkthrough_id` set, `floor_id` null.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[popup:icon-notes]`, `[tiptap:setContent]`, `[notes:popup:save]`, `[notes:upsert-result]`
**Observations:**

```
```

---

## AC #13 — Add media multi-file slide-deck carousel + Add button stays visible

**Verbatim:**
> Given a popup with at least one media item, when the user clicks Add media and selects another file, then the popup shows a slide-deck carousel with Next/Prev and the Add media button stays visible above the carousel.

**Updated for Phase 03.5:** In stage 2, media insertion routes through the **Media icon** (🖼) in the 4-icon row, which click-throughs to the same hidden file input. After the first attach, the popup transitions to stage 3 where the existing "+ Add media" persistent button + MediaCarousel render in the section list (carousel UX unchanged from Phase 03).

**Steps:**
1. Place a fresh pin → popup opens in stage 2.
2. Click the **Media** icon (🖼) in the 4-icon row.
3. Native file picker opens — select **3 images** (multi-select with Cmd/Ctrl).
4. Verify: popup transitions to stage 3 (full).
5. Verify: "+ Add media" button is visible **above** the MediaCarousel section.
6. Verify: MediaCarousel renders with chevrons (Next/Prev) and pagination dots (3 dots).
7. Click chevrons → carousel advances.
8. Click "+ Add media" → file picker opens again → select 1 more image → carousel updates to 4 dots.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[popup:icon-media]`, `[diag:media-upload]`
**Observations:**

```
```

---

## AC #14 — Add audio modal: record/upload functional + link-master disabled

**Verbatim:**
> Given a popup is open, when the user clicks Add audio, then a modal opens with three options (record live / upload mp3 / link to walkthrough master audio segment), where the third option is rendered but disabled with copy *"Available after Phase 5"* and the user can still pick option 1 or 2.

**Updated for Phase 03.5:** In stage 2, audio modal opens via the **Audio icon** (🎙) in the 4-icon row, dispatching `AUDIO_MODAL_OPENED`. Modal contents unchanged from Phase 03.

**Steps:**
1. Open a pin's popup (any stage).
2. Click the **Audio** icon (🎙) in the icon row.
3. Verify: audio modal opens with three option cards.
4. Verify: option 3 ("Link to walkthrough master audio segment") is visually disabled.
5. Verify: option 3 has the verbatim copy `"Available after Phase 5"` somewhere on its card.
6. Verify: option 3 has `aria-disabled="true"`.
7. Verify: option 1 (Record) is clickable.
8. Verify: option 2 (Upload) is clickable.
9. Cancel modal — popup remains.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[popup:icon-audio]`, `[pin:reducer]` (AUDIO_MODAL_OPENED)
**Observations:**

```
```

---

## AC #15 — Notes drawer slide-in + walkthroughId-only notes row

**Verbatim:**
> Given the user clicks the toolbar's notes tool, when the global notes drawer slides in from the right, then it shows the walkthrough's single global notes (one `note_blocks` row with `walkthroughId` set, `nodeId = null`, `floorId = null`) editable via the same TipTap component as per-pin notes.

**Updated for Phase 03.5:** Drawer now uses the **new TipTap editor + new toolbar** (Plan 03 loadouts inherit). Per Plan 04 D-A1 decision, the drawer's **image button is HIDDEN** (drawer has no `nodeId` to attach images to via `pin-media.ts`). FileHandler is also NOT registered on the drawer's editor (no paste/drop image handling). Save still flows through `upsertWalkthroughNotesAction`.

**Steps:**
1. From a fresh page reload, click the **Notes** button in the viewer toolbar.
2. Verify: global notes drawer slides in from the right.
3. Verify: header reads `"Walkthrough notes"`.
4. Verify: TipTap editor mounts inside the drawer.
5. Verify: toolbar shows marks, lists, alignment, insert-table, insert-video, insert-draw — but **NOT image insert** (image button hidden per Plan 04).
6. Type a sentence → click bold → click bullet list.
7. Try pasting an image (Cmd+V on a copied image) → verify the image does NOT get inserted (FileHandler is not registered on the drawer; paste should be a no-op or fall back to plain text).
8. Blur the editor to trigger save.
9. Run `select * from note_blocks where walkthrough_id = '<this walkthrough>' and node_id is null and floor_id is null;`.
10. Verify: exactly ONE row.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[notes:drawer]`, `[notes:drawer:save]`, `[notes:upsert-result]`, `[tiptap:setContent]`
**Observations:**

```
```

---

## AC #16 — Draft persistence: typed-but-unsaved restores from localStorage

**Verbatim:**
> Given the user has typed in a popup's title or notes editor and the auto-save Server Action has not yet returned success, when the user accidentally closes the popup (e.g. clicks empty canvas), then on reopening the popup for that node the typed-but-unsaved content is restored from `localStorage`, and on the next successful auto-save the `localStorage` draft key is deleted.

**Updated for Phase 03.5:** Unchanged. `pin-draft-persistence.ts` and the `walkthrough:{wId}:node:{nId}:{field}` key shape are intact.

**Steps:**
1. Place a pin → popup opens, title focused, auto-name in the input.
2. Type a custom title (e.g. "WIP Title") but DO NOT blur yet.
3. **Immediately** click empty canvas → popup closes (and probably the blur-save also fires; this is fine — the test continues).
4. Refresh the page (F5).
5. Double-click the same pin → popup reopens.
6. Verify: title field shows the typed value (`"WIP Title"`) — restored from localStorage.
7. Verify: a microcopy hint indicates "unsaved draft restored" (or similar — see implementation).
8. Blur the title → server save runs.
9. Refresh again → title still shows `"WIP Title"`. Verify: localStorage entry for that draft key is deleted (`localStorage.getItem('walkthrough:{wId}:node:{nId}:title')` returns null in DevTools).

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[diag:draft-read]`, `[diag:draft-write]`, `[diag:draft-clear]`
**Observations:**

```
```

---

## AC #18 — Walkthrough-wide pin numbering (N+1 across sheets)

**Verbatim:**
> Given a walkthrough already has K nodes across all sheets, when the user places a new pin on any sheet, then the new pin's auto-name is `"Node ${K+1}"` and `K+1` reflects walkthrough-wide numbering (continuous across sheets).

**Updated for Phase 03.5:** Unchanged. `create_node_with_auto_name` RPC is in DO NOT CHANGE list; D-02 popup empty-title fallback uses this auto-name.

**Steps:**
1. Open a multi-sheet walkthrough (two or more PDF pages or sheet rail entries).
2. Note the highest existing "Node N" label across all sheets — call it `K`.
3. On Sheet 1, place a new pin → verify auto-name is `"Node ${K+1}"`.
4. Switch to Sheet 2, place another new pin → verify auto-name is `"Node ${K+2}"` (NOT `"Node 1"` or `"Node ${K+1}"`).
5. Switch back to Sheet 1, place a third new pin → verify auto-name is `"Node ${K+3}"`.

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:created]`, `[diag:place]`
**Observations:**

```
```

---

## AC #19 — Selected pin + empty-canvas click → halo clears, no popup

**Verbatim:**
> Given a pin is selected (no popup open) and any pin-interaction tool is active, when the user clicks empty canvas, then the pin's blue glow disappears (deselect) and no popup opens.

**Updated for Phase 03.5:** Unchanged. Confirms AC#10's halo-clear path also works when no sidebar/drawer is open.

**Steps:**
1. Place a pin (or use an existing one).
2. Single-click the pin to select it (blue halo appears, no popup).
3. Verify: NO popup is open.
4. Click on empty canvas (not on any pin / popup / sidebar / drawer / toolbar).
5. Verify: blue halo clears.
6. Verify: no popup opens (the click is a deselect, not a new placement — depends on active tool; with select tool active, no placement happens).

**Result:** [ ] PASS  [ ] FAIL
**Console seams to watch:** `[pin:reducer]` (PIN_DESELECTED or POPUPS_ALL_CLOSED), `[diag:empty-canvas]`
**Observations:**

```
```

---

## Diagnostic log dump

If any AC failed, paste the full Ctrl+Shift+L console dump below. Claude will root-cause from the diagnostic seams (Plan 10 strips them after this walk passes — they MUST still be in place for this walk per D-19).

```
<paste Ctrl+Shift+L dump here>
```

---

## Sign-off

By signing below the walker certifies they ran every step in this script against the dev server at `http://localhost:3000` on the build commit listed in the metadata table.

| Field | Value |
|-------|-------|
| **Walker name** | _________________________ |
| **Date signed** | _________________________ |
| **Overall verdict** | [ ] ALL PASS — proceed to Plan 10 (strip diagnostic seams)<br>[ ] PASS WITH ISSUES — list AC#s + bug summary; fix-plans needed before Plan 10<br>[ ] FAIL — block phase close until fixes ship |
| **Issues to track (if any)** | |

---

*Walk-script authored: 2026-04-29 by Claude (Plan 03.5-09 Task 1).*
*Walk execution: TBD (Plan 03.5-09 Task 2 — user is the walker).*
