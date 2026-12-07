# One mobile app — target spec

7 Dec 2026. Pass 3. Notes only. No product code. No PR.

This is the picture Claude should converge **both** Walkthru and Survey phones onto. Criterion for every row: a field tech in **gloves**, **one hand**, on a **ladder**, often in **sun**, often **offline**.

Pictures live on Walkthru `qa-evidence`:

- Pass 2 side-by-side: `evidence/audit-mobile/pass2/compare/`
- Pass 3 field overlays: `evidence/audit-mobile/pass3/`
- Pass 4 phone 390 + tablet 820: `evidence/audit-mobile/pass4/compare/` (`1e6bfde3`)

Raw GitHub: https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/

**Owner decision (7 Dec 2026, [PR 732 comment](https://github.com/IsaiahCalvo/Walkthu/pull/732#issuecomment-7472328456)):** on the phone, Settings opens from the avatar, as in Survey. PR 732 already does that and keeps Survey’s 28 px **+ New** in the header. That PR does not change for the field-reach notes.

Field measurements still stand as separate issues (Walkthru `#823`, Survey `#2168`). They are not a reason to restack KAL-906.

## Chrome rules (both apps)

1. **Hit box ≥ 44×44 CSS px**, prefer 48. Visual glyph can be smaller; the tappable box cannot.
2. **Primary actions sit in the right-thumb zone:** the bottom 45% and right 65% of a 390×844 phone. Draw, Record, Pages, Sign in, New.
3. **Dark paper in the sun.** Walkthru’s dark coral/ink stays readable under a bright-sun filter. Survey’s cream/gold home washes to grey.
4. **Pinch stays near 40 FPS** unthrottled, and **does not fall to ~10 FPS** under 6× CPU (Walkthru Expo web stayed at 60; Survey hit 9.6 with a 683 ms hitch). Live zoom is a CSS transform, not a React `setState` of the viewer tree. Keep Survey’s minus / **159%** / plus / Fit.
5. **Offline means keep working.** Banner + local save + sync on reconnect. Signed-in Survey already does this; Continue without an account does not (`#2264`). Walkthru plan is silent (`#863`). Outbox conflicts must ask Keep yours / Keep theirs, not only dead-letter (`#885`).
6. **Background mid-capture keeps the take.** Walkthru already stop-and-keeps when background recording is off (`#634`, closed). Survey flushes marks on `visibilitychange`. Do not discard.
7. **Tablet 820×1180 stays the phone product.** Documents / Projects / Templates, avatar Settings, Record in the thumb zone, hits ≥44. Do not switch `/mobile` to the desktop sidebar (Survey `#2191`). Do not leave Walkthru as a stretched 28 px phone (Walkthru `#842`).
8. **Palm never inks.** Contact wider than 120 CSS px is rejected (Survey already). Walkthru inks it today (`#841`). A `pen` pointer may use pressure; a finger stays fixed width; live ink is smoothed.
9. **`/mobile` is installable.** Linked manifest, `start_url` `/mobile`, real service worker, dark splash. Survey is missing the link and the worker (`#2192`). Walkthru native is a store app; Expo splash should not be white on a dark UI.
10. **Android Back closes the top sheet, then the document, then home.** Never dump an open Notes/zoom/account menu or an in-progress take. Survey Nightly `back-button` already does zoom then History then Documents (`#2261` leftover: flag off + account menu). Walkthru has no `BackHandler` (`#882`). Hardware Back must run the same stop-and-keep as the Back arrow (`#624`).
11. **A shared link on a phone opens the job.** `/shared/` is the walk without an account. `/?guest=` is a name + Join card, not Welcome back. `/invite/` may ask to sign in. The store app claims those HTTPS URLs (Survey today only claims `/invite/` — `#2262`; Walkthru claims none — `#883`). Phone Share mints a guest/invite link, not only an export ZIP.

## Row by row

Each row is the pass-2 comparison table. Winner = the behavior to ship in **both** apps.

### Sign-in — Survey wins (email on screen), Walkthru wins (dark + big OAuth)

![Sign-in](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/signin.png?raw=true)

- **Why:** Gloves cannot hunt a 5-tap logo easter egg for email (`#790`). Survey’s full-width Sign in / Google / SSO is the form. Walkthru’s dark sheet and “saves on this phone” footer survive sun better than Survey’s washed cream dialog.
- **Target:** Dark sheet. Email + password visible. 48× full-width Sign in. Google and Microsoft (and SSO) as 48× rows. Footer: work saves on this phone and syncs when there is signal.
- **Sun:** Survey cream Sign in washes ([pass 3](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass3/survey-signin-sun.png?raw=true)). Walkthru white-on-dark still reads ([pass 3](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass3/walkthru-signin-sun.png?raw=true)).

### Home list — Survey IA, Walkthru New + offline banner

![Home](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/home.png?raw=true)

- **Why:** Search + Last edited + fat rows are how you find today’s job with one thumb. Walkthru’s full-width **+ New Walkthrough** is the right shape for gloves (raise it from 40 px to 48). Keep Walkthru’s “Offline. Local capture remains queued.”
- **Target (owner, KAL-906):** Survey Documents IA on dark paper, **+ New** in the header (this PR’s 28 px chip), search, sort, offline banner.
- **Field leftover:** raise that New chip to ≥44 px (`#823`). Do not restack PR 732 for it.

### Bottom nav — Survey avatar Settings (owner)

![Home reach](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass3/walkthru-home-reach.png?raw=true)

- **Ships:** three tabs (list / Projects / Templates). Settings opens from the avatar, same as Survey. Owner locked this on PR 732.
- **Field leftover:** the avatar is **28×28** in the hard-reach corner ([Survey home reach](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass3/survey-home-reach.png?raw=true)). That is Survey `#2168` / Walkthru `#823` size work, not a KAL-906 layout fight.

### Projects — Survey list + Walkthru suite buttons

![Projects](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/projects.png?raw=true)

- **Why:** Survey’s cards + New project are easier in gloves. Walkthru already has Open in Plot / Open in browser / Send to Plot; add **Send to Survey**. Missing send is `#787`.
- **Target:** Card rows. New project 48×. Plot + Survey + browser as labelled actions, not a tiny ⋮ only.

### Templates — Survey wins

![Templates](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/templates.png?raw=true)

- **Why:** “Edit on the web” is useless on a ladder (`#789`). Survey’s editable list + New template is the job.
- **Target:** Same template editor Survey `/mobile` already has.

### Account menu — Survey contents, Walkthru placement

![Account](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/account.png?raw=true)

- **Why:** Archive / Settings / Sign out / build belong in the product. Owner: they open from the avatar, as in Survey.
- **Target:** Survey’s account menu from the avatar. Field leftover: make that avatar ≥44×44 (`#823` / Survey `#2168`).

### Settings — Survey sections + Walkthru Sync now

![Settings](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/settings.png?raw=true)

- **Why:** Survey has the real settings (profile, annotations, connected services, subscription, privacy). Walkthru’s **Sync now** and version string are what you need when signal comes back (`#784`).
- **Target:** Survey sections on dark paper, plus a 48× Sync now.

### Plan / viewer — Walkthru Record + labelled 44 px rail, Survey zoom/pages/share

![Viewer](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/viewer.png?raw=true)

![Walkthru plan reach](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass3/walkthru-plan-reach.png?raw=true)

![Survey viewer reach](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass3/survey-viewer-reach.png?raw=true)

- **Why:** Record is the job. Walkthru already puts **Record in the thumb zone**. Survey’s Draw/Pan/Shapes sit as **28×28** icons on the left, all in the hard-reach band. Walkthru’s Select / Pin / Draw are **44×44** and labelled.
- **Target:** Bottom-right Record (48×). Labelled 44× rail (Walkthru). Survey page pill, share, undo, and zoom menu. Do not ship Survey’s 28 px icon rail.

### Draw / pen — Survey tools, Walkthru hits

![Draw](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/draw.png?raw=true)

- **Why:** Survey has colour, width, groups, and a stroke that lands. Walkthru is coral-only but the labelled Pen/Line/Arrow/Callout/Eraser row is gloved-finger sized (`#786`).
- **Target:** Survey tool set drawn with Walkthru-sized 44× labelled chips, not 28 px icons.

### Shape handles — Survey wins

![Handles](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/handles.png?raw=true)

- **Why:** Walkthru has no rectangle, so no handles. On a ladder you need fat corner/edge handles, duplicate, and delete. Survey already has them.
- **Target:** Survey handles, ≥44 px.

### Polygon — Survey wins

Walkthru is missing the tool (`#786` / Survey `#2146` for touch-finish).

- **Target:** Survey polygon, with the `#2146` touch-finish fix.

### Pinch-zoom — Walkthru FPS + Survey chrome

![Zoom](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/zoom.png?raw=true)

Videos: [Survey pinch](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/video-mp4/survey-390x844-gestures.mp4) · [Walkthru pinch](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/video-mp4/walkthru-390x844-gestures.mp4)

| App | 390 | 430 | landscape |
| --- | --- | --- | --- |
| Survey `/mobile` | 22.4 FPS | 32.9 | 28.8 |
| Walkthru Expo web | 39.3 | 39.5 | 39.8 |

Pass-3 profile (430, Chrome trace): mean frame 30.1 ms, one **884 ms** long task at pinch start. Time goes to **JS** (`FunctionCall` 1299 ms, `FireAnimationFrame` 912 ms), not layout/paint (4.7 ms Paint, 1 ms Layout). `PdfjsViewerContainer` does `setLiveZoom` + `setLiveGestureFrame` (sometimes `flushSync`) every rAF. Raster is paused mid-pinch; compositor `RasterTask` is only 189 ms.

- **Why:** A plan that hitch-stutters under two gloved fingers is unusable. Walkthru’s image transform stays near 40 FPS. Survey’s minus / 159% / plus / Fit is how you zoom with one hand (`#802` on Walkthru).
- **Target:** Survey zoom menu on both. Pinch path = CSS `transform` only, no React tree render, ≥40 FPS on this VM, no 600+ ms hitch at pinch-start.

### Landscape — keep Record and draw

![Landscape](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/landscape.png?raw=true)

- **Why:** A phone sideways on a plan still needs Record and 44 px tools. Survey landscape chrome is `#2131`–`#2134`.
- **Target:** Same chrome as portrait, thumb-zone Record, no modal eating the sheet.

### Suite hand-off — Walkthru buttons + Send to Survey

![Handoff](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass2/compare/handoff.png?raw=true)

- **Why:** Field tech finishes a walk and sends it. Walkthru already has Open in Plot / Open in browser / Send to Plot. Missing **Send to Survey** is `#787`.
- **Target:** Those three plus Send to Survey, 44× rows.

## Architecture

Walkthru native rewrite vs Survey `/mobile` in a WebView is `#788`. Field spec does not pick a shell. It picks **chrome and frame budget**. Shared `/mobile` is fine if pinch hits the FPS target and hits are 44 px.

## Field conditions (pass 3, this VM)

| Test | Survey `/mobile` | Walkthru Expo web | Spec |
| --- | --- | --- | --- |
| One-handed reach | Left 28 px rail + 28 px avatar in hard reach. Pages in thumb zone. | Labelled 44 px rail still left/hard. **Record in thumb zone.** Settings tab in thumb zone. | Record + Settings + New in thumb zone. Rail 44 px. |
| Gloves 44 px | Viewer: 21 of 31 controls **under 44** (Draw/Pan/Shapes **28×28**). Avatar **28×28**. | Rail tools **44×44**. Record / New / Back **40** px tall. | All ≥44, prefer 48. |
| Bright sun | Cream home/sign-in wash to grey. | Dark paper still reads. Record still visible. | Dark paper. |
| Offline then reconnect | Banner “Live sync is offline” + keep working. After online: “Your changes are syncing.” Marks still there. | Banner “Offline. Local capture remains queued.” | Keep both copies. |
| Background mid-capture | `Page.setWebLifecycleState` frozen→active: canvas still there (4 canvases), URL kept. | Plan still there after freeze. Native: AppState stop-and-keep (`#634` closed). Expo web has no mic. | Keep the take. |

Not a real phone CPU, not a store build, not live sign-in.

## Pass 4 — phone 390×844 and tablet 820×1180 (7 Dec, after KAL-906)

Expo web worktree was merged to `e2712a0f` locally (never pushed). Phone chrome now matches Survey’s Documents / avatar / three tabs. Leftovers are size, tablet, ink, PWA, and pinch-under-load.

### Phone pairs (Survey left, Walkthru right)

| Row | Winner | Why | Picture |
| --- | --- | --- | --- |
| Home | **IA: both. Actions: Walkthru New + offline banner. Hits: neither (28 px).** | After #732 the list, search, Last edited, tabs, and avatar match. Survey’s primary is **Upload**; Walkthru’s is **+ New**. Field job is New. Avatar 28×28 both (`#823` / `#2168`). | [home-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/home-phone.png?raw=true) |
| Bottom nav | **Both (owner).** | Documents / Projects / Templates. Settings from the avatar. Tabs already ≥44. | same |
| Projects | **Survey New project + avatars; Walkthru needs that button.** | Survey has **+ New project** and member chips. Walkthru is a plain row with a chevron, no New (`#787`). | [projects-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/projects-phone.png?raw=true) |
| Account menu | **Survey contents.** | Archive / Settings / Sign out / build. Walkthru has Settings + Sign out only. Owner: avatar placement. | [account-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/account-phone.png?raw=true) |
| Plan / viewer | **Walkthru Record + Survey zoom/share. Rail: labelled 44 px (pass 3), not the shipped 28 px.** | #732 copied Survey’s 36 px unlabeled rail, so Walkthru Select/Draw/Photo are now **28×28** too. Record 30 px tall. Spec still wants 44 px labelled + Record. | [viewer-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/viewer-phone.png?raw=true) |
| Draw / pen | **Survey palm + pressure + smoothing; Walkthru labelled strip.** | Palm 80 px radius: Survey no ink, Walkthru inks (`#841`). Pressure 0.8 ignored on Walkthru (always 3 px). Zigzag is a sawtooth. | [draw-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/draw-phone.png?raw=true) |
| Keyboard (home search) | **Both for the field; tabs can hide.** | 346 px overlay (41% of screen). Search stays above. Bottom tabs sit under the keyboard on both. Survey viewer sets `--keyboard-inset`; the dock/Pages pill still sits in that band (intended: chrome does not ride up). | [keyboard-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/keyboard-phone.png?raw=true) |
| Landscape | **Keep Record + draw; don’t let Worn tracker eat the sheet.** | Walkthru Record stays in the thumb zone sideways. The Worn tracker bar is extra chrome Survey does not have. | [landscape-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/landscape-phone.png?raw=true) |
| Camera | **Survey Take / Retake / Insert dialog; Walkthru Camera + Photo library on the rail.** | Survey Camera lives in Insert (flag `image-camera`). Walkthru Photo or video is on the rail; the native `Alert` picker does not paint on Expo web, so retake timing was not measured here. Fake-camera JPEG ~15 KB. | [camera-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/camera-phone.png?raw=true) |
| Gloves / hits | **Neither yet.** | Red boxes: Survey 5/12 home and 19/29 viewer under 44. Walkthru 5/9 and 15/20. Survey row ⋮ overlaps the document row. | [targets-phone](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/targets-phone.png?raw=true) |

### Tablet 820×1180 — this is the new split

![Home tablet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/home-tablet.png?raw=true)

![Viewer tablet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass4/compare/viewer-tablet.png?raw=true)

| Row | What Survey does | What Walkthru does | Spec winner |
| --- | --- | --- | --- |
| Home | Desktop sidebar, file table, preview, Open file. `phoneMedia: false`. | Stretched phone: Documents tabs, 28 px + New, offline banner. | **Phone chrome, 44 px hits.** Gloves on an iPad still need tabs and New, not a desktop table. Survey `#2191`, Walkthru `#842`. |
| Viewer | Desktop toolbars, 112% zoom, comments rail. | Phone rail + Record + Worn tracker. | **Phone viewer + Record + Survey zoom percent.** |
| Projects | Desktop. | Stretched phone list, no New project. | Phone list + Survey New project. |

Owner note: Survey `layoutMode.js` says an iPad is a laptop for the **website**. The **phone product** (`/mobile`, Expo WebView, Walkthru native) should not follow that rule.

### 6× CPU (same VM)

| | Survey | Walkthru |
| --- | --- | --- |
| TTI | 3975 ms | 3680 ms |
| Home scroll | 52.9 FPS | 60 FPS |
| Pinch | **9.6 FPS, hitch 683 ms** | **60 FPS** |
| Drawing scroll | 17.6 FPS | 60 FPS |

Comment on Survey `#2170`. Target: Walkthru’s pinch path.

### PWA / install

Survey `manifest.json` exists but `index.html` never links it; `/sw.js` is HTML. `#2192`. Walkthru web has a Next manifest; Walkthru native is a store app with a **white** splash on a dark UI. Target: linked manifest, `start_url` `/mobile`, dark splash, real shell worker for Survey; native splash `#131315` for Walkthru.

### Camera / keyboard caveats

No Android SDK, no real Apple Pencil, no OS keyboard. Camera used Chrome fake device + a 15 KB JPEG. Walkthru `Alert.alert` source picker is invisible on Expo web. Treat native camera/retake timings as still open.

## Pass 5 probe 1 — 390 and 430 every screen (7 Dec ~11:08)

Pairs: `evidence/audit-mobile/pass5/compare/` (`f41f55d7`). 430 = stretched 390.

New leftovers (do not restack KAL-906):

| Row | Winner | Why | Picture |
| --- | --- | --- | --- |
| Home primary | **+ New** (Walkthru name) | Field job is New, not Upload. Size still #823/#2168. | [home-390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass5/compare/home-390.png?raw=true) |
| Account contents | **Survey Archive** | Walkthru missing Archive. | [account-390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass5/compare/account-390.png?raw=true) |
| Notes | **Walkthru sheet** | Thumb-type a walk note. Survey is 22 px Text/Callout. | [notes-390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass5/compare/notes-390.png?raw=true) |
| Worn tracker | **Hide on phone** | Extra chrome on the sheet above Record. | [plan-390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/pass5/compare/plan-390.png?raw=true) |
