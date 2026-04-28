# Phase 3: Web Pin Layer, Popup, Sidebar & Notes Drawer - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-04-27
**Phase:** 03-web-pin-layer-popup-sidebar-notes-drawer
**Areas discussed:** Pin placement & interaction, Popup ↔ sidebar state machine, Per-pin content & sections, Notes drawer & draft persistence

---

## Pin placement & interaction

### Q: While the place-node tool is active and the user clicks an existing pin, what happens?

| Option | Description | Selected |
|--------|-------------|----------|
| Open the existing pin's popup | place-node only places on empty canvas; clicking any existing pin opens its popup regardless of tool | ✓ |
| Place a new pin (tool wins) | New pin lands on top of the existing one | |
| Select the existing pin (no new pin) | Tool dominates but selects rather than overlaps | |

**User's choice:** Open the existing pin's popup.

### Q: What text shows below each pin?

| Option | Description | Selected |
|--------|-------------|----------|
| User's title, blank until typed | Pin starts with no label; popup title input populates label as user types | ✓ (later overridden) |
| Auto-numbered (Pin 1, Pin 2…) | Per-floor numbering in placement order | |
| Title if set, else auto-number | Hybrid fallback to "Pin N" | |

**User's choice:** Initially "blank until typed", later **overridden** to walkthrough-wide auto-name "Node N" (see Q below). Pin label follows the title.

### Q: Placement preview while in place-node mode?

| Option | Description | Selected |
|--------|-------------|----------|
| Crosshair + ghost pin under cursor | Faint pin follows cursor before commit | |
| Crosshair only | Cursor change only, pin appears on click | ✓ |
| No preview, default cursor + existing banner | Rely on the existing banner | |

**User's choice:** Crosshair only.
**Notes:** User additionally requested the existing place-node banner at `walkthrough-viewer.tsx` line ~907 be removed entirely — they don't want it.

### Q: How does the user delete a pin?

| Option | Description | Selected |
|--------|-------------|----------|
| Trash icon in popup/sidebar header | Visible affordance with confirm prompt | |
| Trash in sidebar only | Encourages expand-to-sidebar before destructive | |
| Keyboard + right-click menu | Power-user style, hard to discover | |
| Defer to v2 | No delete in Phase 3 | |

**User's choice (free text):** Major redesign of pin interaction model.
- Single-click = SELECT (not open popup).
- Double-click = OPEN POPUP.
- Selected pin → Delete/Backspace OR eraser tool deletes.
- **Smart delete**: silent if pin has no content; warn if pin has any content (*"Deleting this pin will delete any and all content linked to it."*).

This overrides REQUIREMENTS.md PIN-04 / PIN-08 wording. Captured as D-01..D-15.

### Q: Eraser tool — add to toolbar?

| Option | Description | Selected |
|--------|-------------|----------|
| Add eraser as new toolbar tool | New 9th toolbar slot | |
| Repurpose pen/highlighter | Long-press menu | |
| Keyboard-only delete | No eraser tool | |

**User's choice (free text):** Eraser already added to toolbar (between highlighter and camera). Phase 3 just wires it.
**Notes:** Verified — eraser tool is at `viewer-toolbar.tsx:56`. Phase 3 adds the onClick behavior.

### Q: Single-click on a pin whose popup is already open?

| Option | Description | Selected |
|--------|-------------|----------|
| Close the popup (toggle) | Matches PIN-08 intent under new model | ✓ |
| Keep popup open, stay selected | Single-click never closes popups | |
| Close popup AND deselect | Toggle off completely | |

**User's choice:** Close the popup (toggle).

### Q: Where does shift apply under single=select / double=open model?

| Option | Description | Selected |
|--------|-------------|----------|
| Shift+double-click opens multi-popup | Modifies popup-opening gesture | ✓ |
| Shift+single-click multi-selects only | No multi-popup at all | |
| Shift+double-click multi-popup; no multi-select | PIN-06 verbatim, no batch select | |

**User's choice:** Shift+double-click opens multi-popup.

### Q: Across which tools does single=select / double=open apply?

| Option | Description | Selected |
|--------|-------------|----------|
| Universal (any tool except eraser/pan) | Most forgiving | |
| Select tool only | Strict mode-based | |
| Select + place-node only | Middle ground | |

**User's choice (free text):** Select + Pan + Node tools allow pin selection. Other tools (notes/pen/highlighter/photo/video) ignore pins. Eraser deletes on click.

---

## Popup ↔ sidebar state machine

### Q: Pin visual states (idle / selected / popup-open) — how to distinguish?

| Option | Description | Selected |
|--------|-------------|----------|
| Idle white / Selected blue ring / Popup-open blue fill | Three clearly different states | |
| Idle white / Selected light blue / Popup-open solid blue | Two shades of blue fill | |
| Idle white / Selected = popup-open | Two looks only | |

**User's choice (free text):** **Two states only.** Idle = current PIN-02 baseline (blue ring + white fill). Selected/popup-open = same look + a **blue glow halo**. Popup's presence is the only differentiator between selected and popup-open.

### Q: ⤢ expand-to-sidebar with multi-popup open — what happens?

| Option | Description | Selected |
|--------|-------------|----------|
| Close all popups, open sidebar for the expanded one | Sidebar = single-pin focus | |
| Keep other popups, just open sidebar | Sidebar + remaining popups coexist | ✓ |
| Hide ⤢ when more than one popup is open | Force user to close others first | |

**User's choice:** Keep other popups, just open sidebar.

### Q: Can sidebar (Pin A) and popup (Pin B) be open at the same time?

| Option | Description | Selected |
|--------|-------------|----------|
| Both coexist | Floating UI auto-flips popup to avoid sidebar | ✓ |
| Auto-close sidebar when any popup opens | Mutually exclusive | |
| While sidebar open, pins can only be selected | Force sidebar close first | |

**User's choice:** Both coexist.

### Q: Drag tail behavior on POP-06 (drag popup off pin)?

| Option | Description | Selected |
|--------|-------------|----------|
| Tail disappears once dragged | Popup floats free | |
| Tail stretches/elongates back to pin | SVG line tracks pin↔popup | |
| Constrain drag radius so tail stays attached | Limited drag distance | ✓ |

**User's choice:** Constrain drag radius so tail stays attached.

### Q: New pin behavior on placement?

| Option | Description | Selected |
|--------|-------------|----------|
| Auto-open popup with title input focused | Pin lands, popup opens, cursor in title | ✓ |
| Drop silently — user double-clicks to open | Faster rapid-fire | |
| Drop silently, but pin gets selected glow | Hybrid | |

**User's choice:** Auto-open popup with title input focused (later refined in free text — popup opens on **mouseup** not mousedown).

### Q: Empty-canvas click — close sidebar too?

| Option | Description | Selected |
|--------|-------------|----------|
| Only closes popups; sidebar stays | Sidebar = deliberate workspace | ✓ |
| Closes both popups AND sidebar | Single uniform dismiss | |
| Closes sidebar only when no popups | Two-step dismiss | |

**User's choice:** Only closes popups; sidebar stays.

---

## Per-pin content & sections

### Q: Where can the user type per-pin notes?

| Option | Description | Selected |
|--------|-------------|----------|
| Both popup and sidebar | Same data, two views | ✓ |
| Sidebar only — popup is read-only | User must expand to edit | |
| Popup only — sidebar mirrors | Bigger view of popup contents | |

**User's choice:** Both popup and sidebar.

### Q: Per-pin notes data model?

| Option | Description | Selected |
|--------|-------------|----------|
| Single notes field per pin (one NoteBlock row) | Free-form typed text | |
| Multiple typed blocks per pin (list) | Each Enter creates a new block | |
| Single rich-text field (markdown / lists) | Formatting | ✓ |

**User's choice:** Single rich-text field (formatting via TipTap — see editor question below).

### Q: Empty media/audio sections in Phase 3?

| Option | Description | Selected |
|--------|-------------|----------|
| Hide empty sections entirely | Per POP-02 verbatim | ✓ |
| Show stubbed sections with "Coming in Phase 5" | Visible but disabled | |
| Show "Add photo/audio" buttons that no-op | No-op affordances | |

**User's choice:** Hide empty sections entirely (later overridden by free text — Add buttons stay persistent; the *content area below them* is hidden until content exists).

### Q: Empty popup body (new pin, no content)?

| Option | Description | Selected |
|--------|-------------|----------|
| Title input only | Cleanest | |
| Title + always-visible inline notes | Friendlier | |
| Title + "+ Add notes" button | Explicit add affordance | |

**User's choice (free text):** Major scope expansion. New pin popup shows:
- Title header (centered, prefilled with auto-name "Node N")
- "Add media" button (full-width below title) — opens OS-native picker; multi-select; slide-deck carousel for multiple items
- "Add audio" button (full-width) — opens modal with three paths (record live / upload mp3 / link to walkthrough master audio segment by timestamp); slide-deck carousel for multiple items
- "Add notes" button (full-width) — first click transforms into TipTap editor; once notes exist, the editor stays as the notes section

The Add buttons **stay visible** even after content is added so the user can keep adding more. Notes is the exception: once the user adds notes, the editor stays open and the "Add notes" button is replaced by the editor.

### Q: Phase 3 scope confirmation — ship media/audio/notes end-to-end?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — ship end-to-end | Real upload + record + rich text | ✓ |
| Scaffold only — buttons exist, real wiring later | Lower risk | |
| Photos/videos + notes end-to-end; audio scaffold-only | Skip audio modal complexity | |

**User's choice:** Yes — ship end-to-end.

### Q: Pin auto-name confirmation?

| Option | Description | Selected |
|--------|-------------|----------|
| Per-floor numbering | Each floor starts at 1 | |
| Walkthrough-wide numbering | Numbering continues across all sheets | ✓ |
| Friendlier copy ("Untitled pin", "New node") | String instead of number | |

**User's choice (free text):** Walkthrough-wide numbering, because pages don't always equal floors — sometimes a single floor is broken across pages.
**Bonus directive:** Rename left rail heading "Floors" → "Sheets" (PDF can mean either floors or pages of the same floor; user knows which is which).

### Q: Rail heading — "Pages" or "Full Pages" or "Sheets"?

| Option | Description | Selected |
|--------|-------------|----------|
| Pages | Short and clear | |
| Full Pages | Slightly more emphatic | |
| Sheets | Drafting/CAD-style language | ✓ |

**User's choice:** Sheets.

### Q: Rich-text editor library?

| Option | Description | Selected |
|--------|-------------|----------|
| TipTap (lightweight, tree-shakable) | ~30 KB tree-shaken, ProseMirror | ✓ |
| Markdown textarea + render toggle | Zero deps, less polished | |
| Custom contenteditable + own toolbar | No library, fiddly | |
| Lexical (Meta) | More powerful, ~60 KB | |

**User's choice:** TipTap.
**Notes:** Justifies a "no new heavyweight deps" carve-out. Researcher must verify Next 16 / React 19 compatibility.

### Q: Audio modal — three paths, master-link greyed for Phase 3?

| Option | Description | Selected |
|--------|-------------|----------|
| Show all three; greyed master-link | UI complete, master-link inert until Phase 5 | ✓ |
| Hide master-link until Phase 5 | Two paths only this phase | |
| Show all three, master-link works as "attach existing audio file" | Repurpose third option | |

**User's choice:** Show all three; greyed master-link.

---

## Notes drawer & draft persistence

### Q: Drawer scope — walkthrough / per-sheet / both?

| Option | Description | Selected |
|--------|-------------|----------|
| Walkthrough-wide single notes blob | One notes field for whole walkthrough | ✓ |
| Per-sheet notes (one per page) | Drawer shows current sheet's notes | |
| Tabbed: walkthrough-wide AND per-sheet | Both scopes via tabs | |

**User's choice:** Walkthrough-wide single notes blob.

### Q: Drawer + sidebar coexistence?

| Option | Description | Selected |
|--------|-------------|----------|
| Mutually exclusive | Opening one closes the other | ✓ |
| Stack — drawer on top of sidebar | Both can be open | |
| Drawer goes left, sidebar stays right | Never overlap | |

**User's choice:** Mutually exclusive.

### Q: Drawer text — rich text or plain typing?

| Option | Description | Selected |
|--------|-------------|----------|
| Same TipTap rich-text editor | Consistency with per-pin notes | ✓ |
| Plain textarea (NOTE-02 verbatim) | Simple textarea | |

**User's choice:** Same TipTap rich-text editor.

### Q: Draft persistence (POP-08)?

| Option | Description | Selected |
|--------|-------------|----------|
| localStorage, all editable fields, clears on save | Full coverage | ✓ |
| In-memory only (cleared on reload) | Lighter | |
| localStorage, title only | Smaller surface | |

**User's choice:** localStorage, all editable fields, clears on successful save.

---

## Claude's Discretion

- Slide-deck carousel arrow style (chevrons / dots / both / swipe).
- Multi-file picker copy / max-files-at-once.
- Max upload size for media.
- TipTap toolbar density and exact extensions beyond bold/italic/lists/alignment.
- Auto-save debounce timing for notes.
- Confirm-dialog UI library choice.
- Visual treatment of the "unsaved draft" indicator.
- Drag-radius constant for popup drag.
- Carousel deletion UX.
- TipTap storage format (JSON vs HTML).
- Walkthrough-wide pin counter implementation.

## Deferred Ideas

- Mobile pin parity → Phase 4.
- Master audio recording lifecycle → Phase 5.
- Real offline outbox wiring → Phase 5.
- Multi-pin batch operations (multi-select + multi-delete) → not Phase 3.
- Brownfield 0-floor walkthrough cleanup → Phase 6.
- Real-device PDF render perf gate → Phase 6.
- Pen / highlighter actual drawing → v2.
- Stylus / freehand notes → v2.
- Tab right-click context menu → still deferred.
- Periodic background sync → v2.
- Public share links / expiry / access logs → v2.
- Media drag-reorder within slide-deck carousel → potentially v2 if it adds complexity.
