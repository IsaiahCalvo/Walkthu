# Walkthru web app audit notes

Auditor: Grok (Cursor cloud agent) for Isaiah Calvo.
App: Walkthru web, run locally in this VM. No production or Nightly sign-in.
Branch: `audit/web-app` (notes only). Evidence on `qa-evidence` under `evidence/audit-web-app/`.

## Pass log

### Pass 0 — setup (2026-12-07)

- Started from `origin/master` (`ea1562ff`).
- No existing `[Audit-…]` issues. `audit` label created.
- Local run: Vite SPA at http://localhost:3000. No Supabase in this VM, so signed-in Home, nodes, share, recording, and settings cannot be live-tested. `/try` and signed-out landing / auth / legal can.
- Sample file: `/tmp/collier-test-site.pdf` (two-page made-up floor plan).

### Pass 1 — signed-out landing, auth, empty /try (desktop 1440/1280, phone 390/430, landscape 844×390)

Covered:

- Landing: 1 click to `/try`. Sign in / Create account. Footer legal links.
- Sign in, Create account, Forgot password (submit with made-up you@example.com), Company sign-in screen (did not continue to Entra).
- Empty `/try` at all five sizes.
- Upload PDF: auto-opens the viewer (0 extra clicks after Open a PDF). Good.

Findings filed or commented:

- Landscape 844×390 landing clips “Try it with no account”.
- Landing always names Google and Microsoft; Sign in only shows email/password + company when OAuth is off.
- Reset “success” lands on `/auth?error=` and uses the red error box. Comment on #689 plus a dedicated issue.
- Two identical coral “Open a PDF” buttons on empty `/try`.
- #695 still true locally (`user-scalable=no` in `apps/web/index.html`).
- #689 still true: Forgot password ~238px below the password field at 390; no show-password on create.

### Pass 2 — /try viewer tools, rails, share, bookmarks, search, phone viewer

Covered at 1440, 1280, 390, 430, 844 landscape:

- Toolbar hover: Select shows “Rectangle Select V”. Start has **no tooltip**.
- Node / Start / Share walkthrough correctly toast that an account is required (good).
- Pages rail: two thumbnails, jump to page 2 works.
- Search: “Lobby” finds 1 of 1 and highlights on the plan (good, 2 clicks).
- Bookmarks: Add Bookmark opens a form; page field is only `sr-only` labeled, so a filled “1” looks unlabeled; Create Bookmark and Add Bookmark are both coral.
- Annotations list stayed empty (strokes may have hit overlapping rails in the script; not filed as a product bug).
- Notes / Media / Audio / Summary on /try: same honest “part of an account” empty state.
- Layers: PDF opacity chips + Default layer.
- Share menu on /try: Share walkthrough, Download PDF, Print. Share walkthrough is first and only toasts.
- Delete confirm names the file and says it cannot be undone (good).
- Phone 390/430: annotations panel covers the plan; Sign in + Start both coral; CSV save control 32px (#684).
- Phone landscape 844: chrome is crowded (format bar + rails + Sign in/Start).

### Pass 3 — competitor compare (public pages, 2026)

Walkthru’s own research (`.planning/research/FEATURES.md`) and public pages agree:

- Fieldwire: tasks on drawings with assignee, due date, open/in-progress/verified. Walkthru Nodes are capture (category, tag, photos, notes, audio), not a punch workflow.
- CompanyCam: every photo is GPS- and time-stamped. Walkthru does not show that on /try media (account-gated) and the research doc still lists GPS as deferred.
- OpenSpace: 360 walk auto-mapped to the plan. Walkthru is 2D PDF + manual nodes. Different category; still more obvious for “walk the site.”
- Bluebeam: Markup List with status, Tool Chest, calibrated measure, Studio live review, revision compare. Walkthru has tool sets, an annotations list, and measure, but no markup status/replies, no sheet compare, no live Studio.
- SiteCapture / inspection apps: required-photo checklists. Walkthru Templates are category kits, not inspection forms.

Signed-in Home, live sharing, recording, templates, billing: still blocked (no local auth). Do not use production.

## Feature coverage checklist

| Area | Status | Notes |
| --- | --- | --- |
| Landing (signed out) | done | 1440, 1280, 390, 430, 844ls |
| Sign in / create / forgot / company | done | no live accounts |
| Privacy / Terms | done | local pages render |
| /try file picker | done | duplicate Open a PDF |
| /try viewer: tools, rails, pages, search | done | Highlighter, arrow, callout, ellipse, polygon, polyline, eraser, laser, text, pan, select |
| /try measure scale | done | Preset dialog OK; calibrate flow unguided (#780) |
| Keyboard shortcuts | done | `?` opens list; clips mid-row (#782) |
| /try share / export | done | Download PDF saved annotated file. Print clicked (no dialog in headless). |
| /try insert image / stamps | done | Image places; Stamp stays on (#801). Picker clips (#800). |
| /try View card / rotate / duplicate | done | Fit width/height, Double, Dark, Hide marks (#810), rotate, duplicate 1/3 |
| /try Transform panel | done | Unitless PDF points (#808) |
| Phone web zoom | done | Behind View chevron (#809) |
| Home (signed in) | blocked | needs local auth |
| Nodes, media, audio, templates | blocked | /try toasts for nodes; signed-in cards untested |
| Share / guests / company | blocked | /try share asks for account |
| Settings / billing | blocked | |
| Competitor compare | done | five [Audit-Compare] issues |

## Click counts (signed out)

| Goal | Clicks | Notes |
| --- | --- | --- |
| Landing → mark up a PDF | 2 | Try it (1) + Open a PDF (1); viewer auto-opens |
| Landing → Sign in | 1 | |
| Sign in → reset password | 2 | Forgot password is far from the field |
| Place a Node on /try | 2 | Node tool + click; then a toast, no node |
| Start recording on /try | 1 | toast |
| Share on /try | 2 | Share icon + Share walkthrough; toast |
| Download PDF on /try | 2 | Share icon + Download PDF; file named `(annotated).pdf` |
| Place a text note | 2 | T then click; type; click away |
| Fit page after zoom | 0 extra | Ctrl+0, or View → Fit page |
| Rotate a page | 3 | Right-click, Rotate page, Rotate right |
| Duplicate a page | 2 | Right-click, Duplicate page |
| Phone zoom in/out | 2 | Chevron (View) then plus |

## Issues this run

New (label `audit`):

- https://github.com/IsaiahCalvo/Walkthu/issues/733 [Audit-UI] Two Open a PDF buttons
- https://github.com/IsaiahCalvo/Walkthu/issues/734 [Audit-UX] Reset success shown as red error
- https://github.com/IsaiahCalvo/Walkthu/issues/735 [Audit-Mobile] Landscape home clips Try it
- https://github.com/IsaiahCalvo/Walkthu/issues/736 [Audit-UX] Home names Google/Microsoft, Sign in does not
- https://github.com/IsaiahCalvo/Walkthu/issues/737 [Audit-Mobile] Phone Try crowding
- https://github.com/IsaiahCalvo/Walkthu/issues/738 [Audit-UI] Bookmark form unlabeled page + two coral buttons
- https://github.com/IsaiahCalvo/Walkthu/issues/739 [Audit-UX] Share menu leads with account-only row
- https://github.com/IsaiahCalvo/Walkthu/issues/740 [Audit-UX] Start has no tooltip
- https://github.com/IsaiahCalvo/Walkthu/issues/754 [Audit-Compare] OpenSpace 360 auto-map
- https://github.com/IsaiahCalvo/Walkthu/issues/755 [Audit-Compare] Fieldwire assign/due/status
- https://github.com/IsaiahCalvo/Walkthu/issues/756 [Audit-Compare] Bluebeam Markup List / compare / Studio
- https://github.com/IsaiahCalvo/Walkthu/issues/757 [Audit-Compare] CompanyCam GPS+time stamps
- https://github.com/IsaiahCalvo/Walkthu/issues/758 [Audit-Compare] SiteCapture inspection templates
- https://github.com/IsaiahCalvo/Walkthu/issues/771 [Audit-UI] Measure length label covers plan text
- https://github.com/IsaiahCalvo/Walkthu/issues/776 [Audit-Feature] Cloud drag draws a line
- https://github.com/IsaiahCalvo/Walkthu/issues/780 [Audit-UX] Calibrate with a line has no next-step instruction
- https://github.com/IsaiahCalvo/Walkthu/issues/781 [Audit-Feature] Arrow marks listed as Line
- https://github.com/IsaiahCalvo/Walkthu/issues/782 [Audit-UI] Keyboard shortcuts list cuts off mid-row
- https://github.com/IsaiahCalvo/Walkthu/issues/800 [Audit-UI] Stamp picker still cuts off the last review stamps
- https://github.com/IsaiahCalvo/Walkthu/issues/801 [Audit-UX] Add an image leaves Stamp on
- https://github.com/IsaiahCalvo/Walkthu/issues/808 [Audit-UX] Transform X/Y/W/H have no unit
- https://github.com/IsaiahCalvo/Walkthu/issues/809 [Audit-Mobile] Phone web zoom is behind a View chevron
- https://github.com/IsaiahCalvo/Walkthu/issues/810 [Audit-UX] View Hide hides marks, not chrome

Comments (new facts only): #689, #695, #684, #678, #729, #757, #756, #490 (highlighter works on /try), #737 (390 still stacked), #771 (area + perimeter labels), #516 (stamp names readable; clip remains), #735 (Try it visible at 844ls this pass), #745 (1400% on /try), #802 (web zoom is in View chevron), #809 (844ls still shows zoom rail).

## Pass 5 — scale, remaining markup tools, shortcuts (1440 / 1280 / 390 / 430 / 844ls)

Covered:

- Set scale dialog (preset 1/4" = 1' + Calibrate with a line). Dialog itself is clear.
- Calibrate with a line: dialog and chip vanish, no “click two points” copy, drawn line reads “in (no scale)”, finish is a tiny checkmark. Filed #780.
- Highlighter (H): yellow stroke draws on /try. Closed #490 not reproducing. List groups it correctly.
- Arrow (A): draws with a head. Annotations list files it as Line. Filed #781.
- Callout: “Need power here” with a leader appears while typing (not filed; Escape was used to leave the field).
- Layers: PDF opacity chips + Default layer + honest “hidden layers left out of exports.” Add layer on phone still under 44px (#684).
- Insert group: Add an image + Stamp. Stamp hint “Click the page to stamp” is good.
- Keyboard shortcuts (`?`): 49 rows, ~1850px of content in a 640px card. First paint cuts Measure perimeter. No toolbar help button. Filed #782.
- Pinned tools hover: “Pen · 3 pt” is readable. Screen-reader label still says “3 points” and `#ff0000` (not filed).
- Phone 390 viewer: Sign in + Start still stacked (#737). Landscape 844 shortcuts card is taller than the screen.

Works as labeled: Highlighter, Arrow draw, Stamp hint, Layers copy, Pages, Search (earlier pass).

## Pass 6 — area, angle, highlight text, undo, search

Covered:

- Measure area: 5 clicks to close a polygon, labels **4.3 sq in (no scale)**. Works. Label overlaps room names — commented on #771.
- Measure angle: 3 clicks, **89.1°**. Works. Scale chip correctly hidden for angle.
- Undo (Ctrl+Z): rectangle removed. Works.
- Highlight text: hint “Drag across the page’s words” + Highlight/Underline/Strikeout/Squiggly. Drag over empty space does nothing (correct). Drag over Search’s “Lobby” hit creates a Text highlights / Lobby row. Works as labeled.
- Highlighter (freehand) vs Highlight text (words) are different tools in different groups — easy to mix up, but both work. Not filed.
- Search finds Lobby 1 of 1. Aa / ab still unlabeled at 1440 — commented on #684.
- Laser / Ruler: not in the Insert flyout on local `/try` (likely feature flags). Not filed.
- Fit page Ctrl+0: already at 100%, no visible change.

## Pass 7 — empty search, perimeter

Covered:

- Empty search: “No results found” for `xyzzy-no-room`. Clear. Aa/ab still unlabeled (#684).
- Measure perimeter: 3 clicks + Enter. Labels **6.15 in (no scale)** on Conference A. Works. Overlap commented on #771.
- Stamp picker names: not re-opened this pass (Insert/Text click did not land on Stamp). Closed #516 already covered cut-off names.

## Pass 8 — ellipse, eraser, polygon, insert image

Covered:

- Ellipse: drag draws a clean red oval. Works.
- Pen + Eraser: eraser has two unlabeled mode chips (whole vs partial) and a 20 pt size. Dragging over the pen stroke removes it and leaves the ellipse. Works.
- Polygon: 5 clicks (close on first point) draws a rectangle in Lobby. Works.
- Insert image: file picker opens (`Add an image`). A 1×1 test PNG was not visible on the plan; UI still showed Stamp’s “Click the page to stamp.” Inconclusive, not filed.

## Pass 9 — polyline, stamp picker, insert image

Covered:

- Stamp picker: names now full (closed #516). Popover still clips REVISED; REJECTED / AS-BUILT sit below with no scroll cue. Filed #800.
- Add an image: 80×80 coral square appears on the plan. Stamp stays armed, so the next click places EXISTING. Filed #801.
- Polyline: 3 clicks + Enter produced a single straight line, not two segments. Clicks may have missed the page; not filed.

## Pass 10 — polyline, eraser labels, laser

Covered:

- Polyline with page-local clicks: L-shaped path in Lobby. Works (earlier single-line result was a missed click).
- Eraser chips are **Full Eraser** and **Partial Eraser** (aria-label). Size 20 pt.
- Laser pointer lives in **Draw tools** (sunburst). Tooltip “Laser pointer”. Drag draws a red trail that fades and is not saved. Works. Ruler still not on local `/try`.

## Pass 11 — ruler

Covered:

- Ruler is last in **Measure tools** (not Draw). Tooltip “Ruler”. One click drops a tick-marked straightedge with 0°, a close X, and a rotate handle. Dragging with Measure length still on draws a straight 1:1 line along it. Works as labeled.

## Pass 12 — 404 and phone Files list

Covered:

- Unknown URL: “This page isn't here” / “The link may be old or mistyped.” / Go home. Clean at 1440 and 390. Works.
- Phone 390 Files: leaves the viewer for the Try list. File row + Delete + one Open a PDF. Honest “only in this browser” copy. Duplicate empty-state Open a PDF remains #733.

## Pass 13 — landing sizes again, create-account rules

Covered:

- Landing at 1440, 1280, 430, 390, 844ls. Try it is on screen at 844×390 in this pass (commented on #735).
- Create account at 430: live password checks (abc ticks small letter / no spaces / not name or email; 12+, capital, number, symbol stay unmet). No show-password remains #689.

## Pass 14 — text box, zoom fit, pan (1440)

Covered:

- Text (T): click places a box, type “Field note: wet floor”, click away commits. Annotations lists **Text boxes** / that text. Works (1 click + type).
- Zoom in to 201%, then Ctrl+0 **Fit page** back to 97%. Works.
- Pan tool: drag moves the plan (Level 2 peeks in). Works. Pan has no letter key (Space hold also pans — pass 15).

## Pass 15–16 — select, View card, rotate, layers, company, 430 rails, focus

Covered:

- Rectangle Select: drag selects the mark, handles + command bar (Border and fill colors, Line, Duplicate, Delete, Properties, More — hover tooltips work) + Transform card.
- Space-hold pan works while a mark is selected.
- View card (gear): Fit width (124%), Double (Level 1 | Level 2), Dark pages (inverts the PDF). Icon-only Fit/Pages have tooltips. Works. 1 click to open.
- Right-click page: Paste / Insert page / Duplicate page / Rotate page / Delete page. Rotate right turns Level 1 90° and keeps the mark. Works.
- Layers: PDF opacity chips + Default layer. Unchanged.
- Zoom in until it stops: **1400%**. Commented on #745.
- Company sign-in at 1440 and 390: copy is clear; did not continue to Entra.
- 430 Notes / Media / Audio / Summary: honest “part of a walkthrough in an account” + Sign in. Panel covers the plan (#737).
- 1280 text format bar: Helvetica / 16 pt / Box labeled; B I U and alignment stay icon-only (#684 class).
- Keyboard: first Tab on landing is Sign in with a visible 2px ring (close-up). Contact also rings. No skip-to-content link (not filed; first control is the main action).

## Pass 17 — phone zoom chrome (390 / 430)

Covered:

- Default phone viewer has no plus, minus, or percent on the plan.
- Page pill `1 / 2` click highlights the number (jump), does not open zoom.
- Chevron next to it is named **View**. One tap opens minus / 34% / plus, Fit, Dark, Hide.
- Filed #809. Commented on #802 (native phone still has none).

## Pass 18 — duplicate page, Hide, fit height

Covered:

- Duplicate page: 2 pages become **1/3**. Works (right-click + Duplicate page).
- View **Hide**: toolbars stay; toast **Marks hidden  Show**. Label is only Hide. Filed #810.
- Ctrl+2 Fit height: View card reads Height. Works.

## Pass 19 — insert blank, Grid, Cover, 844 landscape

Covered:

- Insert page submenu: Blank page above / below / pick size. Blank below makes **1/3**. Works (3 clicks: right-click, Insert page, Blank page below).
- Grid: three tiles, the middle one is the new blank sheet. Works.
- Cover: View card reads Cover; layout looks like a single page. Not filed (need a longer set to judge magazine pairing).
- 844×390 landscape: Sign in and Start sit in one row. Zoom **34%** plus/minus stay on the right rail. Commented on #809.

## Next

- Signed-in Home, nodes, templates, share, settings — still blocked (no local auth). Do not sign in to production or Nightly.
- Local `/try` markup, View, pages, phone zoom, landing, auth, and the five viewports are covered.
