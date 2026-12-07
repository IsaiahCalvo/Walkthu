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
| Home (signed in) | done | local Supabase, made-up owner/member/viewer |
| Nodes, media, audio, templates | done | Nodes on a shared walk; templates 1-limit; media/audio UI on node card |
| Share / guests / company | done | Share dialog, Invite tab, claimed viewer vs editor; company sign-in still copy-only |
| Settings / billing | done | General / Nodes / Capture & Audio / Subscription (Free) |
| Competitor compare | done | five earlier issues plus Procore; SiteAudit noted on #758 |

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

## Click counts (signed in, local)

| Goal | Clicks | Notes |
| --- | --- | --- |
| Sign in → Home | 1 | email + password, then Sign in |
| Home → open a walk | 1 | row click |
| Upload a plan | 1 | Upload a plan file input; viewer auto-opens (~1.5 s) |
| Place a Node | 2 | Node tool + click on plan |
| Rename walk on Home | 3 | ⋯, Rename…, Enter |
| Share walkthrough dialog | 2 | Share icon, then Share walkthrough |
| Invite by email (UI) | 3 | Share, Share walkthrough, Invite by email |
| Settings | 1 | sidebar Settings |
| Templates → New | 2 | Templates, then New template (blocked after 1 on Free) |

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
- https://github.com/IsaiahCalvo/Walkthu/issues/824 [Audit-UI] Settings Display name / Email not labelled
- https://github.com/IsaiahCalvo/Walkthu/issues/825 [Audit-CrossApp] Projects could not load
- https://github.com/IsaiahCalvo/Walkthu/issues/826 [Audit-Feature] No other-user presence on a walk
- https://github.com/IsaiahCalvo/Walkthu/issues/827 [Audit-Feature] Second window misses live Nodes
- https://github.com/IsaiahCalvo/Walkthu/issues/828 [Audit-Compare] Procore punch colors / published layers
- https://github.com/IsaiahCalvo/Walkthu/issues/829 [Audit-Feature] Invite actions 404 (missing from Vite action registry)
- https://github.com/IsaiahCalvo/Walkthu/issues/831 [Audit-Feature] Guest edit on, anonymous sign-in off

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

## Pass 20–22 — local auth, signed-in Home, two users, share, settings (2026-12-07)

Local stack (not production / Nightly):

- Overlay `supabase start` from `/tmp/walkthu-sb` (CLI 3.5, `[local_smtp]`, Survey `walkthru`-schema migrations skipped). API `http://127.0.0.1:54321`. Realtime container healthy.
- Vite `http://127.0.0.1:3000` with gitignored `.env.local` pointing at that API, schema `public`.
- Made-up users: owner@walkthru.test (owner), member@walkthru.test (editor share), viewer@walkthru.test (viewer share). Passwords only in `/tmp/local-audit-users.json`.
- Claimed `walkthrough_shares` by user id. Walk `7e93a045-50d3-496c-8ff3-cf23fe75345b`, later renamed **Collier lobby walk**.

### Signed-in surfaces

- Home: empty then 1 walk after PDF upload. Upload a plan → `/walkthroughs/<uuid>` in **~1546 ms**. Sign-in **~1964 ms**. Home reload **~972 ms**.
- Row menu: Open, Rename…, Duplicate, Share…, Delete…. Enter in Rename stays on Home and the row reads the new name (#379 holds locally).
- Projects: **Could not load projects. Try again.** (`/api/suite/projects` needs Plot).
- Templates: created **Collier punch kit**. Then **1 template · Free plan limit reached** and coral **Upgrade to Pro**. Matches Subscription Free **2 walks / 1 template**. #609 gate is now a real Upgrade control.
- Settings General: Display name + Email (email locked). Sharing defaults (expiry chips, watermark, download). Sessions. Save bar always present with **No changes**.
- Settings Nodes: visible categories 5/6/8/10.
- Settings Capture & Audio: bitrate, auto-pause, photo size, transcription Auto/Offline/Cloud. Device-local pack **Not shipped**.
- Settings Subscription: Free / Pro $12–$24.99 / Enterprise $20/user. Free lists 2 walks / 1 template.
- Phone 390 Settings: save bar covers **Default expiry** chips (#531 still true).
- Phone 390 account menu: Settings and Sign out **44×214** (#620 holds). Desktop Sign out still ~28px tall (mouse, as original).

### Share and roles

- Share icon opens a menu: Share walkthrough, Download PDF, Print, Download node list, Send to Plot, Send to Survey, Download job file. **2 clicks** to the dialog.
- Share walkthrough dialog: Public link, Invite by email, Guest edit. Public link Create link + expiry. Invite copy is clear (Viewer / Editor, Send invite). Listing invites showed **Couldn't reach the server** locally (`orUnreachable` around the list action). Viewer with a claimed share sees **View only. Ask the owner if you need to edit.** and no Node tool. Editor sees Start + Node tool.

### Two users, same walk

- Member Home lists the shared walk after the share is claimed. Viewer Home lists it too.
- Owner placed Node 2 (Conference A) then Node 3 (Warehouse). Member still showed two Conference A pins after **8 s**. Viewer later loaded two pins on a full navigation. Local Realtime container was healthy. No other-user names or avatars on the plan.
- Node card rename: fill **Lobby leak**, Enter keeps the card open with that title. Escape closes it.
- Undo after placing a Node: control not disabled.
- Side-by-side videos: `220-side-by-side.mp4`, `221-side-by-side.mp4`.

### Compare (public pages + this local walk)

- Procore: punch on drawings with status colors and personal vs published layers. Walkthru Nodes are capture pins (category, notes, photo, audio), one Default layer.
- Fieldwire: still #755 (assign / due / status). Live markup + punch reports remain more obvious; Walkthru has no presence chips.
- OpenSpace: still #754. This signed-in walk is a 2D PDF + manual Nodes.
- SiteAudit: checklist + photo-per-item, closer to SiteCapture than to Walkthru category kits. Noted on #758.

### Closed UI rechecks

| Issue | Local result |
| --- | --- |
| #379 Enter also opens the walk | **Holds.** Enter on Rename walkthrough stays on Home. |
| #384 Undo grey after Node drag | Partial: after *place*, Undo is enabled. Drag not retested. |
| #531 Settings save bar covers Delete | **Still.** At 390 the bar covers Default expiry. |
| #609 Free Create after 1 template | **Holds.** Limit reached + Upgrade to Pro control. |
| #620 Phone Settings/Sign out 28px | **Holds on 390×844:** both rows 44px. |
| #645 Invite email + viewer | Viewer-only banner works on a claimed viewer share. Invite list 404s (#829). Mailpit unused for this mail. |

Do not sign in to production or Nightly.

## Pass 24 — #827/#826 vs Survey #2167 (local stack check)

Survey #2167 closed as a local-stack artifact: unofficial Realtime with a 55-char hyphenated plaintext JWT → websocket 500. Official `supabase start` uses an 88-char encrypted secret; Survey strokes then landed in 13–58 ms.

This Walkthru VM:

- `_realtime.tenants.jwt_secret`: length **88**, base64 only, **no hyphen**, prefix `iNjicxc4…` (same family as Survey’s official secret). Did not print the secret.
- Realtime container healthy. Websocket `ws://127.0.0.1:54321/realtime/v1/websocket` opened and did not close.
- Join of `annotation-comments:<walkId>` got **`phx_reply` `status: ok`**.
- Publication `supabase_realtime` has only `public.annotation_comments`. `nodes` is not published.
- Client subscribe is only `comments-store.ts` (Comments rail), `table: annotation_comments`, `presence.enabled: false`. No Node join. No presence table.
- Owner placed Node 4; member still missing it at 5 s.

**Not the Survey #2167 cause.** #827 and #826 stay open as product. Comments on both issues.

Evidence: `224-ws-frames.json` (JWT stripped), `224-owner-after-node.png`, `224-member-after-5s.png`.

## Pass 25–26 — fake mic Start, Node photo, Mailpit invite

- Chromium `--use-fake-device-for-media-stream` + `/tmp/fake-mic.wav`. Start → Pause / Stop Walkthrough. Take saved **00:02**, dated Dec 7, 5:05 AM. Waveform + play triangle. Transcription copy is honest on Free (“isn’t turned on yet”). Summary: “Transcribe the audio to generate a Summary.”
- Node **Add media** → coral PNG. Thumbnail `collier-node-photo.png` **1/1** on the Node card. Works.
- Invite: `listShareLinksAction` 200; `listWalkthroughInvitesAction` **404**. Module missing from `SERVER_ACTION_MODULES`. Filed #829. Mailpit total **0**. Walkthrough invites use Survey `send-email`, not Auth SMTP.

## Pass 27 — idle probe while master is still ea1562ff

`origin/master` still `ea1562ff`. Rechecked `_realtime.tenants.jwt_secret` on the running official stack (`supabase_db_Walkthrough`): length **88**, no hyphen, prefix `iNjicxc4`. Publication still `public.annotation_comments` only. #827/#826 stay open.

Share:

- **Public link** Create link **~97 ms**. Unsigned window opens **Read-only share view** with Nodes. No Node tool. Works.
- **Guest edit** tab is on (`guest-edit-links` defaultOn). Make link **~60 ms**. `/guest` join then: **Guest sign-in is not open right now.** Committed `supabase/config.toml` has `enable_anonymous_sign_ins = false`. Filed #831.
- **Invite by email** still #829.

Home **Duplicate**: toast **Could not duplicate the walkthrough.** Local public schema has no `duplicate_walkthrough` RPC (only `walkthru.duplicate_walkthrough` in skipped Survey-schema migration `20261115220000`). Treating as local stack, not a new product issue.

Settings is `/?section=settings`, not `/settings`. Sessions lists **This browser / owner@walkthru.test / This device / Active now**.

## Watch

3-hour watch on `origin/master` started 2026-12-07 05:10 UTC.

At 05:22 UTC master moved `ea1562ff` → `e2712a0f` **KAL-906 Walkthru phone app: follow Survey's phone layout (#732)**. `apps/mobile` only.

Recheck (code, no Expo device this pass):

- #785 Pin label gone (glyph-only “Place nodes”). Not closed pending a screenshot.
- #823 Back/Sync now 44×44; Record painted 30; Home New compact 28. Still open.
- #802 still no native zoom plus/minus.
- #784 Settings still Account/Sync/About.
- #788 first Survey-layout pass; still a separate app.
- #789 Templates still read-only on the phone.
- #809 / #827 web: not in this commit.

New baseline `e2712a0f`.

## Pass 28 — idle probe (master still e2712a0f)

- Audio **Play** works: `currentTime` 1.47 of 2.46 s, Pause appears, waveform at 00:01. Pause returns Play.
- Share menu: Share walkthrough, Download PDF, Print, Download node list, Send to Plot, Send to Survey, Download job file (.kvjob).
- **Download PDF** `Collier lobby walk (annotated).pdf` in **253 ms**, 13 314 bytes, PDF 1.7, **2 pages**, annotations present.

No new issue. Playback leftover from pass 26 is closed.

## Pass 29 — idle probe (master still e2712a0f)

- Download node list: `Collier lobby walk - nodes.csv` in **63 ms**, 453 bytes, 6 rows (Lobby leak, Node 1, 3, 4, 5…).
- Send to Plot / Send to Survey: **Could not load projects. You can still save a local job file.** Same as Home Projects (#825). Commented there. Not a new ticket.

## Pass 30 — comments live vs Nodes (#827 control)

Owner and editor both had Comments open. Owner posted **Lobby camera still blocked**. Editor saw **Owner Collier · Just now** in **2 ms**. No reload.

That is the Survey-#2167 contrast: this stack’s websocket actually delivers. Comments are in `supabase_realtime`. Nodes are not. #827 and #826 stay open. Commented on both.

## Pass 31 — idle probe (master still e2712a0f)

Download job file `.kvjob` in **180 ms**, 2906 bytes, `sourceApp: "walkthru"`, `library.json` `[]` (6 Nodes, all uncategorized — skipped as plain nodes). Closed #655’s Send-to-Plot warning was not captured on this download path. Commented on #798. Did not reopen #655.

## Pass 33 — closed UI recheck (master still e2712a0f)

- #531 at 390×626: Delete this account sits above the save bar. Still closed.
- #620 at 390: Settings and Sign out **44 px**. Still closed.
- #379: Rename Enter stays on Home. Still holds.

## Watch end (2026-12-07 08:10 UTC)

`origin/master` stayed `e2712a0f` after the 05:22 KAL-906 move. No second product commit in the 3-hour window. Web issues #827/#826/#829/#831 unchanged by that native-only merge.

## Watch 2 (2026-12-07 08:11–11:11 UTC)

New 3-hour watch. Baseline `e2712a0f`. Timer `/tmp/audit-watch2.sh`, session `audit-watch2`. Vault testers only. No product code, no deploys.

First tick (08:11–08:17): `origin/master` still `e2712a0f`. No fix claims to close. Ran probes 1–8.

### Probe 1 — competitors (public docs/videos)

| App | Walk / record / pin / report | Walkthru extra clicks / missing |
| --- | --- | --- |
| SafetyCulture (Mitti) | Template → Start inspection → required Qs + photo → Complete = branded report | Missing checklist, actions, due dates, branded report. Photo is 4 clicks. Filed #845 |
| Fieldwire | Tap plan → one task card (assignee, due, photos) → PDF | No assign/due/status (#755). Photo +2 clicks. Commented |
| OpenSpace | 360 camera walk, auto-map in ~15 min | Every room is Node+click (200 clicks / 100 rooms). Commented #754 |
| Procore Observations | 7 steps to pin on a drawing; pin color = status | Walkthru is 2 clicks but no status color. Commented #828 |

### Probe 2 — icon-only

Desktop walk chrome is icon-only except coral **Start**. Close tab **17×17**. Tools **28×28**. Filed #847.

### Probe 3 — pens / handles (Survey / Plot parity)

| | Walkthru web | Survey (source comments) | Plot |
| --- | --- | --- | --- |
| Visual grabber | 12.5 px (`HANDLE_RADIUS` 5.5 + 1.5 ring) | same module | not on this VM |
| Mouse hit pad | ≥20 px | same | — |
| Pen pad | 32 px | same | — |
| Touch pad | 44 px | same | — |
| Stroke | red freehand on signed-in walk looks smooth (~61 FPS idle) | — | — |
| Select stroke amid 100 pins | click hit a Node, handles empty | — | — |

Did not file a handles-size miss (parity is copied from Survey). Dense-pin steal belongs with #844.

### Probe 4 — zoom

Plus → **169%** in 199 ms. Ctrl+= → **556%**. Ctrl+0 fits. Ctrl+wheel zooms to cursor; percent chip can stay **98%**. Plain wheel pans. Filed #849.

### Probe 5 — undo/redo

Place Node: Undo on. Undo removes it. Redo restores. Reload: **both disabled**, pin still there. Filed #846.

### Probe 6 — 100-Node report

Seeded 94 extra pins (audit only). Download PDF: 2 pages, overlapping labels, **no photos**, `/CreationDate` is the source PDF. CSV 102 rows, `Talked about at` empty. Filed #844.

### Probe 7 — a11y

Tab ×28 leaves the walk and shows Home. Undo contrast 3.13:1. Filed #848.

### Probe 8 — slowness (>1 s)

| Action | ms | Note |
| --- | --- | --- |
| Open walk → `#pdf-page-0` | **1001** | details initial ×2 + full. Commented #769 |
| Add Node | <700 with wait | under 1 s product |
| Upload photo | script wait | not flagged |
| Record start/stop | UI wait | Transcribe disabled on purpose |
| CSV | **55** | |
| PDF | ~30–530 | includes 500 ms wait |

No issue closed. #827/#826/#829/#831/#824/#825 unchanged (master did not move).

Evidence: `qa-evidence` `e960b64d` `evidence/audit-web-app/235-*` and `236-*`.

### Tick 2 (08:19 UTC)

`origin/master` still `e2712a0f`. No closes.

New probe: find a named pin on the 100-Node walk.

- Search (`Audit pin 050`): **No results found** (PDF text only). 828 ms.
- Annotations: **No annotations yet** while pins fill the sheet.
- Home search: **No walkthroughs match.**
- The pin exists; click by `aria-label` opens the card.

Filed [#850](https://github.com/IsaiahCalvo/Walkthu/issues/850).

390×844 recheck: zoom plus/minus/percent still only in the **View** card. Commented #809 and #802. Direct walk URL open **1527 ms**. Commented #769.

Landscape 844×390 uses desktop chrome (zoom rail 32% visible). Not filed (differs from portrait tablet #842).

Evidence: `qa-evidence` `12b2dd9c` `238-*`.

### Tick 3 (08:20 UTC)

`origin/master` still `e2712a0f`. No closes.

View → **Hide** (aria-label Hide all marks): toast **Marks hidden**. **103/103** Nodes still visible. Filed [#851](https://github.com/IsaiahCalvo/Walkthu/issues/851). Commented #810 (word is still Hide). Hide click 296 ms. Open walk 1516 ms.

Evidence: `qa-evidence` `293d995c` `239-*`.

### Tick 4 (08:21 UTC)

`origin/master` still `e2712a0f`. No closes.

Node drag: Audit pin 050 moved 80×60 px in 304 ms. Undo restored the exact box (468 ms). Redo put it back. In-session history works; reload still empty (#846). Commented. Desktop pin hit target **21.5 px** (under 44). Filed [#852](https://github.com/IsaiahCalvo/Walkthu/issues/852).

Evidence: `qa-evidence` `4fb709f3` `240-*`.

### Tick 5 (08:22 UTC)

`origin/master` still `e2712a0f`. No closes.

Rename on a Node popup: the name input’s `aria-label` is **Tag** (placeholder Untitled node). Filed [#854](https://github.com/IsaiahCalvo/Walkthu/issues/854). Title **Lobby leak 050** survived reload (1457 ms). Search still No results (#850). Click on pin 050 opened pin 061 (overlap). Commented #852.

Evidence: `qa-evidence` `15985043` `241-*`.

### Tick 6 (08:23 UTC)

`origin/master` still `e2712a0f`. No closes.

Comments rail: **+ Comment on page 1**. Existing thread is on Sheet 1, not on Lobby leak 050. Node card has no comments. Filed [#855](https://github.com/IsaiahCalvo/Walkthu/issues/855). Category dropdown is only **No category** (local walk has no types — not filed). Open comments 508 ms. Open walk 1462 ms.

Evidence: `qa-evidence` `01ac5bb5` `242-*`.

### Tick 7 (08:24 UTC)

`origin/master` still `e2712a0f` (watch fetch at 08:23:27). No closes.

Shift+? opens Keyboard shortcuts. **Pan** is listed twice (P, then Add key). Pen has no default key. Filed [#856](https://github.com/IsaiahCalvo/Walkthu/issues/856). List still cuts off — commented #782. Share menu opens in 440 ms (Share walkthrough / PDF / Print / CSV / Plot / Survey / kvjob).

Evidence: `qa-evidence` `b411a060` `243-*`.

## Next

- Keep watch2 until 11:11 UTC. Each tick: fetch master, recheck open issues only if SHA moved, else one new probe.
