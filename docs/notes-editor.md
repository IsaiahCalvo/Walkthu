# Notes editor

Notes uses one infinite BlockSuite 0.22.4 canvas, with Yjs 13.6.27 for its native
model and history. The app supplies compact toolbars rather than AFFiNE application
chrome. A transparent primary note holds flowing rich text and lists. Movable text
boxes, tables, shapes and ink share the same sheet. There is no document/canvas
view selector.

The sheet starts at a fixed logical top-left corner and extends right and down.
Pan, wheel, anchored zoom, fit, resize and native object movement respect that
corner. New placement and ink stay inside the sheet. Existing negative model
positions use a logical origin offset; loading a note does not rewrite its
geometry. An optional native page-origin tuple is saved with the first actual
edit outside user undo history, so moving or deleting old objects cannot shift
the corner after a refresh. Native-load and save validators check its dimensions,
coordinate bounds and page-only placement. Go to start returns to the corner; Fit content fits the primary writing
width at a readable scale rather than shrinking a long sheet to its full height.
The implementation goal and acceptance scope are in `docs/notes-product-goal.md`.

## App integration

`NotesEditor` is shared by pin popups, pin sidebars, the walkthrough workspace,
and the Notes rail. Narrow popups show a note preview and open the same editor in
an accessible expanded dialog. Expansion moves the same mounted sheet into a
native modal top layer and retains its tool, selection and history. Resizing
preserves the painted sheet origin and zoom, adding room to the right and bottom;
closing restores the narrow viewport without cumulative drift. The walkthrough
Notes tab stays mounted after first use; hiding it suspends native input and
flushes pending edits.

Both viewer rails keep their 48px tab strips visible. Clicking the open active
tab closes its panel; clicking another tab opens or switches the panel. Notes
occupies the panel beside the right strip, while floor-plan zoom, page and fit
controls remain vertically arranged in the strip. The Notes header combines
accessible scope (General Notes or Pin Notes), history, attachment upload, sync status,
expansion and a compact canvas zoom menu. The scope is available to assistive
technology without taking header space. The zoom menu contains zoom, fit and
return-to-start controls without an instruction paragraph. Text insertion and the
selected object's explicit Edit text action share a row; the action is separated
from insertion tools by the same divider used for other contextual settings.
Labels collapse when the rail needs room, preserving named controls and complete
menus. Phone headers fit one row at 279px with 44px touch targets; smaller widths
wrap complete groups. Menus follow toolbar and rail resizing. Text formatting
uses its existing grouped menus when separate controls would require a second
row, retaining Body/Heading, all four emphasis marks, lists and alignment. Keyboard
focus follows emphasis controls into their menu when the canvas narrows. The
color picker fits the Notes boundary, retaining 32px touch swatches and wrapping
to four columns at the narrowest widths; arrow-key navigation uses the same
responsive column count. Stroke-size triggers stay borderless even on hover. Select and
Pan have no empty secondary tool row.
Idle navigation and Pan both let blank-space drags pan while object clicks and
drags select or move existing objects. Ink and eraser gestures keep their native
behavior. Rectangles, ellipses, lines and arrows use one drag-out gesture with a
transient native-rendered preview and commit on release; a click does not stamp
an object. Rectangle and ellipse bounds follow the opposite corners in every
direction, without a fixed aspect ratio. All four return to idle after creation.
Repeating an armed creation choice cancels it; opening
settings for an already selected object does not arm a new creation gesture.
Click-only text-box and table placement retain blank-space pan and existing-object
dragging; dragging does not place a new object, while a normal click still does.
Temporary middle-button and eligible Space drags pan without changing the armed
tool, selected text, history or document. Middle navigation does not paste the
primary selection; Space in editable text remains ordinary typing.
Coarse-pointer rails below 240px wrap the header and primary tools into two
rows, keeping 44px targets and the save/expand controls inside Notes. Wider rails
retain one primary row. Tool rows do not scroll horizontally.
The right strip scrolls vertically in short viewports; compact floor-plan controls
use 44px targets for coarse pointers, a zoom percentage button with keyboard
commit/cancel, and a fit menu positioned using its measured height with Escape
returning focus to its trigger.

Initial viewer metadata omits saved Notes bodies. `NotesSourceReadyProvider`
keeps an empty editor at “Loading saved notes…” until the full source arrives;
an existing recovery draft can open immediately. Global and pin Notes follow
the loaded server content while recovery drafts and newer local edits take
precedence.

The native engine loads only when needed and stays outside Next's server module
graph. `/dev/notes` is a development-only preview of that component, with isolated
local fixture storage. `/dev/notes-workspace` mounts the actual WalkthroughViewer,
right rail and pin Notes with isolated fixture acknowledgments. Both routes return
404 in production; fixture saving does not certify authenticated cloud saving.

The engine implements the published Workspace/Doc interfaces with public store
extensions. It uses neither `TestWorkspace` nor internal test extension helpers.
Its registry shares the document and history between mounted views, partitions
readonly views, and bounds cached documents. Native CSS and theme variables are
scoped to the editor host.

## Storage and safety

The existing authenticated Notes actions and database fields store the versioned
`walkthru-notes` envelope. Its full Yjs snapshot carries the native document;
the semantic summary is derived from the model, not trusted as independent
content. Shared parsing is bounded and conservative. Server validation decodes
the actual snapshot and checks the supported model, hierarchy, media/link rules,
versions and limits before using the existing authorized write action.
Exports normalize the full update through an isolated document so undo/redo's
temporary native pointers cannot produce a noncanonical save. The live document
and its undo history remain intact; server validation stays strict.

The original replacement was authorized after discarding the old Notes. Current
canvas notes and recovery drafts are preserved. The app no
longer offers a second legacy editor or conversion flow. Older local drafts can be
explicitly discarded with Start a new sheet. Unknown or malformed future documents
remain unavailable with an original download rather than being silently reset.
Native mobile capture displays a semantic readonly preview so its plain-text input
cannot overwrite the canvas envelope.

Autosave shares the latest content and save status by document across surfaces.
Native buffered edits show Unsaved changes before their serialized content reaches
autosave. Autosave writes a local recovery draft before debouncing, orders server
writes, flushes on close and document change, and clears a draft only after the
matching server response. The save action requires one valid RPC acknowledgement
with a note reference and timestamp; an empty or malformed response remains a
visible save failure. Failures retain the draft and offer an explicit retry. On page hide or
hidden visibility, native buffered content reaches autosave before its flush.
Page exit saving is best effort; the local draft remains until acknowledged.
Readonly share views bypass private owner drafts and mutation controls.

## Tools and reuse

The app toolbar owns tool nesting, dividers, compact row sizing, stroke/eraser
settings, color controls, accessible labels, keyboard focus and reduced motion.
The engine owns native text, lists, tables, shapes, ink, selection, resize and
history. Capabilities hide controls that the pinned native model cannot execute.
Text directly writes or resumes flowing text. Checklist and text-box insertion
are secondary actions alongside Callout; other list types and Table live in More insert options.
There is no dedicated Table family or separate Inline/Body/Title creation shelf.
Shapes and Draw retain their compact palettes. Selecting an existing object
exposes its settings without requiring the matching creation tool first.

Callout adapts Survey's tip-first drag into a native rich-text label and attached
two-segment leader on this same sheet. Drag from the pointed-at position to the
label, then type. Callout stays in Text beside Text box: palette choices remain
left of the divider and fill/border, unboxed stroke width and pointer style stay
to its right. Narrow layouts wrap complete groups without scrolling. Text marks,
Body/Heading and alignment use the existing clipped text-formatting popup.
The label moves independently of its elbow and tip; dragging the leader or
holding Ctrl/Cmd moves the complete callout. The elbow and tip have explicit
handles, and the label has eight resize handles. Invalid or cancelled gestures
restore the pre-drag geometry. Deleting either part removes the linked pair in
one native transaction. Initial typing follows native rich-text history after
the creation step; an empty label remains editable until explicitly deleted.
The connector-only atomic `walkthruCalloutKnee` tuple is validated on load and
save, including retained values and its single native note association. Label
text participates in the existing semantic Notes read; geometry stays private
to the browser UI. No additional agent mutation capability is introduced.

Editing with a caret or selected text exposes Body/Heading, text marks, list
conversion and left/center/right alignment. Paragraph and list alignment is an
optional native schema property, carried by the same Yjs snapshot and checked by
native-load and authenticated-save validators. Commands preserve model selection
endpoints through native block replacement. Repeating the selected Checklist,
Bullet or Number command converts matching lists back to Body; a mixed selection
receives one requested list style. Text, marks, alignment, children and undo history
are preserved. Formatting follows the native camera inside a clipped canvas layer,
including its dropdowns, below the toolbars. It hides when its text leaves the
visible canvas and flips below text when needed; touch uses a wrapped accessory above the visual
viewport edge. Alt+F10 enters formatting and Escape or Tab returns to typing.
Short canvases group emphasis commands, and narrower short canvases group other
formatting actions too. These accessible menus retain every command and scroll
inside the canvas when neither side of the bar can fit a complete option.
Physical software-keyboard and assistive-technology acceptance remain separate
from browser touch emulation.

Start typing and Text switch drawing tools to body-text editing and reveal the
writing position before focusing native text. Start typing matches the toolbar's
44px coarse-pointer height. Text resumes the last flowing selection; reopening
Notes alone does not activate the keyboard. Spatial text objects also have an
explicit Edit text action. Native move,
resize and line/arrow endpoint controls remain available. A smaller middle handle
bends either mark; moving the whole mark translates its bend, while moving an
endpoint keeps the bend in place until straightened. New marks have free endpoints
and do not attach to nearby objects. Dragging an older attached mark independently
detaches only that mark. Each handle gesture is one Undo step; cancelled gestures
leave no saved draft or history entry.
Initial layout updates are distinguished from edits by a per-view native-update
revision baseline, so an inert first click or cancelled drawing does not save
startup layout. This does not clear another mounted view's pending changes.
Optional `walkthruCurve` stores a bounded
midpoint displacement on connectors only; native load and authenticated save guards
validate current and retained values. Curvature remains outside semantic agent reads.
Diagram autocomplete
arrows are disabled with the public `EdgelessSelectedRectWidget.autoCompleteOff`
property.

Table merge/split and rich block lists inside cells are not supported by the pinned
model and are omitted. Column width, row and column operations use native commands.
A public range provider preserves a focused native table cell against delayed
cursor-only selection notifications; leaving that cell or changing tools retains
native clearing. Owned move/resize/rotate gestures use pointer capture and native
end paths so releasing outside Notes cannot leave an interaction running.
The header's Attach button inserts images, videos and audio directly into the
same sheet using the pinned public image and attachment blocks. Files upload
through the existing authenticated media boundary and finalize before insertion;
the document stores only a stable, scope-checked `walkthru-media:<UUID>` reference.
Signed URLs and file bytes are never written into the Notes document. Private
and public readonly viewers resolve their own authorized media and retain native
playback controls. Files are limited to 100 MB, with unsupported formats reported
before upload. Each sheet supports 100 distinct file references, including undo
history; insertion checks the limit before changing the document. The current
native players load complete blobs rather than streams. Player key events remain
inside the media controls and cannot reach cached text or canvas shortcuts.

The compact header uses an accessible sync indicator: green after an acknowledged
save, yellow while edits or uploads are pending, and red for failures. Clicking it
shows bounded details and a retry action. Native pending updates cannot claim an
acknowledged save. Garbage-collected connector-history markers contain no value;
validation skips those markers while continuing to reject malformed actual values.
Alternative engines from the research are design references, not competing
document models installed in the same editor.

The pinned BlockSuite release carries the [MPL-2.0 license](https://github.com/toeverything/blocksuite/blob/v0.22.4/LICENSE);
its npm manifests still label packages MIT. The runtime includes the actual
release license and links to that unmodified upstream source. Yjs is MIT licensed.
Preserve generated third-party notices when distributing the runtime. Notesnook and premium table products are references;
their application code and premium features are not copied into this integration.

## Build and maintenance

From the repository root:

```sh
export PATH=/workspace/.tools/notes-node/node_modules/node/bin:$PATH
npm ci
npm run dev:web
npm run verify
npm run lint
```

The cloud integration uses isolated Node 22 and Playwright 1.62.1 with its bundled
Chromium; the pinned BlockSuite icons package declares Node below 23. Keep the
older app/browser tooling available. Do not use a personal profile or custom
browser binary.

Development and production builds first build shared contracts, then the engine
into ignored `apps/web/public/notes-engine`, then Next. The engine's pinned
packages, public providers, model versions, server validation and import rules
must be updated together when upgrading BlockSuite. Verify the complete emitted
snapshot against server validation and test native editing and reloads in the
bundled browser before accepting an upgrade. Keep the engine capability catalog
aligned with the toolbar; a visible control must execute a real native command.

## Agent access

The existing `walkthrough_read` tool projects Notes as bounded semantic text and
content metadata. It excludes raw Yjs updates, retained legacy documents and
private media URLs. All Notes content, shape and table edits, deletion, formatting
and transient tool or viewport changes remain browser-only, pending the owner's
agent write/delegation decision. Discovery remains the existing five-tool catalog.
Follow `docs/agent-native.md` when adding a future tool, maintaining runtime validation,
authorization, cancellation tests and `/auth.md` in the same change. AgentID
remains disabled by default and durable Auth.md grants remain unimplemented.

Notes toolbar actions are icon-only at every width. They share `ToolButtonTooltip`
with the main viewer toolbar: the same appearance on hover or keyboard focus,
with accessible button names retained. Numeric zoom and size settings stay visible;
menus retain option labels. Tooltip triggers preserve direct grid/flex button
placement and native text selection. Expanded Notes tooltips stay inside the
native modal top layer; touch activation leaves no tooltip covering the tools.
Hover labels remain readable while the pointer crosses the gap or rests on them.
Floating formatting labels use the selection layer as their canvas boundary.

## Eraser behavior (2026-10-15)

Notes uses Survey PR809 (`52beb3396d45fadc6c45e3a7cd7075ad9b2b43e7`) as the inspected interaction reference. Partial mode subtracts a swept circular region from the painted pen/highlighter outline. Remaining islands retain one native stroke ID, stacking order, style and original points. Whole mode removes all islands of that stroke. Shapes, lines, callouts, rendered text objects and media erase atomically on contact; empty hollow shape interiors and blank writing areas do not count. One gesture is one history/save transaction. Readonly and newly locked content restore local previews; normal gesture interruptions retain the displayed erase.

The native brush/highlighter model stores bounded normalized `walkthruInk` polygons after its first partial cut. The browser import validator and authorized server save validator check current and retained Yjs values, their location, coordinates and complexity. Old ink has no new field until edited. Native transformations and readonly loading preserve the same document representation. Bundled polygon clipping and its pinned upstream license are included in the runtime notices.

The main PDF's authored annotations share the sweep behavior and existing authorized batched history path. Its existing screen-pixel radius setting remains compatible; Notes uses a model-unit diameter with a zoom-scaled cursor. Imported source-PDF annotations remain on their separate edit/history contract: select + Delete can hide supported imported marks, but the eraser does not partially cut imported source markup.

These are browser editing changes. The existing validated agent read/navigation tools remain unchanged; no agent write grant or delegated authentication is introduced.
