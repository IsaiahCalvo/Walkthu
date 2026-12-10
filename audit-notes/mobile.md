# Audit notes — mobile

Branch: `audit/mobile`. Notes only. No product code. No PR.

Pass 1: 7 Dec 2026. Walkthru `master` `ea1562ff`. Survey `main` `ae1e379`.
Pass 2: 7 Dec 2026. Real screens. KAL-906 still **not merged**.

## What ran (pass 2)

- **Survey local stack:** `scripts/e2e-local-supabase.mjs` on ports 544xx. Vite `--mode e2e --host 127.0.0.1 --port 5199`. `.env.e2e` pointed at `127.0.0.1:54421`, never the live URL. Playwright aborted non-local hosts.
- **Survey captures:** 390×844, 430×932, 844×390. Touch, pinch (CDP `synthesizePinchGesture`), pen stroke, rectangle handles. Gesture video recorded.
- **Walkthru:** still no Android SDK. Throwaway local branch `audit/mobile-expo-web-local` (**never pushed**) added `react-native-web` and native stubs. Loopback mock API on `127.0.0.1:54521`. Expo web on `127.0.0.1:8099`. Same Playwright sizes. Camera/SQLite/audio stubbed; screens are the real `AuthScreen`, `DashboardScreen`, `TabBar`, `SettingsTab`, `TemplatesTab`, `ProjectsTab`, `CaptureScreen`, `PlanView`.
- Android emulator: `ANDROID_HOME` empty, no `sdkmanager`. Not installed (would be a large paid-looking download; Expo web was the allowed fallback).

## Timings (this VM, Chromium device emulation)

| App | Size | Cold start | Plan open | Pinch FPS |
| --- | --- | --- | --- | --- |
| Survey `/mobile` | 390×844 | 3631 ms | 2472 ms | 22.4 |
| Survey `/mobile` | 430×932 | 2648 ms | 2364 ms | 32.9 |
| Survey `/mobile` | 844×390 | 2104 ms | 2438 ms | 28.8 |
| Walkthru Expo web | 390×844 | 1891 ms | 1398 ms | 39.3 |
| Walkthru Expo web | 430×932 | 1760 ms | 1402 ms | 39.5 |
| Walkthru Expo web | 844×390 | 1831 ms | 1373 ms | 39.8 |

Not phone-CPU numbers. Walkthru Expo web `hasZoomPercent` was false on every size.

## Recheck

- Closed `[Audit-Mobile]` on Walkthru: none.
- Closed `[Audit-Mobile]` / audit on Survey: #2145 closed as not planned (dup of #2125). No reopen.
- **KAL-906 / PR 732:** still open **draft**, In Review, **not merged**. Real screens still show the pre-906 layout (Walkthroughs title, Settings tab, labelled rail, full-width New). Do not re-file layout.

## Already owned (do not re-file)

| Item | Where |
| --- | --- |
| Phone layout should follow Survey | Linear KAL-906, Walkthru PR 732 (draft) |
| Keep zoom while switching iPhone markup tools | KAL-881 |
| Floor plan upload from Files | KAL-887 |
| Every PDF page after a phone upload | KAL-890 |
| Sync a walk created on the phone | KAL-889 |
| Sign in with Apple | KAL-882 |
| Web-in-browser phone bugs | GitHub tester-report issues (web at phone width) |
| Landscape Survey chrome | Survey #2131–#2134 |

## Screen / gesture table (pass 2, real pictures)

Full table: `evidence/audit-mobile/pass2/comparison.md` on `qa-evidence` (`75961e30`).

| Area | Mark | Issue |
| --- | --- | --- |
| Sign-in | different | #790 |
| Nav / home | different | KAL-906 |
| Projects | different | #787 |
| Templates | different | #789 |
| Settings | different | #784 |
| Account menu | missing on Walkthru | KAL-906 |
| Draw tools | different | #786 |
| Pin label | different | #785 |
| Handles | missing on Walkthru | #786 |
| Polygon | missing on Walkthru | #786 / Survey #2146 |
| Pinch | same idea, Walkthru has no % | #802 |
| Hand-off | missing Send to Survey | #787 |
| Architecture | different (native vs WebView) | #788 |

## Issues filed (pass 1, comments with real shots on pass 2)

Walkthru: #786 #785 #784 #787 #788 #790 #789 #791 #802 **#823** (40 px New/Record)
Survey: #2146 (polygon). #2145 closed. Pass 3: **#2170** pinch FPS, **#2168** 28 px rail, **#2169** sun wash.

Evidence pass 2: Walkthru `qa-evidence` `75961e30`.

## Pass 3 (7 Dec 2026)

Audit only. No product PR. One-app spec: [`one-mobile-app.md`](one-mobile-app.md).

### Pinch profile (Survey `/mobile`, local Vite)

Not already filed (closest is Survey `#2121` mark-culling, which said it had no live FPS). Chrome trace on 430×932:

- Pass-2 video FPS: 22.4 / 32.9 / 28.8 vs Walkthru ~39–40.
- Pass-3 rAF: 390 = 39.2 FPS with a **650 ms** hitch; 430 = 33.2 FPS with an **884 ms** hitch at pinch-start.
- Frame time is **JS**, not paint: `FunctionCall` 1299 ms, `FireAnimationFrame` 912 ms, `RasterTask` 189 ms, Paint 4.7 ms, Layout 1 ms.
- Cause: `PdfjsViewerContainer` `setLiveZoom` + `setLiveGestureFrame` (and `flushSync` `paintLiveFrame`) every animation frame. 4 canvases, ~759 DOM nodes, 53 SVGs on the sample PDF.

Video: `qa-evidence` `evidence/audit-mobile/pass2/video-mp4/survey-390x844-gestures.mp4`. Profile JSON: `evidence/audit-mobile/pass3/pinch-profile.json`.

### Field conditions (390×844, Chromium, gloves = 44 px)

| Test | Result |
| --- | --- |
| One-handed reach | Survey Draw/Pan/Shapes sit in the left hard-reach band at **28×28**. Walkthru Record and Settings tab sit in the right-thumb zone. |
| Gloves | Survey viewer: 21/31 controls under 44 px. Walkthru rail is 44×44; Record/New/Back are 40 px tall. |
| Bright sun | Survey cream home/sign-in wash out. Walkthru dark paper still reads. |
| Offline → reconnect | Both keep working. Survey: “You are offline… saved on this device” then “Your changes are syncing.” Walkthru: “Offline. Local capture remains queued.” |
| Background mid-capture | Survey freeze→active kept the PDF and marks. Walkthru plan kept. Native recording is AppState stop-and-keep (`#634` closed). No Android SDK, so no real mic/battery. |

### Recheck

- KAL-906 / PR 732 (watch, 7 Dec 05:12): **merged**. Squash `e2712a0f` is on `master`. Linear **Done** is now correct. Shipped: avatar Settings, 28 px + New, Documents tab, Survey 36 px unlabeled rail, Record on the right of the dock. No phone recheck (Vercel/Bugbot usage limits). Size leftovers stay `#823` / Survey `#2168`; do not reopen KAL-906.
- `#634` stays closed (AppState exists). Comment with the freeze recheck, do not reopen.
- `#2145` stays closed.

Evidence pass 3: `qa-evidence` `evidence/audit-mobile/pass3/`.

## Watch 08:01 UTC (3-hour timer)

Zero product delta since 05:12 merge. Walkthru `master` still `e2712a0f`. Survey `main` still `ae1e379e`.

| Item | State | Comment |
| --- | --- | --- |
| KAL-906 / PR 732 | Done / **merged** | After-merge comments already on the PR and Linear. Not reopened. |
| Survey #2170 pinch FPS | open, 0 comments | Unchanged. |
| Survey #2168 28 px rail | open | Unchanged. |
| Survey #2169 sun | open | Unchanged. |
| Survey #2146 polygon | open | Unchanged. |
| Survey #2121 | open | Still the cull ticket; tab-death split to #2176. |
| Survey #2145 | closed | Stays closed. |
| Walkthru #823 40/36 px | open | Post-merge: rail on master is 36 px unlabeled. |
| Walkthru #802 zoom % | open | Post-merge: page pill, still no minus/percent/plus. |
| Walkthru #786–#791, #784, #785, #787–#789 | open | 05:22 source comments after 732; no further change. |
| Walkthru #634 | closed | Stays closed. |

No new issue comments this cycle (zero delta). Next 3-hour timer armed.

## Pass 4 (7 Dec 2026, ~08:05 UTC)

Nonstop probe, not a SHA recheck. Expo web throwaway merged to `e2712a0f` locally (never pushed). Evidence `qa-evidence` `1e6bfde3` `evidence/audit-mobile/pass4/`. Spec: [`one-mobile-app.md`](one-mobile-app.md).

### Filed

| Issue | What |
| --- | --- |
| Walkthru [#842](https://github.com/IsaiahCalvo/Walkthu/issues/842) | Tablet 820×1180 still phone chrome; Survey `/mobile` is desktop |
| Walkthru [#841](https://github.com/IsaiahCalvo/Walkthu/issues/841) | Palm inks; pressure ignored; unsmoothed zigzags |
| Survey [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191) | `/mobile` on iPad-sized screen is the desktop app |
| Survey [#2192](https://github.com/IsaiahCalvo/Survey/issues/2192) | Manifest never linked; `/sw.js` is HTML |

Comments: `#2170` 6× pinch 9.6 vs 60 FPS; `#823` New/Record/rail now 28–30 px after 732; `#2168` 19/29 viewer hits under 44.

### Probe table

| Probe | Result |
| --- | --- |
| Parity 390 | Home chrome matches after 732. Upload vs New. Archive missing on Walkthru. Rail 28 px both. |
| Parity 820 | Survey desktop sidebar. Walkthru stretched phone. |
| Hits | Survey 5/12 home, 19/29 viewer under 44. Walkthru 5/9 and 15/20. ⋮ overlaps row on Survey. |
| Pen | Survey rejects 80 px palm. Walkthru inks. Pressure 0.8 on both events; Walkthru width stays 3 px. |
| Keyboard | Home search stays above a 346 px overlay. Tabs / Pages sit under it. |
| Camera | Survey Insert→Camera visible; fake preview did not yield a blob this run. Walkthru rail camera; native Alert not on Expo web. |
| 6× CPU | Survey pinch 9.6 FPS / 683 ms hitch. Walkthru 60. |
| PWA | Survey no `rel=manifest`. Walkthru Expo web no manifest. |

3-hour timer still armed. No product PR.

## Watch 11:01 UTC (3-hour timer)

Zero product delta. Walkthru `master` still `e2712a0f`. Survey `main` still `ae1e379e`. KAL-906 still Done. PR 732 stays merged.

Open leftovers unchanged: Survey `#2170` `#2168` `#2169` `#2146` `#2121` `#2191` `#2192`; Walkthru `#823` `#802` `#786`–`#791` `#784` `#785` `#841` `#842`. `#2145` and `#634` stay closed.

Probe this cycle (not a SHA-only pass): Survey Camera button is there; Take-photo dialog still did not open on fake getUserMedia (same as pass 4). Walkthru plan still has pinch and no always-visible percent / plus / minus (`#802`, already noted at 08:20). No new issue comments (zero delta). Next 3-hour timer armed.

## Watch window 11:05 UTC (25-min ticks, 8 probes)

Not a SHA recheck. Recurring tick `sub_48b4cd0f` every 1500s. Window-end table `sub_b2541607` at +3h. Local stack before filing: Survey Vite `:5199` 200, Expo web `:8099` 200, Supabase REST `:54421` 200. Vault/e2e testers only. No sign-in changes. No product code. No deploys.

### Probe 1 DONE (~11:08 UTC) — every screen at 390 and 430

Evidence: `qa-evidence` `f41f55d7` `evidence/audit-mobile/pass5/`. Pairs: `compare/{screen}-{390,430}.png`. Table: `comparison.md`.

430 is the same chrome as 390, stretched. No extra breakpoint.

| Screen | Split | Already owned | New issue |
| --- | --- | --- | --- |
| Sign-in | email form vs OAuth-only | #790 (commented) | — |
| Home | Upload vs + New | size #823/#2168 | Survey [#2225](https://github.com/IsaiahCalvo/Survey/issues/2225) |
| Projects | + New project vs chevron row | #787 (commented) | — |
| Templates | + New template vs “edit on the web” | #789 (commented) | — |
| Account | Archive vs Settings+Sign out | placement KAL-906 | Walkthru [#861](https://github.com/IsaiahCalvo/Walkthu/issues/861) |
| Settings | Survey sections vs Sync now | #784 (commented) | — |
| Plan | globe/Spaces vs Record; Worn tracker | #2203 #802 #823/#2168 | Walkthru [#860](https://github.com/IsaiahCalvo/Walkthu/issues/860) |
| Notes | canvas Text vs Notes sheet | — | Survey [#2224](https://github.com/IsaiahCalvo/Survey/issues/2224) |
| Capture | Insert→Camera vs Photo+Record | #2203 (commented) | — |

### Probe 2 DONE (~11:12 UTC) — one-handed reach

Thumb zone = bottom 45% × right 65%. Overlays: `qa-evidence` `57d620cc` `evidence/audit-mobile/pass5/reach/`. 430 matches 390.

**In zone:** Walkthru **Record**; Survey Pages + globe; both Templates tab.

**Outside (primary):**

| App | Home | Plan |
| --- | --- | --- |
| Survey | avatar 28, Upload 28, Select | Back, Draw, Insert, Spaces (left dock), Camera |
| Walkthru | avatar 28, + New 28 | Back, Sync, left 28 px rail (Select/Nodes/Draw/Photo/Notes), dock Notes |

Already owned: Walkthru `#823` and Survey `#2168` (commented). Do not restack KAL-906. Worn tracker is extra chrome in the zone (`#860`).

### Probe 3 DONE (~11:31 UTC) — hits under 44 px

Live measure. 430 matches 390. Evidence: `qa-evidence` `b295d094` `evidence/audit-mobile/pass5/hits/`.

| App | Home | Projects | Plan |
| --- | --- | --- | --- |
| Survey | **5 / 12** | **5 / 10** | **21 / 36** (18/33 chrome; 3 are PDF widgets) |
| Walkthru | **5 / 9** | **2 / 6** | **14 / 18** |

Walkthru **Record is 82×30** (in thumb zone, still short). Survey dock Spaces/Pages/globe are 30×30. Same leftover as `#823` / Survey `#2168` (commented). Not re-filed.

### Probe 4 DONE (~11:56 UTC) — pen, select, resize, rotate vs Survey and Plot

Evidence: `qa-evidence` `279dbd13` `evidence/audit-mobile/pass5/pen/`. Plot from source (`IsaiahCalvo/Plot` `src/sheet/handles.ts`); no live Plot.

| | Survey | Walkthru phone | Plot source |
| --- | --- | --- | --- |
| Finger stroke | inks | inks (coral zigzag) | — |
| Palm 80 px | rejected | **inks** | — |
| Handles | ~11 px visual, **44** touch pad | **none** | **7** px corner, rotate grab **11**, no 44 pad |
| Resize / rotate | overlay exists | missing | `handle-drag.ts` |

Already owned: `#786` (no handles), `#841` (palm/pressure), Plot `#739` (handle size; now 7 not 8). Commented. Not re-filed.

### Probe 5 DONE (~12:21 UTC) — pinch / pan FPS with 6× CPU, zoom limits

Evidence: `qa-evidence` `355a4bda` `evidence/audit-mobile/pass5/pinch/`.

| | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Pinch unthrottled (rAF) | 56.6 FPS, hitch 33 ms | 60 / 17 |
| Pan unthrottled | 60 / 17 | 60 / 17 |
| Pinch **6× CPU** | **7.6 FPS**, hitch **617 ms** | **58.1 FPS**, hitch 33 ms |
| Pan **6× CPU** | **24.6 FPS**, hitch **250 ms** | **60 / 17** |
| Zoom chrome | minus / % / plus / Fit | **none** (`#802`) |
| Live max | past 8× (code 4000%) | **5×** (`zoomAt` 1–5) |
| Percent readout | stuck at **53%** | n/a |

Already owned: Survey `#2170` (FPS), Walkthru `#802` (no chrome), Survey `#2110` (suite limits; phone is 5× not web 14×). New: Survey [#2232](https://github.com/IsaiahCalvo/Survey/issues/2232) percent stuck at 53%.

### Probe 6 DONE (~12:46 UTC) — airplane mid-capture, then reconnect

Evidence: `qa-evidence` `0893517b` `evidence/audit-mobile/pass5/offline/`. Playwright `context.setOffline` mid-stroke.

| | Survey | Walkthru plan |
| --- | --- | --- |
| Online / mid-air / extra offline strokes | kept (+2 / +2 / +2 longPaths) | kept (+1 / +1 / +1) |
| Reconnect | **0** lost, **0** dup | **0** lost, **0** dup |
| Airplane banner | “Keep working… saved on this device” | **none** |
| Reconnect banner | “You are back online. Your changes are syncing.” | **none** |

`#611` (closed: slow reconnect throws away a mark) **not reproduced** — commented, not reopened. New: Walkthru [#863](https://github.com/IsaiahCalvo/Walkthu/issues/863) plan has no offline banner.

### Probe 7 DONE (~13:11 UTC) — landscape 844×390 and tablet 768 / 1024

Evidence: `qa-evidence` `c5a28798` `evidence/audit-mobile/pass5/layout/`. Survey phone if short side < 600.

| Size | Survey `/mobile` | Walkthru |
| --- | --- | --- |
| 844×390 landscape | **Phone** chrome, uses the width | **Phone** chrome; Worn tracker eats the plan (`#860`) |
| 768×1024 | **Desktop** sidebar + table + preview | **Stretched phone** tabs |
| 1024×768 | **Desktop** (same) | **Stretched phone** |

Already owned: Walkthru `#842`, Survey `#2191` (commented; 768 is the smallest iPad-class size that flips). Not re-filed.

### Probe 8 DONE (~13:36 UTC) — PWA / install

Evidence: `qa-evidence` `23a291e4` `evidence/audit-mobile/pass5/pwa/`.

| | Survey `/mobile` | Walkthru native | Walkthru web |
| --- | --- | --- | --- |
| Manifest linked | **no** (`#2192`) | n/a (store) | yes `/manifest.webmanifest` |
| SW | `/sw.js` is HTML; 0 regs | n/a | — |
| Icons | 192 + 512 PNG, apple-touch | Expo icons | icon-192/512 |
| Splash / theme | `#131315` | **`#ffffff`** | `#1c1c1e` / `#131315` |
| Standalone | not installable | store app | installable |

Already owned: Survey `#2192` (commented). New: Walkthru [#865](https://github.com/IsaiahCalvo/Walkthu/issues/865) white splash.

**All 8 probes done.** Window summary published 14:01 UTC (did not wait for `sub_b2541607`). Old 25-min and 3h timers closed.

## Window summary (11:05–14:01 UTC)

Local stack 200/200/200. Vault/e2e testers. No live sign-in. Evidence on `qa-evidence`. Spec: `one-mobile-app.md`.

| Probe | Result | Timing (this VM) | Issue |
| --- | --- | --- | --- |
| 1 Side-by-side 390+430 | 430 = 390 stretched. Splits: Upload vs + New, Archive missing, Notes sheet missing, Worn tracker, globe vs Record | ~11:08 | New: Survey [#2225](https://github.com/IsaiahCalvo/Survey/issues/2225), [#2224](https://github.com/IsaiahCalvo/Survey/issues/2224); Walkthru [#861](https://github.com/IsaiahCalvo/Walkthu/issues/861), [#860](https://github.com/IsaiahCalvo/Walkthu/issues/860). Comments `#790` `#787` `#789` `#784` `#802` Survey `#2203` |
| 2 One-handed reach | Primary actions outside thumb zone: avatar/Upload/+ New, left rail, Back, Draw | ~11:12 | `#823` / Survey `#2168` (commented). Do not restack KAL-906 |
| 3 Hits &lt;44 | Survey home **5/12**, plan **21/36**. Walkthru home **5/9**, plan **14/18**. Record **82×30** | ~11:31 `b295d094` | `#823` / `#2168` (not re-filed) |
| 4 Pen / handles vs Plot | Finger inks both. Palm 80: Survey rejects, Walkthru inks. Walkthru no grabbers. Plot `HANDLE_PX` **7**, rotate grab 11 | ~11:56 `279dbd13` | `#786` `#841` Plot `#739` (commented) |
| 5 Pinch + 6× CPU + limits | Survey pinch **7.6 FPS / 617 ms**; Walkthru **58.1**. Walkthru max **5×**. Survey % stuck **53%** | ~12:21 `355a4bda` | `#2170` `#802` `#2110`. New: Survey [#2232](https://github.com/IsaiahCalvo/Survey/issues/2232) |
| 6 Airplane mid-capture | **0** lost, **0** dup both. Survey keep-working banner; Walkthru plan silent | ~12:46 `0893517b` | `#611` not reproduced. New: Walkthru [#863](https://github.com/IsaiahCalvo/Walkthu/issues/863) |
| 7 Landscape + 768/1024 | 844×390 stays phone. 768+ Survey **desktop**, Walkthru **stretched phone** | ~13:11 `c5a28798` | `#842` Survey `#2191` `#860` (commented) |
| 8 PWA / install | Survey manifest unlinked, SW is HTML. Walkthru native splash **#ffffff** | ~13:36 `23a291e4` | Survey `#2192`. New: Walkthru [#865](https://github.com/IsaiahCalvo/Walkthu/issues/865) |

KAL-906 / PR 732 stays Done (`e2712a0f`). `#2145` and `#634` stay closed.

## Watch window 2 (14:01 UTC)

Timers: `sub_f7a8c4f9` 25-min, `sub_b7c538b5` 3h window-end. Linear KAL-906 kept. Old W1 timers closed.

### W2 probe 1 DONE (~14:05 UTC) — tap targets + a11y labels at 390×844

Evidence: Walkthru `qa-evidence` `52fb211f` `evidence/audit-mobile/w2/a11y/`. Survey `99f9035e`. Catalog **8145 ms**. Walkthru Next web not listening; native UI measured via Expo web `:8099`. Source `phone-header-pages.tsx` has matching `aria-label`s.

| Screen | Icon-only | Unlabeled (app chrome) | Under 44 (icon-only) |
| --- | --- | --- | --- |
| Survey home | 3 | 0 (Select named Select) | 2 (More 44×36) |
| Survey plan | 22 | 0 app chrome (2 PDF widgets) | 13 (rail 28×28, dock 30×30) |
| Walkthru home | 1 | 0 | 1 (More 36×70) |
| Walkthru plan | 15 | 0 | 11 (rail 28×28, page 112×28) |

Every Walkthru icon-only control had `accessibilityLabel`. Survey Measure tools now have SR names (`Length`, `Perimeter`, `Area`) but stay visually unlabeled 28×28; Counter still reads as **1**. Globe / Spaces still `#2203`.

New: Survey [#2245](https://github.com/IsaiahCalvo/Survey/issues/2245) Documents Select looks like List view. Comments `#2203` `#2134` `#2168` Walkthru `#823` `#684`. Sizes not re-filed.

### W2 probe 2 DONE (~14:27 UTC) — 200% text + color-scheme

Evidence: Walkthru `qa-evidence` `c20c23d8` `evidence/audit-mobile/w2/theme/`. Survey `369cc5ea`. **25664 ms**. CDP `setEmulatedOSTextScale` scale 2.

Pixel diff dark-100 vs light-100 vs dark-200 vs light-200: **meanΔ 0** on home and plan, both apps. Welcome back dark vs light also 0. No clipped chrome (nothing grew). No contrast failures from a theme switch (theme did not switch).

Forced dark: Survey `color-scheme: dark`; Walkthru `AppearanceProvider` dark-only (owner 2026-11-24). Not filed. Cream sun `#2169` is stale on these screens (commented).

New: Survey [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251), Walkthru [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870) ignore 200% system text.

### W2 probe 3 DONE (~14:50 UTC) — keyboard + safe areas

Evidence: Walkthru `qa-evidence` `656891f3` `evidence/audit-mobile/w2/keyboard/`. Survey `384a14e5`. **103838 ms**. Overlay: iPhone 14 portrait keyboard 336px (top 508), notch 47, home 34; landscape keyboard 200px, left/right 47, home 21. Chromium `env()` and Expo web insets are 0.

| Check | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Search + keyboard | **not covered** (field y 57–79) | **not covered** (field y 60–76) |
| Notes + keyboard | no walk-level notes sheet (`#2224`) | **covered** (textarea y 667–763, kbTop 508) |
| Plan | canvas wait 90s this tick | header in notch band, dock in home band (insets 0) |
| Landscape | home search not covered | left rail in left 47px notch band |

`Sheet` `KeyboardAvoidingView` `behavior` is iOS-only. Native plan still pads `insets.top` / `insets.bottom`; Expo web reports 0 so the painted overlap is not a device finding. Survey native shell pads the top; do not file Survey notch from this VM.

New: Walkthru [#871](https://github.com/IsaiahCalvo/Walkthu/issues/871) Notes under keyboard. Comments Survey `#2224`, Walkthru `#860`.

### W2 probe 4 DONE (~15:16 UTC) — Fast 3G + 400 ms RTT + photo pending

Evidence: Walkthru `qa-evidence` `8b980448` `evidence/audit-mobile/w2/slow/`. Survey `ec7707ec`. Cold pass **434760 ms**. Photo follow-up **26836 ms**. Chrome Fast 3G = 562.5 ms RTT, 1.6 Mbps / 750 kbps. Local Vite / Expo web (not production bundles).

| Load | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Fast 3G unauth | blank **90 s**, never Welcome back | white 2 s (#865), auth usable ~4 s after DCL (~9 s) |
| Fast 3G signed-in | blank **90 s**, never Documents search | white 2 s, Documents + Offline banner |
| 400 ms RTT unauth | blank 2 s, Welcome back **51026 ms** | usable at **2 s** |
| 400 ms RTT signed-in | Documents search **50591 ms** | usable at **2 s** |

Photo then save: Survey Camera uses the native file picker (coarse pointer); picture lands on the page. Delayed POSTs showed **Live sync is offline**, not Saving…. Walkthru Photo or video: `Alert.alert` never painted on Expo web; `handleCameraCapture` has no `uploading` flag (floor plans do).

New: Survey [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253) blank Fast 3G. Walkthru [#873](https://github.com/IsaiahCalvo/Walkthu/issues/873) photo has no Saving state. Comments `#2139` `#865`.

### W2 probe 5 DONE (~15:42 UTC) — camera / photo flow parity

Evidence: Walkthru `qa-evidence` `524cee49` `evidence/audit-mobile/w2/camera/`. **18277 ms**. 4032×3024 noise JPEG (not a flat fill).

| | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Taps | Insert → Camera (**2**), OS picker | Photo or video → Camera (`Alert.alert`) → Take photo; select a Node first for an item |
| Lands | page-center **stamp** | `createMediaAsset` `nodeId: selectedNodeId` |
| Phone deny | native picker cancel is **silent** | **Walkthru needs the camera…** Allow camera / Close |
| Live deny | **Survey is not allowed to use the camera…** Choose file | same permission screen |
| 12 MP | in-page cap **1200×900** q0.72 **~483 KiB** **246 ms** | analog JPEG 0.85 no max edge **7.82 MiB** |

New: Walkthru [#877](https://github.com/IsaiahCalvo/Walkthu/issues/877) stamp vs Node. Survey [#2255](https://github.com/IsaiahCalvo/Survey/issues/2255) phone deny silent. Comments `#813` `#873`. Not re-filed: `#791` silent video, `#757` GPS stamp.

### W2 probe 6 DONE (~16:07 UTC) — voice / dictation

Evidence: Walkthru `qa-evidence` `13993a77` `evidence/audit-mobile/w2/voice/`. **51392 ms**. Talk / live STT skipped (bills OpenAI; Survey `#2122` `#2195`). No OS dictation in Chromium.

| | Survey Audio note | Walkthru Record |
| --- | --- | --- |
| Granted | Insert → Audio note → Record. **Recording 0:01** | Dock **Record** → **0:01 Stop** |
| Denied | Toast **Microphone access is off…** | `Alert.alert` not painted on Expo web |
| Freeze 900 ms | still Recording **0:02** | still **0:02 Stop**; `visibilityState` visible |
| Call (kill tracks) | clip **0:02** ready to Insert, no interrupted copy | stub has no MediaStream |

New: Survey [#2259](https://github.com/IsaiahCalvo/Survey/issues/2259) no stop-and-keep. Comments Walkthru `#634` (stays closed) `#691`.

### W2 probe 7 DONE (~16:32 UTC) — Android back / iOS swipe-back

Evidence: Walkthru `qa-evidence` `fb8ff482` `evidence/audit-mobile/w2/back/`. Survey `a0faa0ca` / `79a3078b`. **57083 ms**. `history.back()` stands in for Android Back. Chromium has no iOS interactive pop.

| | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Nightly `back-button` | Zoom closes **8 ms**, plan stays. History **4 ms**, plan stays. Next Back → Documents **5 ms** | n/a — no `BackHandler` in product `App.tsx` |
| Shipping (flag off) | Zoom open → **about:blank** | Notes with typed text → **about:blank** **11 ms**. Record **0:01 Stop** → blank |
| Account / sheets | Avatar menu (flag on) still leaves Survey | Notes `Sheet` is overlay, not `Modal`; `onRequestClose` never fires |
| iOS swipe | Mouse drag from x=4 closed zoom (tap-outside), not a stack pop | No `react-native-screens`; swipe would not close the overlay |

New: Walkthru [#882](https://github.com/IsaiahCalvo/Walkthu/issues/882) hardware Back leaves Notes/Record. Survey [#2261](https://github.com/IsaiahCalvo/Survey/issues/2261) flag off + account menu. Comment `#624` (stays closed — UI Back arrow still stop-and-keeps). Not this: `#702` Tab, `#848` Tab, Survey `#2236` cross-app.

### W2 probe 8 DONE (~16:56 UTC) — deep links

Evidence: Walkthru `qa-evidence` `d6d7ce6e` `evidence/audit-mobile/w2/deeplinks/`. Survey `1272eb3c` / `b60284fb`. **50510 ms**. No live sign-in. Guest secrets not stored.

| Link | Land | Time |
| --- | --- | --- |
| Survey `/invite/…` signed out | Sign in to accept this invite | 1243 ms |
| Survey `/mobile?guest=` signed out | Guest join; Upload PDF through card (`#2163`) | 1565 ms |
| Survey `/mobile?project=&doc=` signed out | Welcome back, no drawing | 1546 ms |
| Survey `/mobile?project=&doc=` signed in | Viewer Opening…; query stripped | ~2 s after sign-in |
| Survey phone Share | Export PDF/XFDF/ZIP (`viewer-share` off) | — |
| Walkthru `/shared/…` | Auth Sign in (Google/Microsoft) | 2226 ms |
| Walkthru `/guest#token=` | same Sign in | 1903 ms |

Native: Survey AASA/Android claim **`/invite/` only**. Walkthru `app.json` has **no** associated domains; scheme `walkthrough://` is OAuth.

New: Walkthru [#883](https://github.com/IsaiahCalvo/Walkthu/issues/883) share URL → Sign in. Survey [#2262](https://github.com/IsaiahCalvo/Survey/issues/2262) guest/project stay in the browser; Share exports. Comments `#2163` `#2202` `#787`. Not `#831` (web anonymous join), `#2236` (Back after Open in Survey).

W2 probes 1–8 **DONE**. Window table below. **W3 started** (~16:59 UTC) without waiting on the W2 3h timer.

### W3 probe 1 DONE (~17:00 UTC) — offline / flaky network

Evidence: Walkthru `qa-evidence` `7ab46cde` `evidence/audit-mobile/w3/offline/`. Survey `060f845e`. **57525 ms**. No password typed (Survey Continue without an account).

| | Survey (no account, sample) | Walkthru plan |
| --- | --- | --- |
| Online / mid-air / extra / flaky | kept +2 / +2 / +2 / +2 | kept +1 / +1 / +1 / +1 |
| Reconnect | **0** lost | **0** lost |
| Airplane banner | none (only “files only on this device”) | **none** (`#863`) |
| Reconnect / conflict UI | none | none; outbox dead-letters in code |
| Notes / Record | n/a | Notes accepted offline; Record not started this tick |

New: Survey [#2264](https://github.com/IsaiahCalvo/Survey/issues/2264) no keep-working banner without account. Walkthru [#885](https://github.com/IsaiahCalvo/Walkthu/issues/885) no Keep yours / Keep theirs. Comment `#863`. `#611` still not reproduced.

### W3 probe 2 DONE (~17:20 UTC) — rotation and tablet

Evidence: Walkthru `qa-evidence` `8dd3f830` `evidence/audit-mobile/w3/rotate/`. **21056 ms**. No password (Survey Continue without an account + sample).

| Viewport | Survey | Walkthru | Time |
| --- | --- | --- | --- |
| 360×640 portrait | phone chrome, 0 clipped, Draw on, stroke +2 | phone + Worn tracker; node **oby door** under rail | S 6125 / W 3759 ms |
| mid-edit → 640×360 | ink kept 71; **6 tools below viewport** (Pen/Highlighter/Eraser/More/History) | ink kept 23; tools reflow into ⋯; Worn tracker postage-stamp | |
| back to 360 | 71 kept, Draw still on | 23 kept, Draw still on | |
| iPad 820×1180 | **desktop** sidebar, zoom 56% | **stretched phone** + Worn tracker | S 6357 / W 3764 ms |
| mid-edit → 1180×820 | still desktop, 85%, ink kept | still phone, ink +1 | |

State kept on both apps (strokes + Draw). Toolbars clipped: Survey landscape `#2131`; Walkthru 360 node chip new.

New: Walkthru [#888](https://github.com/IsaiahCalvo/Walkthu/issues/888) 360 node clip. Comments Survey `#2131` `#2191`, Walkthru `#842` `#860`. Not `#735` (signed-out home, not viewer).

### W3 probe 3 DONE (~17:45 UTC) — accessibility

Evidence: Walkthru `qa-evidence` `864be495` `evidence/audit-mobile/w3/a11y/`. **10522 ms**. Guest path (no password).

| Check | Survey | Walkthru |
| --- | --- | --- |
| OS 200% text | ignored, html 16px (`#2251`) | ignored, html 16px (`#870`) |
| Visible toolbar SR names | **0 unnamed** (Select, Draw, Pan, Pen, Highlighter, Eraser, Spaces, Survey, …) | **0 unnamed** (Select, Place nodes, Draw, Photo or video, Start recording, …) |
| Hits &lt;44 | plan **26** (rail 28×28, chips 22×22) `#2168` | Account 28, New 28, Record 82×30, rail 28 `#823` |
| Contrast | computed pass on guest chrome | painted white-on-dark; RN wrapper reports black (false Δ) |

Icons with **no accessible name** (visible chrome): **none**. Survey Select still looks like List (`#2245`). Measure visual labels leftover `#2134`.

Comments `#2251` `#870` `#2168` `#823` `#2245`. No new issue.

### W3 probe 4 DONE (~18:10 UTC) — stylus / pen parity

Evidence: Walkthru `qa-evidence` `1fe4c221` `evidence/audit-mobile/w3/pen/`. **268681 ms**. Guest path (no password). Walkthru Next.js desktop not listening; desk numbers from source + Survey Vite 1440.

| | Survey `/mobile` 390 | Survey desk 1440 | Walkthru Expo web 390 |
| --- | --- | --- | --- |
| Tools | Pen, Highlighter 20 pt, Eraser | same | Pen, Line, Arrow, Callout, Eraser; **no Highlighter** (`#786`) |
| Pen `pointerType:pen` force 0.85 | longPaths 69→70; then **Touch drawing: Pencil only** | visible red 3 pt zigzag | longPaths stayed 22 (mouse-as-pen); touch still inks (W3-1) |
| Highlighter | settings 20 pt; path +0 (stroke in margin) | visible yellow 20 pt zigzag | button count **0** |
| Eraser | 70→69 | 89→88 | no ink to erase |
| Selection handles | no new rect (margin drag); sample circles 4.3 px | sample 11 circles ~10.5–12 px (`HANDLE_RADIUS` 5.5) | Select: **none** (`#786`) |
| Hit pad (source) | touch 44 / pen 32 / mouse 20 | same file | no handles |
| Pinch / zoom | zoomText null (menu closed) | 96% → 545% → 51% → 263% | no % (`#802`); pinch-in ok; pinch-out CDP Position; `zoomAt` **1–5** vs desk **14** vs Survey **4000%** (`#2110`) |
| Time | 250350 ms | 12743 ms | 4910 ms |

PR #884 (KAL-913 stylus overlay) merged to master 17:20; this Expo web throwaway still has no `createMarkupPointerGuard`. Not re-filed.

Comments `#786` `#841` `#802` Survey `#2110`. No new issue.

### W3 probe 4 recheck (2026-12-10, before probe 5)

Pulled Walkthu `master` `29e3048e` (KAL-913 / PR #884 `createMarkupPointerGuard` is an ancestor) and Survey `main` `c27c2d7` (#2265 stylus is an ancestor). No Expo web this VM (`node_modules` missing; docker absent). Palm/touch replayed in-process from `stylus-palm-guard.ts`. Survey Vite 5199 guest path only for probe 5.

| Check | Result |
| --- | --- |
| Touch still inks on Walkthru | **Yes** (finger 10×10 → `start` then `commit`). Palm 40×40 → `ignore`. |
| Palm rejection | **Fixed in source** (`width>30 \|\| height>30` ignore; 350 ms post-pen grace). |
| Highlighter / handles | **Still missing** (`DrawTool` still pen/line/arrow/callout/eraser). |

Comments: [#786 still reproduces](https://github.com/IsaiahCalvo/Walkthu/issues/786#issuecomment-7572887237). [#841 palm fixed; finger still inks](https://github.com/IsaiahCalvo/Walkthu/issues/841#issuecomment-7572885738).

### W3 probe 5 DONE (~02:35 UTC) — big 50+ page / 100 MB PDF

Evidence: Walkthru `qa-evidence` `2ce9a0b9` `evidence/audit-mobile/w3/bigpdf/`. Survey Vite **9047 ms** open + ~9 s page-jump. Guest path (Continue without an account, `device-files`, no password). Walkthru Expo **not running**; phone PDF path from `master` source. Made-up file `/tmp/audit-mobile-pass5/fat-52p.pdf` **109,223,025 bytes · 52 pages**.

| | Survey `/mobile` 390 | Walkthru phone (source, no Expo) |
| --- | --- | --- |
| Open | first canvas **3188 ms**, pill **1 / 52**, listed **109.22 MB** on this device | `PdfPlanPreview` `injectJavaScript(JSON.stringify(entire base64))` then page-1 JPEG only |
| Last page | jump **52 / 52** in **993 ms**; canvases on 49–52 | later pages are Linear [KAL-890](https://linear.app/kal-voe/issue/KAL-890/open-every-page-of-a-pdf-uploaded-in-walkthru-mobile) |
| Memory | JS heap 68 → 268 → **489 MB**; **no warning** | ~145 MB of JS source in one inject + 30 s timeout |
| Crash | **none** | would OOM / timeout on a 100 MB-class file |
| Scroll jank | viewer **59.5 FPS**, p95 **16.8 ms**, max **33.4 ms** (8 lazy canvases) | n/a this tick |
| Time | 9047 ms + ~9 s | source-only |

New: Walkthru [#1006](https://github.com/IsaiahCalvo/Walkthu/issues/1006) whole-file WebView inject. Comment Linear KAL-890. Survey **no new issue** (this file opens). Not re-filed as a Linear duplicate of KAL-890.

Next: **W3 probe 6** Walkthru vs Survey parity matrix. Do not invent more probes after 6.

### W3 probe 6 DONE (~02:39 UTC) — parity matrix + closed recheck

Evidence: Walkthru `qa-evidence` `3f05299b` `evidence/audit-mobile/w3/parity/`. Survey guest Vite **13743 ms** (+ tab tap follow-up). No password. Walkthru Expo **not running**; Walkthru cells from `master` `29e3048e` source.

**Timings (Survey `/mobile`, this VM):** welcome **1389 ms**, Continue without an account **20 ms**, sample open **949 ms**, zoom menu **351 ms**, landscape sample **1896 ms**, tablet home **1431 ms**.

| Row | Survey live 390 | Walkthru phone (source / last Expo) | Spec winner | Already owned |
| --- | --- | --- | --- | --- |
| Sign-in | Email + password + Google + SSO visible | Email/password + Google/Microsoft/Apple in `AuthScreen` | Survey form, Walkthru dark | `#790` |
| Home | Documents IA; **New / Import 113×28**; no offline banner (guest) | compact **New** 28 + hitSlop; no Archive | New name + 44 paint | `#823` / `#2168` `#2264` |
| Bottom nav | Documents / Projects / Templates **48** tall | same three tabs after KAL-906 | both | — |
| Projects | **+ New project** (tap) | no Send to Survey; Plot exists | Survey New + Walkthru send | `#787` |
| Templates | **+ New template** | “edit on the web” leftover | Survey | `#789` |
| Account | guest Sign in (no Archive menu) | no Archive | Survey Archive | `#861` |
| Settings | n/a guest | Sync now in SettingsTab | Survey sections + Sync | `#784` |
| Plan | 28 px unlabeled rail; Pages 30; **no Record** | Record; railChip **28**; Worn tracker Nightly-only | Record + 44 labelled rail | `#802` `#2168` `#860` |
| Draw | Pen / Highlighter / Eraser icons + 3 pt | pen/line/arrow/callout/eraser; **no highlighter** | Survey tools, 44 chips | `#786` |
| Handles | present (Select) | none | Survey | `#786` |
| Polygon | not in guest Draw strip | missing | Survey + `#2146` | `#786` `#2146` |
| Pinch / % | menu **27% stuck** through plus/minus | no %; zoomAt 1–5 | Survey chrome that tells the truth + Walkthru FPS | `#2232` still broken `#802` `#2110` `#2170` |
| Landscape | Draw tools clip (`#2131`); Pages stays | source Record in dock | keep Record + draw | `#2131` |
| Tablet 820 | **desktop sidebar** | stretched phone tokens | phone chrome | `#2191` `#842` |
| PWA | no manifest link; `/sw.js` is HTML | native store; splash `#131315` | installable `/mobile` | `#2192`; `#865` stays closed |
| 100 MB PDF | opens (probe 5) | whole-file WebView inject | Survey lazy canvases | `#1006` KAL-890 |

**Closed recheck**

| Issue | Verdict |
| --- | --- |
| Survey [#2232](https://github.com/IsaiahCalvo/Survey/issues/2232) | **Still broken.** 27% through plus/minus. [Comment](https://github.com/IsaiahCalvo/Survey/issues/2232#issuecomment-7573047022). Not re-filed. |
| Walkthru [#823](https://github.com/IsaiahCalvo/Walkthu/issues/823) | Closed as 44-point hitSlop; **paint still 28/30**. [Comment](https://github.com/IsaiahCalvo/Walkthu/issues/823#issuecomment-7573047035). Not reopened. |
| Walkthru [#888](https://github.com/IsaiahCalvo/Walkthu/issues/888) | Source still has `tagShift`. Stays closed. |
| Walkthru [#865](https://github.com/IsaiahCalvo/Walkthu/issues/865) | Splash plugin `#131315` on master. Stays closed. |
| Survey `#2145`, Walkthru `#634` | Stay closed (dup / AppState). |

Comments `#2191` `#2192`. No new issue. W3 probes 1–6 **DONE**. Do not invent more probes. Wait for the 3h window-end timer.

### W3 02:50 UTC tick — idle

Probes 1–6 already filed. **No new probe.** Stack: Survey Vite `:5199` 200; Expo web `:8099` 000; Supabase `:54421` 000. Waiting on the 3h window-end timer.

### W4 live Walkthru cells (~03:00 UTC)

Expo web **came up** on this VM: throwaway worktree `/tmp/walkthru-expo-web` (never pushed) + `react-native-web` + metro stubs + mock Supabase `127.0.0.1:54521`. Docker is **not installed**, so real local Supabase `:54421` could not start. Survey Vite `:5199` still 200. Made-up `audit@local.test` / Cedar Studio QA only. Walkthu `master` `29e3048e`. Evidence `qa-evidence` [`f04844f0`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w4/).

| Probe | Timing | Live Walkthru |
| --- | --- | --- |
| 4 pen vs touch | nav **1333 ms**, probe **3043 ms** | Finger 10×10 **inks**. Palm 42×44 **ignored**. Pen **inks**. Tray: Pen / Line / Arrow / Callout / Eraser. **No highlighter.** |
| 5 big PDF / #1006 | reject **2574 ms**; 52p inject **1572 ms**; 109 MB inject **3206 ms** | Shipping **10 MB** picker gate rejects 109,223,025 B. 52-page 10 KB file injects **13,995** JS bytes. Audit bypass of the 10 MB cap injects **145,630,735** bytes (`window.renderPlanPreview(entire base64)`); heap **672 MB**. |
| 6 parity | home **1315 ms**; Projects **775 ms**; Templates **757 ms**; Account→Settings **1652 ms**; open plan **1358 ms** | Documents / Projects / Templates. Settings from avatar. New **63×28**. Rail chips **28×28**. Tablet 820 still phone chrome + bottom tabs. |

Comments (no new issues): [#786 still no highlighter](https://github.com/IsaiahCalvo/Walkthu/issues/786#issuecomment-7573436443). [#841 palm live-fixed; finger still inks](https://github.com/IsaiahCalvo/Walkthu/issues/841#issuecomment-7573436405). [#1006 145 MB inject](https://github.com/IsaiahCalvo/Walkthu/issues/1006#issuecomment-7573436424). [#823 paint still 28/30](https://github.com/IsaiahCalvo/Walkthu/issues/823#issuecomment-7573436402).

### W5 live offline / a11y / keyboard 360+390 (~03:07 UTC)

Expo web `:8099` + mock `:54521` still up (throwaway `/tmp/walkthru-expo-web`, never pushed). Survey Vite `:5199` guest. Docker still **no**, real `:54421` down. Playwright Chromium 390×844 and 360×780, hasTouch. Total **136117 ms**. Evidence `qa-evidence` [`a4970661`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w5/). Guest / made-up Cedar Studio QA only. No password. No product PR.

| Probe | Timing | Result |
| --- | --- | --- |
| Offline + resume | **109874 ms** (Survey guest 1567+2036; Walkthru home 1315, plan 961) | Survey: online zigzag then offline zigzag **kept** (longPaths 50→52→54→54, lost=false). Copy stays “This is a try-out. Sign in to save your marks.” — no keep-working / syncing (`#2264`). Walkthru: second rust zigzag inks while offline; plan **silent** (`#863`). No Keep yours (`#885`). Reload of `?auditPlan=1` remounts mock session (ink/note gone) — harness, not closed `#611`. |
| A11y + 200% | **9900 ms** | Walkthru plan icons all named. Survey plan 2 unlabeled icons + 5 nameless (ghost hit targets on overlay; visible tools are named). Survey Select still list glyph 44×44 (`#2245`). Both apps `html`/`body` **16 px** at OS text 200% (`#870` `#2251`). Computed black-on-dark ratios are RN-web `color` artifacts; screenshots are readable light type — **not filed**. |
| Keyboard + safe 360/390 | **16248 ms** | Search at top **not** covered (input y0 60). Walkthru Notes textarea **covered** on 390 (667–763 vs kb 508) and 360 (603–699 vs kb 480) (`#871`). Survey still has no walk Notes sheet (`#2224`). Worn tracker still above Record (`#860`). **New:** Walkthru Documents Search / Last edited / New **collide at 360** (390 fits). Survey 360 truncates the placeholder, does not overlap. |

**New issue:** Walkthru [#1008](https://github.com/IsaiahCalvo/Walkthu/issues/1008) Documents toolbar collides at 360.

Comments: [#863](https://github.com/IsaiahCalvo/Walkthu/issues/863#issuecomment-7573580665) [#2264](https://github.com/IsaiahCalvo/Survey/issues/2264#issuecomment-7573580599) [#885](https://github.com/IsaiahCalvo/Walkthu/issues/885#issuecomment-7573580758) [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870#issuecomment-7573580600) [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251#issuecomment-7573581047) [#2245](https://github.com/IsaiahCalvo/Survey/issues/2245#issuecomment-7573581057) [#871](https://github.com/IsaiahCalvo/Walkthu/issues/871#issuecomment-7573581114) [#2224](https://github.com/IsaiahCalvo/Survey/issues/2224#issuecomment-7573581219) [#860](https://github.com/IsaiahCalvo/Walkthu/issues/860#issuecomment-7573581636) [#823](https://github.com/IsaiahCalvo/Walkthu/issues/823#issuecomment-7573581764) (paint still 28/30, not reopened).

### W6 live camera / voice / landscape / theme (~03:15 UTC)

Expo web `:8099` + mock `:54521` still up (throwaway `/tmp/walkthru-expo-web`, never pushed). Survey Vite `:5199` guest. Docker still **no**. Playwright Chromium 390×844, landscape 844×390 and 1180×820, hasTouch, fake media. First pass **77921 ms** + follow-up **18176 ms**. Evidence `qa-evidence` [`306dddf8`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w6/). Guest / made-up Cedar Studio QA only. No password. No product PR.

| Probe | Timing | Result |
| --- | --- | --- |
| Camera / photo | first **48407 ms**; follow-up **7624 ms** (attach **1006 ms**) | Survey: Image → **Take photo** native picker; stamp **Duplicate/Delete**, no Retake (`#877`); Export `Sample floor plan-annotated.pdf` **4667 B** `%PDF-1.7` `/Image`. Walkthru: Photo library Alert fires; denied screen **Walkthru needs the camera…** (`#2255` contrast); MediaStrip Close-only, CameraCapture no Retake, no phone Export → new `#1009`. Tile not shown in node sheet this tick (harness). No Saving chrome (`#873`). Video still `mute` (`#791`; label now “without sound”). |
| Record / voice | first **8553 ms**; follow-up **6924 ms** | Survey: Record **35 ms** → **0:01 Recording** → Stop **9 ms** → **Record again** + Insert. Freeze/mic-kill **not** retested (`#2259`). Walkthru: start **300 ms** → **0:01 Stop** → Stop **103 ms**; **Master audio save failed** is Expo FS stub, not filed. |
| Landscape 390 + 820 | **14885 ms** | 844×390 Survey postage-stamp page, Select clipped (`#2131`); Walkthru Record visible, Worn tracker eats plan (`#860`). 1180×820 Survey **desktop** sidebar 85% (`#2191`); Walkthru stretched phone (`#842`). |
| Dark vs light | **5965 ms** | Both apps **fileDelta 0**. Survey `/mobile` already dark paper `rgb(19, 19, 21)` even under `prefers-color-scheme: light`. Walkthru AppearanceProvider dark-only. Sun filter not re-run (`#2169`). |

**New issue:** Walkthru [#1009](https://github.com/IsaiahCalvo/Walkthu/issues/1009) phone photos have no delete, retake, or export.

Comments: [#877](https://github.com/IsaiahCalvo/Walkthu/issues/877#issuecomment-7573711934) [#2255](https://github.com/IsaiahCalvo/Survey/issues/2255#issuecomment-7573711987) [#873](https://github.com/IsaiahCalvo/Walkthu/issues/873#issuecomment-7573712015) [#791](https://github.com/IsaiahCalvo/Walkthu/issues/791#issuecomment-7573712342) [#2259](https://github.com/IsaiahCalvo/Survey/issues/2259#issuecomment-7573712403) [#2131](https://github.com/IsaiahCalvo/Survey/issues/2131#issuecomment-7573712440) [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191#issuecomment-7573712333) [#842](https://github.com/IsaiahCalvo/Walkthu/issues/842#issuecomment-7573712993) [#860](https://github.com/IsaiahCalvo/Walkthu/issues/860#issuecomment-7573712963) [#2169](https://github.com/IsaiahCalvo/Survey/issues/2169#issuecomment-7573713030).

### W7 live pages / nodes / search / 200-pin perf (~03:31 UTC)

Expo web `:8099` + mock `:54521` still up (throwaway `/tmp/walkthru-expo-web`, never pushed). Survey Vite `:5199` guest. Docker still **no**. Playwright Chromium 390×844, hasTouch. First pass **456599 ms** + follow-up **134816 ms**. Evidence `qa-evidence` [`4c6bf27c`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w7/). Guest / made-up Cedar Studio QA only. No password. No product PR.

| Probe | Timing | Result |
| --- | --- | --- |
| Multi-page | first **224488 ms**; Survey Add **155 ms**; Walkthru tap Page 2 **67 ms** | Survey hub **+ Add / Paste / Select**; Add 1/1 → **1 / 2 pages**; Page ⋮ Cut / Duplicate / Rotate / **Delete**. Walkthru **Pages · 3**, Page 1/2/3 each **1 node**, **no Add/Delete/Reorder**. Switch works (2/3, Stair A). #690 closed leftover **cannot run** on phone (no Delete). |
| Node / tag | first **132005 ms**; open from list **84 ms**; rename **3349 ms** | Tag + Location + Category sheet. Rename **Lobby door → Lobby door renamed**. Drag 22,28 → 46,57; snackbar Undo restores **22,28** (`lastMove` is **1-deep**). Markup Undo×2 + Redo both apps **true**. Not filed (phone snackbar vs markup stack; Survey has no Nodes). |
| Search | Walkthru list + Roof / miss / jump (Survey Search tab **Search text**) | Walkthru **Find a Tag, Category or Location**: Roof → **Roof hatch p. 3**; `no-such-tag` empty; tap Lobby jumps to page 1. No new search gap. |
| 200 Nodes | follow-up **64906 ms** | **200** live pin buttons, `byPage.0 = 200`. Idle rAF **62 FPS** / heap **62 MB**. Named-pin tap **~30 s** timeout (overlapping `N-1!` labels). Comment `#767` `#773` `#803` (200 &lt; 1000 cap, no silent drop). |

**New issue:** Walkthru [#1010](https://github.com/IsaiahCalvo/Walkthu/issues/1010) phone Pages sheet cannot add, reorder, or delete a page.

Comments: [#690](https://github.com/IsaiahCalvo/Walkthu/issues/690#issuecomment-7574010993) [#767](https://github.com/IsaiahCalvo/Walkthu/issues/767#issuecomment-7574010988) [#773](https://github.com/IsaiahCalvo/Walkthu/issues/773#issuecomment-7574010997) [#803](https://github.com/IsaiahCalvo/Walkthu/issues/803#issuecomment-7574010994).

### W8 live pen / handles / pinch / offline-open (~03:36 UTC)

Expo web `:8099` + mock `:54521` still up (throwaway `/tmp/walkthru-expo-web`, never pushed). Survey Vite `:5199` guest. Docker still **no**. Playwright Chromium 390×844 hasTouch vs Survey desktop 1440×900. First pass **32777 ms** + follow-up **19612 ms**. Evidence `qa-evidence` [`d6df53e5`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w8/). Guest / made-up Cedar Studio QA only. No password. No product PR. Walkthru Next.js desktop not listening; desktop pair is Survey 1440.

| Probe | Timing | Result |
| --- | --- | --- |
| Pen vs desktop | first **32777 ms**; follow-up **19612 ms** | Survey `/mobile` Draw: **Pen / Highlighter / Eraser**; red 3 pt zigzag. Desktop 1440 same zigzag + rectangle, header **96%**. Walkthru tray **Pen / Line / Arrow / Callout / Eraser**; coral zigzag via PointerEvent. **No Highlighter.** |
| Resize / rotate handles | same | Survey after **Shapes → Rectangle**: **4 corners + 4 edge pills + rotate + Duplicate/Delete**. Walkthru Select on zigzag: **0** `.selection-handle-hit`. Not re-filed (`#786`). |
| Pinch + pan | Survey follow **1271 ms**; Walkthru follow **1108 ms** | Survey pinch **59 FPS** (n=73, avg 16.9, max **33.4 ms**). Pan **60 FPS**. Walkthru pinch **60 FPS** (n=65, max 16.8). Pan **60 FPS**. Sheet zooms. Walkthru still **no minus / live % / plus** (`#802`). Survey hitch is **not** the old 650–884 ms (`#2170` stays open). |
| Offline while walk open | Survey **5667 ms**; Walkthru **3004 ms** | Online zigzag then `setOffline` second zigzag **kept** on both. Survey copy still try-out / Sign in (`#2264`). Walkthru plan **silent** (`#863`). |
| Fast 3G while walk open | Survey draw **301 ms**, Next **10 ms**; Walkthru draw **252 ms**, Sync **7 ms** | Chrome 562.5 ms RTT, 1.6 Mbps / 750 kbps **after** open. No blank, no poor-signal chrome. Cold Fast 3G blank **not** re-run (`#2253`). |

**New issue:** none (all unique gaps already owned).

Comments: [#786](https://github.com/IsaiahCalvo/Walkthu/issues/786#issuecomment-7574092845) [#802](https://github.com/IsaiahCalvo/Walkthu/issues/802#issuecomment-7574092857) [#841](https://github.com/IsaiahCalvo/Walkthu/issues/841#issuecomment-7574092851) [#863](https://github.com/IsaiahCalvo/Walkthu/issues/863#issuecomment-7574092848) [#2264](https://github.com/IsaiahCalvo/Survey/issues/2264#issuecomment-7574093057) [#2170](https://github.com/IsaiahCalvo/Survey/issues/2170#issuecomment-7574093062) [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253#issuecomment-7574093090).

### W9 live Plot phone vs desktop + Survey Fast 3G cold (~03:53 UTC)

Plot Vite `127.0.0.1:5173` (`PLOT_JOBS_ROOT=/tmp/plot-jobs`, throwaway **Plot Test**). Survey Vite `:5199`. No Plot product PR. Guest / made-up only. No password. Never signed in to plot.kalvoe.com / Nightly. First pass **223283 ms** + follow-up **275743 ms**. Evidence `qa-evidence` [`9029f588`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w9/).

| Probe | Timing | Result |
| --- | --- | --- |
| Documents | home 360 **14605 ms**; 390 **14570**; 430 **14505**; desk **3801 ms** | Desk 1440: Documents ledger, **Plot Test**, Preview, **Open… / New / Import**. New dialog: Start blank / Survey / Walkthru / OneDrive / Upload Visio PDF kvjob Excel. Phone 360/390/430 session-restores **into the job** (B01), not the ledger. File sheet has a **Home** row (did not land in follow-up). |
| Page view | job 390 **22584 ms**; 1440 **4149 ms** | Phone sheet is a tiny card: 360 **388×259**, 390 **422×281**, 430 **466×311**, then empty grey to the 56 px bar (`#757`). Desk sheet **1040×693** + right rail **Place the floor plan**. |
| Pens | follow-up tools list | Phone Tools: **Select / Measure / Cloud / Text / Callout / Pen / Line / Erase**. **No Highlighter, no Rectangle.** Desk dock has rectangle + Highlighter. New Plot [#887](https://github.com/IsaiahCalvo/Plot/issues/887). |
| Handles | phone tap | Tap on the rectangle selects **Viewport** (“Double-click to work on the plan”). **0** grabbers. New Plot [#888](https://github.com/IsaiahCalvo/Plot/issues/888). Source leftover `#739` (`HANDLE_PX` 8 vs kit 5.5). |
| Pinch | 390 **1201 ms** | **60 FPS** (n=71, avg 16.7, max 16.8). Pan 60 FPS. Zooms inside the tiny card only. |
| File / New Import | File tap true | Phone File first screen ends at **Add a Page**; last rows (New / Import, Open another, About) sit under the bar (`#754`). **No Settings** (`#814`). Desk File menu has New / Import…, Settings…, Keyboard shortcuts. Loop bar appears once a tool is armed (`#760`). |
| Measure | phone **127 ms** taps | Measure tile exists; taps hit Viewport (`#888`). No length readout. |
| Survey #2253 Fast 3G cold | **92388 ms** | First usable **never**. 2 s and 90 s: gold logo on `rgb(19,19,21)`, no Welcome back / Documents. Same ticket, splash not empty `#root`. |

**New issues:** Plot [#887](https://github.com/IsaiahCalvo/Plot/issues/887) phone Tools missing Highlighter/Rectangle. Plot [#888](https://github.com/IsaiahCalvo/Plot/issues/888) phone tap selects Viewport (double-click).

Comments: [#757](https://github.com/IsaiahCalvo/Plot/issues/757#issuecomment-7574397783) [#754](https://github.com/IsaiahCalvo/Plot/issues/754#issuecomment-7574397776) [#814](https://github.com/IsaiahCalvo/Plot/issues/814#issuecomment-7574397790) [#760](https://github.com/IsaiahCalvo/Plot/issues/760#issuecomment-7574397786) [#739](https://github.com/IsaiahCalvo/Plot/issues/739#issuecomment-7574398012) [#886](https://github.com/IsaiahCalvo/Plot/issues/886#issuecomment-7574398021) [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253#issuecomment-7574398007).

### W10 live Survey 360/390/430 vs 1440 + Walkthru #1010 recheck (~03:54 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099` + mock `:54521`. Docker still **no**. Playwright Chromium 360×780 / 390×844 / 430×932 hasTouch vs Survey desktop 1440×900. First pass **31336 ms**. Evidence `qa-evidence` [`b3144a3a`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w10/). Guest / made-up Cedar Studio QA only. No password. No product PR. `origin/master` still `29e3048e` (no #1010 fix).

| Probe | Timing | Result |
| --- | --- | --- |
| Documents list | home 360 **1827 ms**; 390 **1736**; 430 **1760**; 1440 **1739** | Phone: empty guest ledger, Search, Last edited, **New / Import** 113×28, Try a sample, bottom **Documents / Projects / Templates** 48 tall. 360 Search truncates “Search do…” but does not collide. Desk 1440: sidebar + File / Project / Last edited / Size, drag-PDF copy. |
| Editor toolbar | sample 360 **1980 ms**; 390 **1984**; 430 **1988**; 1440 **2008** | Phone: unlabeled **28×28** left rail (Pan / Select / Draw / Shapes / Text) + 1/1 + try-out chip + Pages dock (`#2168`). Desk: top dock + **96%** zoom rail. |
| Pens / highlighter / shapes | Draw / Pen / Hl / Shapes / Rect taps **true** on every size | Phone Draw strip: Pen / Highlighter / Eraser. Red 3 pt + yellow highlight. Desk same tools on the top dock. |
| Selection handles | Rect **203 ms** (390) | Phone: 4 corners + 4 edge pills + rotate + **Duplicate / Delete 40×40**. Desk: same grabbers + a color/stroke mini bar. Selector counted 2 labeled buttons; painted corners are in the shot. |
| Measure | Measure tap **true** | Phone flyout **Length / Area / Perimeter / Page scale…** 170×44 at y=679; rail Measure still **28×28** (`#2134`). Pages pill y=806 — flyout not covered this tick (`#2405` leftover). Desk Measure is a top-dock icon. |
| Pinch + pan | pinch wall **1205 ms**; pan **284 ms** | 390: pinch **58 FPS** (n=68, avg 17.2, p95 16.8, **max 33.4 ms**). Pan **60 FPS**. Sheet zooms. `zoomText` null on phone. Same hitch as W8, not the old 650–884 ms (`#2170`). |
| Offline / reconnect | 390 offline in the 9621 ms pass | Online highlighter + rectangle kept. After `setOffline` copy still **try-out / Sign in to save**. Reconnect same chip (`#2264`). |
| Walkthru #1010 | open **1453 ms**; sheet **2031 ms** | **Pages · 3**, Page 1/2/3 each **1 node**, Done. `hasAdd` / `hasDelete` / `hasReorder` all **false**. No fix on `29e3048e`. |

**New issue:** none (all unique gaps already owned).

Comments: [#1010](https://github.com/IsaiahCalvo/Walkthu/issues/1010#issuecomment-7574448724) [#2168](https://github.com/IsaiahCalvo/Survey/issues/2168#issuecomment-7574448728) [#2134](https://github.com/IsaiahCalvo/Survey/issues/2134#issuecomment-7574448763) [#2170](https://github.com/IsaiahCalvo/Survey/issues/2170#issuecomment-7574448729) [#2264](https://github.com/IsaiahCalvo/Survey/issues/2264#issuecomment-7574449347) [#2405](https://github.com/IsaiahCalvo/Survey/issues/2405#issuecomment-7574449329).

### W11 live tablet 768 / 1024 portrait+landscape across three apps (~04:00 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium hasTouch 768×1024 / 1024×768 / 1024×1366 / 1366×1024 vs 1440×900. First pass **82378 ms**. Evidence `qa-evidence` [`cae4565d`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w11/). Guest / made-up Cedar Studio QA only. No password. No product PR.

| Probe | Timing | Result |
| --- | --- | --- |
| Layout breakpoints | Survey home **1782–1832 ms**; Walkthru home **1187–1230**; Plot home **2306–2542** | Survey `/mobile`: **desktop** sidebar at every tablet size (short side ≥ 600, `#2191`). Walkthru: **stretched phone** including 1440 Expo web (`#842`). Plot: **desk** from 768 up (`phone` is &lt; 768). |
| Toolbars | sample/plan/job **841–2596 ms** | Survey tablet = 1440 top dock + +/- % rail (52 / 73 / 73 / 100 / 96). Walkthru = 28 px rail + Pen/Line/Arrow/Callout/Eraser, no %. Plot 768p compact palette (rect included); 1440 dock + Annotate flyout (Pen P / Highlighter HL). |
| Pen / handle / zoom vs desk | 768p / 1024p / 1440 full | Survey Draw/Pen/Hl/Shapes present; painted rect miss this tick (handleCount 0). Walkthru Pen tray, **0** grabbers (`#786`), no % (`#802`). Plot 768p **11%** / 1024p **18%** small sheet in grey vs 1440 **30%** fill (`#757`); Tab/rotate lands Viewport (`#888`). |
| Rotation mid-session | 768p→1024×768; 1024p→1366×1024 | Survey marks 99→99, desk chrome kept, zoom 52%→73% / 73%→100%. Walkthru plan + Lobby door kept; Worn tracker stays (`#860`). Plot svg 612→612; chrome 768p narrow → landscape **medium**, 1024p → **wide**. |
| Keyboard + touch | Tab ×6 + Ctrl+Z + tap | All three: `:focus-visible` **2px** ring. Survey letter chips (Polygon G / Polyline K / Measure). Plot Annotate shortcut list. Walkthru ring, no shortcut overlay. Search field not in the editor. Ctrl+Z no mark delta (no new stroke counted). |
| Plot Documents 768p | in the 8367 ms pass | Name/Project headers smash to **N#project** (`#884`). 768l and 1024p columns are separate. Copy still “Double-click a row to open it.” |

**New issue:** none (all unique gaps already owned).

Comments: [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191#issuecomment-7574553135) [#842](https://github.com/IsaiahCalvo/Walkthu/issues/842#issuecomment-7574553144) [#860](https://github.com/IsaiahCalvo/Walkthu/issues/860#issuecomment-7574553141) [#802](https://github.com/IsaiahCalvo/Walkthu/issues/802#issuecomment-7574553119) [#884](https://github.com/IsaiahCalvo/Plot/issues/884#issuecomment-7574553422) [#757](https://github.com/IsaiahCalvo/Plot/issues/757#issuecomment-7574553430) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7574553433).

### W12 live phone a11y + input edges (~04:08 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium 390×844 hasTouch vs landscape 844×390. Fake iPhone-14 OSK overlay 336 px portrait / 200 px landscape. CSS `zoom=2` plus CDP `setEmulatedOSTextScale` 2. pointerType pen 18 vs touch 18 vs palm 80/120. First pass **28683 ms** + follow-up **20642 ms** (**49325 ms**). Evidence `qa-evidence` [`a5156132`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w12/). Guest / made-up Cedar Studio QA only. No password. No product PR. No Nightly sign-in.

| Probe | Timing | Result |
| --- | --- | --- |
| 44 px hits 390 | Survey home **1691 ms** / sample **2166**; Walkthru home **1129** / plan **867**; Plot home **2688**; follow job **7497** | **Survey home 4/10 under:** Sign in **66×28**, Search **95×22**, New / Import **113×28**, Try a sample **135×28**. **Survey plan 15/29:** Zoom± **28**, Pan / Select / Draw / Shapes / Text **28**, More / History / presence **28**, Spaces / Survey **30**, Pages **124×30**, try-out Sign in **41×19**. **Walkthru home 0/2** (OAuth ≥44). **Walkthru plan 14/18:** prev/next **28×44**, 1/3 chip **112×28**, rail **28**, node Lobby door **61×40**, Notes **30**, Category **132×30**, Record **82×30**. **Plot Documents 6/9:** Open… **79×28**, New / Import **114×28**, unnamed rows **250×32**. Portrait job bar Find / Pages / Template / Tools / Layers / File **65×56**. Do not reopen Walkthru `#823`. |
| OS text 200% | in the 390 plan passes | `setEmulatedOSTextScale` 2: `html` still **16 px** on all three (`#2251` `#870`). |
| CSS / browser zoom 200% | same passes | Survey try-out banner clips over Draw / 1/1 / Pages. Walkthru Worn tracker wraps over **No category / Record**. Plot Keynote textareas paint **5 px** tall. Not a second 200% ticket. |
| Landscape 844×390 | Survey **4295 ms**; Walkthru **1327**; Plot **3100** + kb **4950** | Survey keeps phone chrome; page is a postage stamp (`#2131`). Walkthru Worn tracker eats the plan (`#860`). **Plot `htmlPhone` false** (`desk-stack is-landing`): icon rail, Issue Revision 0. Unique — new Plot [#889](https://github.com/IsaiahCalvo/Plot/issues/889). |
| OSK covering inputs | Walkthru notes in 4050 ms pass; Plot land kb **4950**; Survey scale follow **8008** | Walkthru **A note for the whole walkthrough** y **667–763** vs kbTop **508** still covered (`#871`). Survey guest still has **no** comments / issue-title (`#2224`); Measure / Page scale not on screen this tick. Plot 844: Page name / Floor / Building / Wing / Revision / Date / Description sit under the **200 px** kb (`#889`). Portrait Plot Search overlay covers the Find sheet, not a measure field. |
| Long-press / context menu | in 390 plan/job | Survey: **Pen P** tooltip, no `[role=menu]`. Walkthru: none. Plot: **Viewport** banner (`#888`), not a mark menu. Spec does not require a long-press menu — observation only. |
| Pen vs palm | strokePointers after Draw/Pen | Path-count delta **0** on all three. Events hit `ASIDE` / `BUTTON` / `DIV`, not the sheet. Do not claim palm still inks (`#841` leftover). Plot Tools still Select / Measure / Cloud / Text / Callout / Pen / Line / Erase — **no Hl / Rect** (`#887`). Tiny sheet leftover `#757`. |

**New issue:** Plot [#889](https://github.com/IsaiahCalvo/Plot/issues/889) landscape 844×390 is the desktop desk; Issue Revision / page fields sit under the keyboard.

Comments: [#2168](https://github.com/IsaiahCalvo/Survey/issues/2168#issuecomment-7574684225) [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251#issuecomment-7574684262) [#2131](https://github.com/IsaiahCalvo/Survey/issues/2131#issuecomment-7574684220) [#2224](https://github.com/IsaiahCalvo/Survey/issues/2224#issuecomment-7574684215) [#823](https://github.com/IsaiahCalvo/Walkthu/issues/823#issuecomment-7574684596) [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870#issuecomment-7574684590) [#871](https://github.com/IsaiahCalvo/Walkthu/issues/871#issuecomment-7574684574) [#860](https://github.com/IsaiahCalvo/Walkthu/issues/860#issuecomment-7574684619) [#841](https://github.com/IsaiahCalvo/Walkthu/issues/841#issuecomment-7574686408) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7574684945) [#757](https://github.com/IsaiahCalvo/Plot/issues/757#issuecomment-7574684902) [#887](https://github.com/IsaiahCalvo/Plot/issues/887#issuecomment-7574686443).

### W13 live phone CPU 4× Fast 3G + 10 min draw + visibility + flaky (~04:25 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium 390×844 hasTouch. CPU **4×** + Fast 3G (562.5 ms RTT, 1.6 Mbps / 750 kbps) on cold starts only. Endurance unthrottled. First pass **831180 ms**. Evidence `qa-evidence` [`8d1e7a4e`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w13/). Guest / made-up Cedar Studio QA only. No password. No product PR. No Nightly sign-in.

| Probe | Timing | Result |
| --- | --- | --- |
| CPU 4× + Fast 3G cold | Survey **92421 ms**; Walkthru **16257**; Plot **96889** | Survey first usable **never** — gold logo on `rgb(19,19,21)` (`#2253`). Walkthru usable **16189 ms** (Continue with Google); 2 s still white. Plot first usable **never** — empty grey/white, `goto` timeout, htmlLen **1149**. New Plot [#891](https://github.com/IsaiahCalvo/Plot/issues/891). Unthrottled opens: Survey sample **6007 ms**, Walkthru plan **1842**, Plot job **4666**. |
| Memory after 10 min drawing | parallel endurance ~**625 s** | Survey **did** ink: heap **155.8 → 230.1 MB** (+**74.3**), CDP **74.2 → 161.7**, paths **81 → 215**, 67 strokes, **no crash**. New Survey [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453). Walkthru heap **43.9 → 37.1**, paths **32** (Pen strip armed, box miss — not a memory close). Plot heap **276.5 → 256.4**, paths **611** (Viewport ate strokes, `#888`; closed `#789` not reopened). |
| Background / foreground | `Page.setWebLifecycleState` frozen→active | All three: page stayed open, path counts **kept**. Survey red strokes still on the sheet after fg. `document.visibilityState` stayed `visible` in headless (CDP freeze did not flip the flag). Spec row 6: take kept. |
| Flaky mid-save | offline during stroke + photo tap | Survey marks **kept**; copy still try-out / Sign in (`#2264`). Walkthru **silent** (`#863`); Photo tap, **no** filechooser / Saving (`#873`). Plot **silent** + Viewport — new Plot [#892](https://github.com/IsaiahCalvo/Plot/issues/892). |

**New issues:** Plot [#891](https://github.com/IsaiahCalvo/Plot/issues/891) Fast 3G + 4× CPU blank. Plot [#892](https://github.com/IsaiahCalvo/Plot/issues/892) silent offline mid-stroke. Survey [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453) 10 min draw heap +74 MB.

Comments: [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253#issuecomment-7575010675) [#2264](https://github.com/IsaiahCalvo/Survey/issues/2264#issuecomment-7575010681) [#2123](https://github.com/IsaiahCalvo/Survey/issues/2123#issuecomment-7575010673) [#863](https://github.com/IsaiahCalvo/Walkthu/issues/863#issuecomment-7575010663) [#873](https://github.com/IsaiahCalvo/Walkthu/issues/873#issuecomment-7575010900) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7575010901) [#789](https://github.com/IsaiahCalvo/Plot/issues/789#issuecomment-7575010909).

### W14 retest sweep + real Walkthru 10 min ink (~04:42 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium 390×844 hasTouch (landscape 844×390, tablet 768). Fast 3G 20 s confirm only. Walkthru endurance unthrottled. Sweep **68996 ms** + Plot/notes retry **36913** + File retry **5563** + ink **603311** ≈ **715 s**. Evidence `qa-evidence` [`aa9caf63`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w14/). Guest / made-up Cedar Studio QA only. No password. No product PR. No Nightly sign-in.

SHAs **unchanged** vs W13: Walkthu `origin/master` `29e3048e`, Survey `origin/main` `c27c2d7`, Plot live `f31cd00`. **No GitHub retest comments** — none of the listed leftovers moved.

W13 Walkthru 10 min miss fixed: `planBox` = largest visible `canvas|img|svg` with w/h > 80 (cream plan **330×248**), not the first 20×20 SVG. Prove stroke path delta **+1**, then **884** strokes over **600 s**.

| Probe | Timing | Result |
| --- | --- | --- |
| Fast 3G 20 s confirm | Survey **20260 ms**; Plot **25059** | Survey still **never** usable — gold logo on `rgb(19,19,21)` (`#2253`). Plot still **never** — empty grey/white, `goto` timeout (`#891`). |
| Walkthru 10 min ink/heap | **603311 ms**; prove **2311** | Paths **22 → 907** (+**885**). Heap **41.9 → 78.0 MB** (+**36.1**), CDP **30.4 → 66.4**, peak **128.7**, GC oscillated ~53–129. **No crash.** Not a Survey-style monotonic leak (`#2453` stands on Survey only). [after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w14/ink/10min-after.png?raw=true) |
| Survey 390 leftovers | **5023 ms** | Rail **12** hits ≤30 px (`#2168`). Try-out / Sign in while offline; marks kept (`#2264`). |
| Walkthru 390 leftovers | **2897** + notes **2021** | Pages · 3, no add/delete/reorder (`#1010`). Notes textarea 667–763 covered by 336 px OSK (`#871`). Offline **silent** (`#863`). Photo → Add media, no Saving (`#873`). OS text scale 2, html still **16 px** (`#870`). Landscape Worn tracker (`#860`). |
| Plot 390 leftovers | open **23057**; File **5563** | Tools: Select / Measure / Cloud / Text box / Callout / Pen / Line / Erase — **no Hl / Rect** (`#887`). Viewport banner after stroke (`#888`). Sheet **378×378** top-clamped (`#757`). File sheet last rows under dock (`#754`); **no Settings** (`#814`). Offline **silent** (`#892`). |
| Plot landscape / 768 | land **4625**; 768 **4839** | 844×390 job is **desk** (Issue Revision + inspector) (`#889`). 768 docs header smash **Nproject** (`#884`). |

**New issues:** none. **Comments:** none (nothing moved).

### W15 pinch/pan + split 507/694 + camera capture + safe-area/dvh (~04:48 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium 390×844 and iPad **820×1180**, split **507×1180** / **694×1180**, `hasTouch`. First pass **102173 ms** + camera follow **11747** + More **4628**. Evidence `qa-evidence` [`b8213c4c`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w15/). Guest / made-up Cedar Studio QA only. No password. No product PR. No Nightly sign-in. SHAs unchanged (`29e3048e` / `c27c2d7` / `f31cd00`).

| Probe | Timing | Result |
| --- | --- | --- |
| Pinch + pan 390 / iPad | Survey **9273 / 9506**; Walkthru **6063 / 6200**; Plot **8466 / 8480** | Two-finger pinch **did not ink** on all three. Survey 390 sheet **326 → 970 → 313** (max **3107**); iPad zoom **533%**. Walkthru max **5×** (330→1650 / 760→3800), no % (`#802` / `#2110`). Plot 390 pinch **378 → 1125** but **Viewport** owns pan+momentum (`#888`); iPad **820 desk**, pinch no-op 12% (`#889`). One-finger pan with Pen **inks** Walkthru (no Pan tool) — new [#1014](https://github.com/IsaiahCalvo/Walkthu/issues/1014). [Walkthru pan](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w15/pinch/walkthru-390-pan.png?raw=true) |
| Split 507 / 694 | Survey **4243 / 4249**; Walkthru **1798 / 1972**; Plot **6028 / 6080** | Survey **507** stays phone tabs; **694** is desktop sidebar (`#2191`). Walkthru both widths stretched phone (`#842`). Plot **507** phone dock; **694** still phone Documents (breakpoint &lt; 768). |
| Camera / `capture` | **18458** + follow **11747** + More **4628** | Survey guest sample: **no** Camera/Insert (More = Annotate/Export only); file inputs PDF-only, `capture=null`. New Survey [#2456](https://github.com/IsaiahCalvo/Survey/issues/2456). Walkthru Photo = `Alert` Cancel/Camera/Photo library, no `input[capture]`; Cancel **kept** the plan (`#873`). |
| Safe-area / dvh | Survey **4447**; Walkthru **1960**; Plot **4013** | Survey meta **has** `viewport-fit=cover`; Chromium `env()` is **0** so header still y=0 (`#2347`). Walkthru meta **no** `viewport-fit=cover` — new [#1013](https://github.com/IsaiahCalvo/Walkthu/issues/1013). Plot same, B01 in notch — new Plot [#894](https://github.com/IsaiahCalvo/Plot/issues/894). Layout 728 vs 844: docks follow layout height. |

**New issues:** Walkthru [#1014](https://github.com/IsaiahCalvo/Walkthu/issues/1014) no Pan (Pen drag inks). Walkthru [#1013](https://github.com/IsaiahCalvo/Walkthu/issues/1013) no `viewport-fit=cover`. Plot [#894](https://github.com/IsaiahCalvo/Plot/issues/894) no `viewport-fit=cover`. Survey [#2456](https://github.com/IsaiahCalvo/Survey/issues/2456) guest no Camera/`capture`.

Comments: [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191#issuecomment-7575402039) [#842](https://github.com/IsaiahCalvo/Walkthu/issues/842#issuecomment-7575402025) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7575402033) [#889](https://github.com/IsaiahCalvo/Plot/issues/889#issuecomment-7575402042) [#802](https://github.com/IsaiahCalvo/Walkthu/issues/802#issuecomment-7575402413) [#873](https://github.com/IsaiahCalvo/Walkthu/issues/873#issuecomment-7575402403) [#2347](https://github.com/IsaiahCalvo/Survey/issues/2347#issuecomment-7575402405).

### W16 live phone a11y + long-press + double-tap + PWA (~04:51 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium 390×844 `hasTouch`. axe-core 4 injected (no Lighthouse CLI). First pass **44168 ms**. Evidence `qa-evidence` [`aa901fc0`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w16/). Guest / made-up Cedar Studio QA only. No password. No product PR. No Nightly sign-in. SHAs unchanged (`29e3048e` / `c27c2d7` / `f31cd00`) — **no leftover re-sweep**.

| Probe | Timing | Result |
| --- | --- | --- |
| axe + Tab + icon labels | Survey home **2225** / plan **4455**; Walkthru home **1523** / plan **1557**; Plot home **3428** / job **3423** | Survey: `html-has-lang` + `user-scalable=no` (`#2251`); plan also `label-content-name-mismatch` on **1 / 1** (`aria-label=Jump to page`), `scrollable-region-focusable` on the PDF viewer. Icon-only rail **named** (Back, Export, Pan, Draw, …). Tab: Documents Sign in → Search → Last edited → New; plan first stop is an unnamed `DIV` then hub Spaces / Pages / Survey then Back. Walkthru: `lang=en`; plan `label-content-name-mismatch` on 1/3 / Category / Record (accessible names are *more* than visible text — not filed); rail icons **named**; Tab Back → 1/3 → Next → Sync → Select… → Lobby door. Computed `color: #000` on Walkthru icons is a RN-web false fail — shot is light-on-dark. Plot axe **0**; dock Find/Pages/… have visible text; unnamed **250×32** rows stay `#754`. |
| Long-press / context menu | Survey **5002**; Walkthru **3871**; Plot **4113** | Survey hold+`contextmenu` on the sample sheet opens **Page 1** (Paste in place / Select all / Insert / Rotate / Delete) — **no** `getSelection()`. New [#2460](https://github.com/IsaiahCalvo/Survey/issues/2460). [sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w16/longpress/survey-sheet.png?raw=true) Walkthru plan + **Lobby door**: no menu, no callout (node highlight only). Plot 800 ms hold: none; synthetic `contextmenu`: Paste / Select all / Copy picture (app menu, no callout). Spec still does not require a mark menu. |
| Double-tap vs zoom | Survey **4347**; Walkthru **1810**; Plot **3218** | Survey 326→326, no action. Walkthru **330→660** (2× zoom, Lobby door clipped) — leftover `#802` (pinch/double-tap can stay); Select did not place a node. Plot no Viewport banner this tick (`#888`); w 0→422 as the surface painted. |
| PWA / install | **4875 ms** | Survey: `manifest.json` complete (192/512/maskable, `display: standalone`, dark theme) but **no** `rel=manifest`, `/sw.js` HTML, SW regs `[]`, offline `ERR_INTERNET_DISCONNECTED` (`#2192`). Walkthru Expo web: no manifest / apple-touch / theme-color (`#759` is Next; native is store; `#865` stays closed). Plot: apple-touch-icon no sizes, no manifest, all three paths HTML — new [#895](https://github.com/IsaiahCalvo/Plot/issues/895). |

**New issues:** Survey [#2459](https://github.com/IsaiahCalvo/Survey/issues/2459) no `html lang`. Survey [#2460](https://github.com/IsaiahCalvo/Survey/issues/2460) long-press opens Page 1 menu. Plot [#895](https://github.com/IsaiahCalvo/Plot/issues/895) not installable.

Comments: [#2192](https://github.com/IsaiahCalvo/Survey/issues/2192#issuecomment-7575477766) [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251#issuecomment-7575477757) [#802](https://github.com/IsaiahCalvo/Walkthu/issues/802#issuecomment-7575477784) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7575477754) [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7575478014).

### W17 live phone idle CPU + 52-page PDF + export/share + orientation (~05:17 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium 390×844 `hasTouch`, CPU **4×** on idle only. Idle **610824 ms** + follow **246130 ms** + first pass rest. Evidence `qa-evidence` [`89c60d1f`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w17/). Guest / made-up Cedar Studio QA only. No password. No product PR. No Nightly sign-in. SHAs unchanged (`29e3048e` / `c27c2d7` / `f31cd00`) — **no leftover re-sweep**.

| Probe | Timing | Result |
| --- | --- | --- |
| Idle 5 min CPU 4× + frozen 5 min | Survey open **10380**; Walkthru **4751**; Plot **7190**; wall **610824** | **No hot rAF loop.** Survey rAF ~**1/s** then frozen stops it; script **+0.125 s** / **+0.093 s**; heap 156→145. Walkthru rAF 25→29; script **+0.236** / **+0.005**; heap 44→40. Plot rAF 7→27; script **+0.32** / **+0.23** while frozen; heap **199→266 MB** — new [#899](https://github.com/IsaiahCalvo/Plot/issues/899). Frozen does not flip `visibilityState`. |
| 52-page PDF | Survey **13123**; Walkthru **9701**+**1826**; Plot import in File follow | Survey (device-files): **1 / 52** immediate, **52** page divs / **4** canvases (lazy raster), scroll **22 FPS** p95 **116.7 ms** — new [#2463](https://github.com/IsaiahCalvo/Survey/issues/2463). [p1](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w17/bigpdf/survey-52-p1.png?raw=true) Walkthru Expo: **no** file input, Pages · 3 no Add (`#1006` `#1010`). Plot: **Give a DXF, DWG, or SVG file** — new [#898](https://github.com/IsaiahCalvo/Plot/issues/898). |
| Export / share 390 | Survey **6343**; Walkthru **5343**; Plot File **224629** | Survey Export as **Download PDF** → `Sample floor plan-annotated.pdf` **3337 B** `%PDF-1.7`, toast Downloaded; **no** `navigator.share`. Plot File **Export PDF** → `Plot Test.pdf` **69938 B**. Walkthru **zero** Export/Share — new [#1019](https://github.com/IsaiahCalvo/Walkthu/issues/1019) (not photo `#1009`). |
| Orientation mid-stroke / mid-dialog | Survey **5672**; Walkthru **2836**; Plot **4889** | Survey 844×390 keeps phone chrome; Export dialog kept, try-out banner overlaps (`#2264`). Walkthru phone chrome + Worn tracker (`#860`). Plot landscape is **desk** (Issue Revision / Viewport) (`#889` `#888`). Stroke path not counted (PDF canvas / Plot line). |

**New issues:** Survey [#2463](https://github.com/IsaiahCalvo/Survey/issues/2463) 52-page scroll hitch. Plot [#899](https://github.com/IsaiahCalvo/Plot/issues/899) idle heap +67 MB. Plot [#898](https://github.com/IsaiahCalvo/Plot/issues/898) PDF import rejected. Walkthru [#1019](https://github.com/IsaiahCalvo/Walkthu/issues/1019) no plan Export/Share.

Comments: [#1006](https://github.com/IsaiahCalvo/Walkthu/issues/1006#issuecomment-7575933134) [#1009](https://github.com/IsaiahCalvo/Walkthu/issues/1009#issuecomment-7575933123) [#1010](https://github.com/IsaiahCalvo/Walkthu/issues/1010#issuecomment-7575933136) [#2170](https://github.com/IsaiahCalvo/Survey/issues/2170#issuecomment-7575933126) [#889](https://github.com/IsaiahCalvo/Plot/issues/889#issuecomment-7575933330) [#860](https://github.com/IsaiahCalvo/Walkthu/issues/860#issuecomment-7575933336).

### W3 03:53 UTC tick — idle

Probes 1–6 already filed. **No new probe.** Stack: Survey Vite `:5199` 200; Expo web `:8099` 200; mock `:54521` 404; Plot Vite `:5173` 200; Supabase `:54421` 000. Waiting on the 3h window-end timer.

### W3 04:09 UTC tick — idle

Probes 1–6 already filed. **No new probe.** Stack: Survey Vite `:5199` 200; Expo web `:8099` 200; mock `:54521` 404; Plot Vite `:5173` 200; Supabase `:54421` 000. Waiting on the 3h window-end timer.

### W3 04:42 UTC tick — idle

Probes 1–6 already filed. **No new probe.** Stack: Survey Vite `:5199` 200; Expo web `:8099` 200; mock `:54521` 404; Plot Vite `:5173` 200; Supabase `:54421` 000. Waiting on the 3h window-end timer.

### W3 05:18 UTC tick — idle

Probes 1–6 already filed. **No new probe.** Stack: Survey Vite `:5199` 200; Expo web `:8099` 200; mock `:54521` 404; Plot Vite `:5173` 200; Supabase `:54421` 000. Waiting on the 3h window-end timer.

### W18 live phone a11y 390+360 + OSK + pinch vs page zoom (~05:25 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. Docker still **no**. Playwright Chromium **390×844** and **360×800** `hasTouch`. Fake iPhone 14 OSK overlay **336px**; Android-style viewport shrink `innerH-336`. First pass **55387 ms** + follow **153076 ms** (Plot B01 locator ~45 s timeout, UI was up). Evidence `qa-evidence` [`3a51f533`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w18/). Guest / made-up Cedar Studio QA only. No password. No product PR. No Nightly sign-in. SHAs unchanged (`29e3048e` / `c27c2d7` / `f31cd00`) — **no leftover re-sweep** of issues closed since W14.

| Probe | Timing | Result |
| --- | --- | --- |
| Hits + labels 390 | Survey home **2002** / plan **3563** (open **3264**); Walkthru home **1313** / plan **1324**; Plot home **3281** / job chrome later | Survey home **4/10** under 44 (`#2168`). Plan **14/28** rail 28×28 **named**; **5 unnamed** flyout 104×44 — new [#2464](https://github.com/IsaiahCalvo/Survey/issues/2464). Walkthru home OAuth **0/2**; plan **14/18** rail **named** (do not reopen `#823`). Plot Documents unnamed 250×32 rows stay `#754`. |
| Hits + labels 360 | Survey home **1860** / plan **3624** (open **3313**); Walkthru home **1335** / plan **1307**; Plot home **3139** | **Same under44 counts as 390** (no extra 360 smash). Flyout unnamed 88×44. Plot job real chrome **3/10** under 44 = Keynote textareas **67×5** (`#757`); dock Find/Pages/Template/Tools/Layers/File **named**. [360 plan](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w18/hits/survey-plan-360.png?raw=true) [Plot job](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w18/hits/plot-job-real-360.png?raw=true) |
| Tab + OSK overlay | with hits | Survey: Sign in → Search → Last edited → New → Try sample → **Documents/Projects/Templates @793 COVERED** — new [#2465](https://github.com/IsaiahCalvo/Survey/issues/2465). Walkthru plan: Back → 1/3 → Next → Sync → Select… named. Notes+OSK Tab hits **Paste/Copy @792** under keys (`#871`). Plot dock labelled. |
| OSK cover / jump | overlay + shrink | Survey Search **not** covered (y=57); shrink `lost=false` `jumped=false`. Walkthru Notes overlay **covered** 390+360 (`#871`); Android shrink **jumps** 623→287, field stays, restore OK. Plot Keynote y=82 and Find y=6 **not** covered. Guest Survey still no issue-title field (`#2224`). [notes overlay](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w18/kb/walkthru-notes-390.png?raw=true) [notes shrink](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w18/kb/walkthru-notes-shrink-360.png?raw=true) |
| Pinch vs page zoom + dbltap | Survey pinch **5305** (open **3768**); Walkthru **2554**; Plot **3955**; dbl ~500 | **visualViewport.scale stayed 1** on all three — pinch zooms the **plan**, not the browser page. Sheet: Survey 326→889→325; Walkthru 330→649; Plot 0→422. Double-tap: Survey no zoom; Walkthru **660→330** plan reset (`#802`); Plot 422→422; page scale still 1. [Survey pinch](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w18/pinch/survey-in.png?raw=true) |

**New issues:** Survey [#2464](https://github.com/IsaiahCalvo/Survey/issues/2464) unnamed tool flyout. Survey [#2465](https://github.com/IsaiahCalvo/Survey/issues/2465) Tab into covered hub.

Comments: [#2168](https://github.com/IsaiahCalvo/Survey/issues/2168#issuecomment-7576061330) [#871](https://github.com/IsaiahCalvo/Walkthu/issues/871#issuecomment-7576061327) [#802](https://github.com/IsaiahCalvo/Walkthu/issues/802#issuecomment-7576061316) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7576061339) [#2224](https://github.com/IsaiahCalvo/Survey/issues/2224#issuecomment-7576061541).

### W3 05:20 UTC tick — idle

Probes 1–6 already filed. **No new probe.** Stack: Survey Vite `:5199` 200; Expo web `:8099` 200; mock `:54521` 404; Plot Vite `:5173` 200; Supabase `:54421` 000. Waiting on the 3h window-end timer.

### W18 stack-up recheck (~05:28 UTC)

Docker **still not installed**; `e2e:stack:up` cannot start Kong. Local stub on `:54421` now **200** (`audit-local-stub`, not Kong). Survey `:5199` 200, Expo `:8099` 200, Plot `:5173` 200, mock `:54521` 404. Recheck **99981 ms**. Evidence [`4b8b4c87`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w18-stack/). Did not refile [#2464](https://github.com/IsaiahCalvo/Survey/issues/2464) [#2465](https://github.com/IsaiahCalvo/Survey/issues/2465).

| Probe | Timing | Result |
| --- | --- | --- |
| Hits 390+360 | Survey plan open **3783** / **3893**; Plot job **11787** / **11256** | Same under44 counts. Survey unnamed flyout still 5 (`#2464`). Plot **job kept open**: dock **named**; under44 = Keynote **67×5** (`#757`). Tab on job reaches **Find/Pages @788 COVERED** — new Plot [#902](https://github.com/IsaiahCalvo/Plot/issues/902). |
| OSK | Plot Find **11621**; Keynote **11612** | Survey Search still not covered. Walkthru Notes still overlay-covered (`#871`). **Plot Find y1=37 not covered**; Keynote y1=85 not covered. [Find](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w18-stack/kb/plot-search-390.png?raw=true) |
| Pinch / dbltap | Survey pinch **5229**; Plot pinch **13406** | `visualViewport.scale` still **1**. Survey sheet 326→889; Walkthru 330→622; Plot 422 unchanged. Dbltap Walkthru 660→330 plan (`#802`); Survey/Plot no page zoom. |

**New issues:** Plot [#902](https://github.com/IsaiahCalvo/Plot/issues/902) Tab into covered Find/Pages dock.

Comments: [#2464](https://github.com/IsaiahCalvo/Survey/issues/2464#issuecomment-7576133704) [#2465](https://github.com/IsaiahCalvo/Survey/issues/2465#issuecomment-7576133705).

### W19 PWA + deep links + contrast + Plot open profile (~05:33 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. **Backend: local stub `:54421` (GET / 200, not Kong; Docker still missing).** Walkthru mock `:54521` 404 on `/`. Plot jobs are local files, not that stub. First pass **58390 ms** + follow **35001 ms**. Evidence [`8b8cabc1`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w19/). Guest / made-up Cedar Studio QA. No password. No product PR. No Nightly sign-in. SHAs unchanged (`29e3048e` / `c27c2d7` / `f31cd00`).

| Probe | Timing | Result |
| --- | --- | --- |
| PWA / A2HS / splash / offline | **9700 ms** | Survey: `manifest.json` standalone + 192/512/maskable but **no** `rel=manifest`, no splash (`apple-touch-startup-image` 0), no `apple-mobile-web-app-capable`; `/sw.js` HTML; offline **dino** (`#2192`). Walkthru Expo: all manifest/sw/icon paths HTML (`#759`; `#865` stays closed). Plot: same as W16 (`#895`). Standalone `matchMedia` mock does not change chrome. [offline](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w19/pwa/survey-offline.png?raw=true) |
| Deep links 390 | invite/guest/project **~650** splash; **8 s** follow | `/invite/…` signed out → Sign in to accept (`#2262`). `?guest=` / `?project=` signed out **and** after Continue without an account → empty Documents, query ignored. Walkthru `/shared/…` → Google/Microsoft (`#883`). `?auditPlan=1` opens Lobby door. Plot `?plot=Plot Test/Test.plt` lands **B01** (**3428 ms**). [invite](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w19/deeplink/invite-8s.png?raw=true) |
| Dark / contrast / forced-colors | Survey dark **3631**; Plot dark **3433**; Walkthru **1189** | Dark+`prefers-contrast: more` readable. Walkthru computed 17× `color:#000` is RN-web false fail. **Forced-colors:** Survey rail glyphs empty — new [#2467](https://github.com/IsaiahCalvo/Survey/issues/2467). Walkthru plan sheet **black** — new [#1021](https://github.com/IsaiahCalvo/Walkthu/issues/1021). Plot dock still labelled; sheet visible. Plot ignores OS dark (stays light). `#2169` sun wash not re-filed. |
| Plot job open profile | warm Find **2969**; intercepted **4893 / 4699** | POST `/api/plots/open` **8–9 ms**, **43044 B**. DCL **2010–3161 ms** from **~1800** Vite `/src/*.ts` modules. Remaining ~1 s is `openJob` + `settlePlansOnOpen` + first render. W18 11.5 s was cold Vite, not PLT parse. Commented [#777](https://github.com/IsaiahCalvo/Plot/issues/777#issuecomment-7576227829). |

**New issues:** Survey [#2467](https://github.com/IsaiahCalvo/Survey/issues/2467) forced-colors rail. Walkthru [#1021](https://github.com/IsaiahCalvo/Walkthu/issues/1021) forced-colors plan.

Comments: [#777](https://github.com/IsaiahCalvo/Plot/issues/777#issuecomment-7576227829) [#2192](https://github.com/IsaiahCalvo/Survey/issues/2192#issuecomment-7576227832) [#895](https://github.com/IsaiahCalvo/Plot/issues/895#issuecomment-7576228169) [#2262](https://github.com/IsaiahCalvo/Survey/issues/2262#issuecomment-7576228168) [#883](https://github.com/IsaiahCalvo/Walkthu/issues/883#issuecomment-7576228156).

### W20 live phone Fast 3G+10s offline + 60s hide + OS/browser text (~05:42 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. **Backend: local stub `:54421` (GET / 200, not Kong; Docker still missing).** Walkthru mock `:54521` 404 on `/`. Plot jobs are local files, not that stub. First pass **381996 ms**. Evidence [`48681b13`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w20/). Guest / made-up Cedar Studio QA. No password. No product PR. No Nightly sign-in. SHAs unchanged (`29e3048e` / `c27c2d7` / `f31cd00`) — **no leftover re-sweep** of closed-by-commit. Fast 3G applied **after** home/plan was already up (did not re-run 90 s cold `#2253` / `#891`). Hide used `document.hidden` + `visibilitychange` (W13 freeze did not flip `visibilityState`).

| Probe | Timing | Result |
| --- | --- | --- |
| Fast 3G then 10 s offline mid-action | Survey open **3895**, net **15415**; Walkthru open **1216**, net **12581**; Plot open **3793**, net **15024** | Survey Pen stroke **kept** (paths 78→85→86). No keep-working banner. One POST `/rest/v1/rpc/get_my_feature_flags` to the stub. Copy still try-out (`#2264`). Walkthru note **w20 offline note** listed; paths 32→37; 0 POSTs; plan chrome silent (`#863`; banner regex true from Notes sheet text, not an airplane). Plot keynote **w20 flaky note** kept; **4×** `POST /api/plots/save` at 4260 / 6269 / 10277 / 14166 ms (~2 s then ~4 s backoff). No offline banner (`#892`). Recover = retry, not chrome. [Survey reconnect](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/net/survey-reconnected.png?raw=true) [Walkthru notes](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/net/walkthru-offline-10s.png?raw=true) [Plot offline](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/net/plot-offline-10s.png?raw=true) |
| Fast 3G plan load after home | Survey home **1779**, plan **30016**; Plot home **2475**, plan **85000** | Survey stays **Opening Sample floor plan…** **1 / –**, canvas=false, no retry — new [#2470](https://github.com/IsaiahCalvo/Survey/issues/2470) (follow-on to cold splash `#2253`). Plot blank white, Find never appears (`#891`). Unthrottled sample/job in the same hour is 3–4 s. [Survey Opening](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/net/survey-plan-load-fast3g.png?raw=true) [Plot blank](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/net/plot-plan-load-fast3g.png?raw=true) |
| Hide 60 s (`visibilitychange`) mid-edit | Survey **64331**; Walkthru **61411**; Plot **63955** | `visLog` hidden → visible (~60.00 s). State **kept** on all three. Survey/Walkthru **0** POSTs during hide. Plot **1** `POST /api/plots/save` during hide, **not** a duplicate pair. No resync chrome. [Plot after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/bg/plot-after-60s.png?raw=true) |
| OS text 130% / 200% + browser zoom 200% | Survey **4238 / 4280 / 4061**; Walkthru **1600 / 1569 / 1548**; Plot **4093 / 4044 / 3963** | `setEmulatedOSTextScale` 1.3 and 2.0: `html` still **16 px** on all three. Survey leftover `#2251`; Walkthru leftover `#870`; Plot new [#903](https://github.com/IsaiahCalvo/Plot/issues/903). `setPageScaleFactor` 2: same 16 px, no extra clip. Survey Sample/More overlap **44×36** is the try-out chip vs More, not scale. [Survey 130%](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/text/survey-os130.png?raw=true) [Walkthru 130%](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/text/walkthru-os130.png?raw=true) [Plot 130%](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w20/text/plot-os130.png?raw=true) |

**New issues:** Survey [#2470](https://github.com/IsaiahCalvo/Survey/issues/2470) Fast 3G Opening… after home. Plot [#903](https://github.com/IsaiahCalvo/Plot/issues/903) OS text 130%/200% stays 16 px.

Comments: [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253#issuecomment-7576404836) [#891](https://github.com/IsaiahCalvo/Plot/issues/891#issuecomment-7576404803) [#892](https://github.com/IsaiahCalvo/Plot/issues/892#issuecomment-7576404824) [#863](https://github.com/IsaiahCalvo/Walkthu/issues/863#issuecomment-7576405151) [#2264](https://github.com/IsaiahCalvo/Survey/issues/2264#issuecomment-7576405191) [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251#issuecomment-7576405158) [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870#issuecomment-7576405180).

### W21 live phone gestures 390+iPad + landscape notch + 5 min markup (~06:04 UTC)

Survey Vite `:5199` guest `/mobile`. Expo web `:8099`. Plot Vite `:5173` guest **Plot Test**. **Backend: local stub `:54421` (GET / 200, not Kong; Docker still missing).** Walkthru mock `:54521` 404 on `/`. Plot jobs are local files, not that stub. First pass **1000416 ms** + handle follow **16020 ms**. Evidence [`f8b8f668`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w21/). Guest / made-up Cedar Studio QA. No password. No product PR. No Nightly sign-in. SHAs unchanged (`29e3048e` / `c27c2d7` / `f31cd00`). Kit: visual **5.5** / mouse pad **20** / touch pad **44**. Two-finger pan used dual `touch` points (not W15 `synthesizeScrollGesture`). Notch used `Emulation.setSafeAreaInsetsOverride` {47, 34}. Leak = 5 min continuous Pen zigzags (~80 ms) with heap + DOM samples every 30 s (not W13 10 min / 67 strokes, not W17 idle).

| Probe | Timing | Result |
| --- | --- | --- |
| Pinch + two-finger pan 390 / iPad | Survey **9756 / 10114**; Walkthru **4760 / 4963**; Plot **7791 / 31460** (iPad open **27321**) | Pinch **did not ink**. Survey 390 sheet **326 → 970 → 354**, two-finger **pans**. iPad is **desktop** 166% (`#2191`) **684 → 2036**, pan true. Walkthru pinch **330 → 664 → 330** / **760 → 1593 → 760**, two-finger **does not pan** — new [#1025](https://github.com/IsaiahCalvo/Walkthu/issues/1025). Plot 390 **378 → 1125**, pan moves **Viewport** (`#888`); iPad desk 12% pinch no-op (`#889`). [Survey pinch](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/gest/survey-390-pinch.png?raw=true) [Walkthru pinch](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/gest/walkthru-390-pinch.png?raw=true) [Plot Viewport](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/gest/plot-390-handles.png?raw=true) |
| Long-press / pen / palm vs kit 5.5/20/44 | with gestures; follow **16020** | Survey 390: Pen **+2** paths; palm 80/120 **0**; `pointerType=pen` **+1**. Long-press **Annotation** Cut/Copy/Duplicate/Delete (`#2460`). Walkthru gesture pass **0** ink (box after pinch); 5 min loop **did** ink. Palm 80/120 **0**. **0** grabbers (`#786`). Plot Pen **0** (Viewport). “Handle” = Viewport frame **410.6×291**, not a 5.5 grip. Survey follow circles **13.2 / 16.7** px (≈ kit diameter); hit-pad nodes not in the DOM. Desk Survey circles **8–15**. [Survey menu](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/gest/survey-390-longpress.png?raw=true) |
| Landscape mid-edit + notch | Survey **5422**; Walkthru **2373**; Plot **5456** | `setSafeAreaInsetsOverride` succeeds; `env()` still empty. Survey portrait toolbar **top=48**; **landscape top=1** under the notch (`#2347`). Stroke kept. Walkthru portrait **top=47**; landscape **top=0** + Worn tracker (`#1013` `#860`). Plot portrait B01 **top=8** (`#894`); landscape **desk** Issue Revision (`#889`). [Survey land](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/land/survey-landscape-notch.png?raw=true) [Plot land](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/land/plot-landscape-notch.png?raw=true) |
| 5 min continuous markup | Survey **306128**; Walkthru **301838**; Plot **304324** | Survey **576** strokes: heap **151.7 → 3923.2 MB** (**+3771.5**), DOM **+2883**, nodes **+2815**, paths **61 → 1213** — comment [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453#issuecomment-7576831773) (~6.5 MB/stroke). Walkthru **885** strokes: heap **+83.1** with GC (down to 63 mid-run), DOM **+1770** tracks paths. Plot **1328** strokes: **0** new paths, heap **−44.6 MB** (`#888`). No crash. [Survey 5 min](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/leak/survey-end.png?raw=true) [Walkthru 5 min](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w21/leak/walkthru-end.png?raw=true) |

**New issues:** Walkthru [#1025](https://github.com/IsaiahCalvo/Walkthu/issues/1025) two-finger pan no-op.

Comments: [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453#issuecomment-7576831773) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7576831757) [#889](https://github.com/IsaiahCalvo/Plot/issues/889#issuecomment-7576831770) [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191#issuecomment-7576832140) [#2347](https://github.com/IsaiahCalvo/Survey/issues/2347#issuecomment-7576832193) [#1013](https://github.com/IsaiahCalvo/Walkthu/issues/1013#issuecomment-7576832144) [#894](https://github.com/IsaiahCalvo/Plot/issues/894#issuecomment-7576832141) [#841](https://github.com/IsaiahCalvo/Walkthu/issues/841#issuecomment-7576832522) [#2460](https://github.com/IsaiahCalvo/Survey/issues/2460#issuecomment-7576832513) [#777](https://github.com/IsaiahCalvo/Plot/issues/777#issuecomment-7576832476) [#786](https://github.com/IsaiahCalvo/Walkthu/issues/786#issuecomment-7576832511).

### W3 05:45 UTC tick — idle

Probes 1–6 already filed. **No new probe.** Stack: Survey Vite `:5199` 200; Expo web `:8099` 200; mock `:54521` 404; Plot Vite `:5173` 200; local stub `:54421` 200 (not Kong). Waiting on the 3h window-end timer.

### W22 heap snapshots + Plot iPad open + phone camera (~06:31 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. **Backend: local stub `:54421` (GET / 200, not Kong; Docker still missing).** Walkthru mock `:54521` 404 on `/`; Expo web `:8099` **refused** this VM. Evidence [`b8400f50`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w22/). Guest / made-up Cedar Studio QA. No password. No product PR. No Nightly sign-in. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthru `d16d60b2`.

| Probe | Timing | Result |
| --- | --- | --- |
| Survey heap 0 / 100 / 300 strokes | open **3447**; 300-stroke loop **104060** | CDP JS heap **29 → 211 → 1489 MB** (~6.4 MB/stroke 100–300, matches W21 ~6.5). Canvas pixels flat after 100. `data:image` **0 MB**. 100-stroke snapshot **8.0 M** nodes vs **0.73 M** at 0: 1.45 M Arrays, 1.61 M numbers, same path `d` kept **200–256 copies**. Undo cap 100 does not explain growth after 100. Cause: full-page `toObject()` clones each stroke. Comment [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453#issuecomment-7577480317). [300 strokes](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w22/heap/survey-300-metrics.png?raw=true) |
| Plot iPad 820×1180 open | phone wall **4805** / Find **3427**; iPad **4616** / **3027** | Warm, not W21’s **27321**. **1802** Vite `/src` modules; HTML ~570 KB; FP **76–100 ms**; DCL ~3 s from the module graph. `/api/plots/open` **42695 B** twice; `/api/vendor-art` **19690029 B** leftover [#798](https://github.com/IsaiahCalvo/Plot/issues/798#issuecomment-7577480318). iPad chrome is desk leftover `#889`. Comment [#777](https://github.com/IsaiahCalvo/Plot/issues/777#issuecomment-7577480328). [iPad](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w22/plot-ipad/ipad-820.png?raw=true) |
| Phone camera / 12 MP / EXIF | Survey flags **3539**; Plot underlay **3510** | Survey guest still no Camera leftover [#2456](https://github.com/IsaiahCalvo/Survey/issues/2456#issuecomment-7577480613). Forced event creates `capture=environment`. Desktop Take photo **does** show denied copy leftover [#2255](https://github.com/IsaiahCalvo/Survey/issues/2255#issuecomment-7577480341). Plot pickers have **no capture** — new [#904](https://github.com/IsaiahCalvo/Plot/issues/904). 4032×3024 EXIF 6 → 3024×4032 in this Chromium. Walkthru Expo down; code still Alert + `manipulateAsync` empty ops leftover [#873](https://github.com/IsaiahCalvo/Walkthu/issues/873#issuecomment-7577480574) [#877](https://github.com/IsaiahCalvo/Walkthu/issues/877#issuecomment-7577480569). [denied](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w22/camera/survey-denied.png?raw=true) [Plot underlay](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w22/camera/plot-12mp-underlay.png?raw=true) |

**New issues:** Plot [#904](https://github.com/IsaiahCalvo/Plot/issues/904) phone picture pickers never open the camera.

Comments: [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453#issuecomment-7577480317) [#777](https://github.com/IsaiahCalvo/Plot/issues/777#issuecomment-7577480328) [#798](https://github.com/IsaiahCalvo/Plot/issues/798#issuecomment-7577480318) [#2255](https://github.com/IsaiahCalvo/Survey/issues/2255#issuecomment-7577480341) [#2456](https://github.com/IsaiahCalvo/Survey/issues/2456#issuecomment-7577480613) [#873](https://github.com/IsaiahCalvo/Walkthu/issues/873#issuecomment-7577480574) [#877](https://github.com/IsaiahCalvo/Walkthu/issues/877#issuecomment-7577480569).

### W23 phone screen reader headings (~06:33 UTC)

Survey Vite `:5199` guest sample. Plot Vite `:5173` guest **Plot Test**. Stub `:54421` 200. Expo web still down. Evidence [`767e22af`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w23/). Guest / made-up Cedar Studio QA. No password. No product PR.

| Probe | Timing | Result |
| --- | --- | --- |
| Survey plan SR names + headings | **3536** | 29 named visible controls, **0 unnamed**. `aria-live` try-out status. H1 “Documents” is **inert** 0×0 (not in the tree). Leftover flyout unnamed `#2464` not open this pass. [plan](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w23/a11y/survey-plan.png?raw=true) |
| Plot job SR headings | **3568** | 13 named dock controls, 0 unnamed. **40 headings** still in the document with **no `aria-hidden` / `inert`**: Pages, Template, Cameras IP58, Unplaced0, Settings, … all 0×0. New [#905](https://github.com/IsaiahCalvo/Plot/issues/905). [job](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w23/a11y/plot-job.png?raw=true) |

**New issues:** Plot [#905](https://github.com/IsaiahCalvo/Plot/issues/905) hidden panel headings in the screen-reader tree.

No comments on leftovers this window (flyout `#2464` not opened).

### W24 Android 360/412 pinch + 4× CPU Fast 3G + push gap (~06:40 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. Stub `:54421` 200. Expo web `:8099` still down; Walkthru is code + leftover only. Evidence [`cb6189d3`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w24/). Guest / made-up Cedar Studio QA. No password. No product PR. No Nightly sign-in. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthru `d16d60b2`. Pixel 7 UA on 360×800 and 412×915 (`hasTouch`, DSF 2.625). Desktop 1280×800 for parity. Fast 3G = 562.5 ms RTT, 1.6 Mbps / 750 kbps + CPU 4× **before** first request.

| Probe | Timing | Result |
| --- | --- | --- |
| Survey 360 / 412 / 1280 Draw+Pen+pinch | open **3527 / 3409 / 3495** | Pen **inks** (paths 75→77 / 75→77 / 88→90). CDP pinch grows the canvas **296→881**, **348→1036**, **1007→2997**. `visualViewport.scale` stays 1 (app zoom, not page zoom). First-pass “12 handles” on desk were chrome buttons, not mark grips. [360](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/android/survey-android-360.png?raw=true) [desk](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/android/survey-desk-1280.png?raw=true) |
| Survey 360 Select after touch stroke | open **3434** | Touch zigzag **inks** a red stroke. Select on; zoom chrome **124%→172%** on pinch. SVG 8–17 px circles are plan art, not fabric grips (those stay on canvas). [select](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/android/survey-360-select.png?raw=true) |
| Plot 360 / 412 / 1280 first pass | open **4058 / 3969 / 27151** | Dock is Find/Pages/Template/Tools/Layers/File. **Pen is not on the dock** (`hasPen` false). First-pass zigzag **0** new paths; pinch did not grow the outer SVG. Desk 1280 **27151** is the Find wait timing out on desk chrome (Issue Revision), not a 27 s parse. Tiny sheet + empty grey leftover `#757`. Viewport banner leftover `#888`. [360](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/android/plot-android-360.png?raw=true) [412](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/android/plot-android-412.png?raw=true) |
| Plot 360 Tools → Pen + pinch | open **3438** | Tools opens; Pen **inks** (623→632). Pinch zooms the **underlay** **185×247 → 551×735**, then after mouse double-click into Viewport mode **551→1641**. Outer SVG size unchanged (two cameras). Viewport HUD: “Zoom and pan set what prints.” Thumb still needs a double-click (`#888`). [Tools/Pen](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/android/plot-360-tools-pen.png?raw=true) |
| 4× CPU + Fast 3G first paint | Survey wall **33595**; Plot **65078** | Survey FP **644** / FCP **660**, then gold logo on `#131315` — **never** Try a sample / canvas in 33 s leftover `#2253`. Plot FP **6508**, FCP **none**, `goto` 35 s timeout, Find **never**, blank white leftover `#891`. Unthrottled same hour: Survey sample **3.4–3.5 s**, Plot Find **3.4–4.1 s** (both over 3 s from Vite modules). [Survey splash](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/slow/survey-360-4x-fast3g.png?raw=true) [Plot blank](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w24/slow/plot-360-4x-fast3g.png?raw=true) |
| Notification / pushManager | runtime + source | `typeof Notification` is `function`, permission **denied** (Playwright). `navigator.serviceWorker` true. **`pushManager` false**. No `Notification.requestPermission`, no `pushManager`, no `serviceWorker.register`, no `expo-notifications` in Survey/Plot/Walkthru app code. Procore iOS Inspections: lock-screen when created/assigned/due/overdue/closed. Bluebeam Studio: Markup Alert + notification preferences. Fieldwire push not confirmed this pass. No new issue — leftover Walkthru [#1022](https://github.com/IsaiahCalvo/Walkthu/issues/1022) (no inbox). |

**New issues:** none. Android pen/pinch work on Survey and on Plot once Pen is taken from Tools. Slow-device and push are leftovers.

Comments: [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253#issuecomment-7577666154) [#891](https://github.com/IsaiahCalvo/Plot/issues/891#issuecomment-7577666174) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7577666182) [#757](https://github.com/IsaiahCalvo/Plot/issues/757#issuecomment-7577666150) [#1022](https://github.com/IsaiahCalvo/Walkthu/issues/1022#issuecomment-7577666452).

### W25 rotate mid-stroke/dialog + notch + 44 px hits (~06:44 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. Stub `:54421` 200. Expo web `:8099` still down. Evidence [`94ecb2ff`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w25/). Guest / made-up Cedar Studio QA. No password. No product PR. Notch = CDP `setSafeAreaInsetsOverride` 47/34 portrait, 47 left landscape. `env(safe-area-inset-*)` stayed **0 px** in this Chromium (same as W21). SHAs Survey `2790cd5` / Plot live `593f749` / Walkthru `d16d60b2`.

| Probe | Timing | Result |
| --- | --- | --- |
| Survey phone 390→844 mid-stroke | open **3487**; wall **6639** | Finger down, rotate, finger up. Paths **75→77**. Red stroke **kept**. Landscape is leftover postage-stamp page + left rail (`#2131`). Header **y=0**, 47 px tall (`#2347`). [mid-stroke](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w25/orient/survey-phone-midstroke.png?raw=true) |
| Survey phone mid-dialog (Pages) | same pass | Pages sheet **stays** after rotate (Add / Paste / Select). Try-out chip sits on it. Not a stuck overlay. [Pages](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w25/orient/survey-phone-middialog.png?raw=true) |
| Plot phone 390→844 mid-stroke | open **3809**; wall **6887** | Paths **627→636**. Ink **kept** (selected polyline). Chrome **jumps to desk** Issue Revision leftover `#889`. Viewport HUD still up. [mid-stroke](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w25/orient/plot-phone-midstroke.png?raw=true) |
| Plot phone mid-dialog (File) | same pass | Portrait File is `.phone-drawer` **390×450**. After rotate the drawer is **gone** (`dialog=[]`); desk File never replaces it. New data on `#889`. |
| Survey iPad 820→1180 | open **3427** | Paths **88→90**. Ink kept. Landscape is **desktop** leftover `#2191`. [iPad](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w25/orient/survey-ipad-midstroke.png?raw=true) |
| Plot iPad 820→1180 | open **3725** | Already desk. Paths **635→635** (no new stroke this rotate; earlier phone pass had already saved ink into Test.plt). `#889`. |
| Survey notch + hits 390 | open **3487** class | Meta **has** `viewport-fit=cover`. `env()` **0**. Header / Back / Export / Jump sit at **y=1** in the 47 px band leftover `#2347`. **14 / 24** visible controls under 44 px: rail **28×28**, dock **30×30**, Sign in **41×19**. Jump to page is now **61×44** (chevron leftover `#2133` may be the inner glyph only). [390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w25/hits/survey-390-hits.png?raw=true) [844](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w25/safe/survey-844-notch.png?raw=true) |
| Plot notch + hits 390 | open **3809** class | Meta **`width=device-width, initial-scale=1`** — no `viewport-fit=cover` leftover `#894`. `env()` **0**. B01 chip **67×44 at y=8** in the 47 px band. Dock Find…File **44×56**. The three sub-44 hits are title-block Keynote textareas **5 px** tall, not chrome. Landscape 844 is desk `#889`. [390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w25/safe/plot-390-notch.png?raw=true) |
| Walkthru | Expo down | `apps/web/index.html` already has `viewport-fit=cover`. No live 390 this window. |

**New issues:** none. Ink was not lost. Toolbar / File-sheet problems are leftovers `#2131` `#889`. Hits leftover `#2168`. Notch leftover `#2347` `#894`.

Comments: [#2131](https://github.com/IsaiahCalvo/Survey/issues/2131#issuecomment-7577748150) [#2168](https://github.com/IsaiahCalvo/Survey/issues/2168#issuecomment-7577748161) [#2133](https://github.com/IsaiahCalvo/Survey/issues/2133#issuecomment-7577748160) [#2347](https://github.com/IsaiahCalvo/Survey/issues/2347#issuecomment-7577748185) [#889](https://github.com/IsaiahCalvo/Plot/issues/889#issuecomment-7577748393) [#894](https://github.com/IsaiahCalvo/Plot/issues/894#issuecomment-7577748402) [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191#issuecomment-7577748397).

### W26 Expo web + share/export + Files picker (~06:51 UTC)

Walkthu `apps/mobile` had **no** `react-native-web` and **no** `web` script. First `npx expo start --web --port 8099` failed in **704 ms** with `CommandError: It looks like you're trying to use web support but don't have the required dependencies installed. Install react-native-web@^0.21.4`. Fresh `npm install` (1289 packages, 28 s) then local `npx expo install react-native-web react-dom` (**not committed**) made Metro serve `http://127.0.0.1:8099` **200**. Mock `:54521` 404. Survey `:5199` / Plot `:5173` 200. No product PR. Package.json restored. No `?auditPlan=1` on this tree, so Walkthru W22–W25 is the **Sign in** screen only. Guest / Plot Test / no password. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthru `d16d60b2`. Evidence [`91ef8594`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w26/).

| Probe | Timing | Result |
| --- | --- | --- |
| Expo web first start | **704 ms** fail | Exact log: [expo-start-web.log](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/expo/expo-start-web.log). New DX issue. |
| Expo web after local rn-web | open **14690 ms** | Sign in: Continue with Google / Microsoft. No Camera, no Pen, no pinch, heap stuck **40.1 MB** (no plan). Landscape 844 keeps Sign in. Notch overlay covers the Walkthrough mark (`paddingTop: insets.top+24`, insets **0**). Leftover `#1013`. [390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/walkthru/open-390.png?raw=true) [notch](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/walkthru/notch.png?raw=true) |
| Survey Export PDF 390 | open **3420**; export wall **10974** | Guest **Export PDF** sheet. Try-out toast **covers Download PDF** (toast y=115, Download PDF y=122). **Export** downloads `Sample floor plan-annotated.pdf` **3150 B** via `<a download>`, not `navigator.share` (`canShare` false in this Chromium). New toast overlay issue. Leftover `#2262` (Share is still export, not a link). [sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/share/survey-390-export.png?raw=true) [downloaded](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/share/survey-390-exported.png?raw=true) |
| Plot File → Export PDF 390 | open **3536**; wall **10559** | File sheet leftover `#754` (last rows under the bar). **Export PDF** downloads `Plot Test.pdf` **142308 B**. Toast “Exported Plot Test.pdf”. Also `<a download>` (`downloadBytes`). [File](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/share/plot-390-file-open.png?raw=true) [exported](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/share/plot-390-exported.png?raw=true) |
| Survey New / Import (guest) | home **1464**; sheet **6597** | Guest home has **+ New / Import**. Sheet: From this device **Choose a file** (PDF, Visio, Excel, `.kvjob`). File chooser **fired** (not multiple). `accept=application/pdf,.pdf,.xlsx,.xlsm,.vsdx,.kvjob`. No iCloud row; iOS Files (which includes iCloud Drive) is the OS picker. Cloud Storage asks to sign in. [home](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/picker/survey-guest-home.png?raw=true) [sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/picker/survey-guest-upload.png?raw=true) |
| Plot File → New / Import | open **3527**; wall **4673** | Same sheet pattern. **Upload Visio, PDF, .kvjob or Excel** fires the file chooser. `accept` includes `.pdf,.heic,.kvjob`. OneDrive / Google need Kal Voe sign-in. [sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w26/picker/plot-new-import.png?raw=true) |

**New issues:** Walkthru [#1030](https://github.com/IsaiahCalvo/Walkthu/issues/1030) Expo web missing `react-native-web`. Survey [#2483](https://github.com/IsaiahCalvo/Survey/issues/2483) try-out toast covers Download PDF. File picker from this device works on both phones (OS Files / iCloud Drive). Pen/pins/heap 300 on Walkthru still need a session stub — not added, not committed.

Comments: [#2262](https://github.com/IsaiahCalvo/Survey/issues/2262) [#754](https://github.com/IsaiahCalvo/Plot/issues/754) [#1013](https://github.com/IsaiahCalvo/Walkthu/issues/1013).

### W27 keyboard + long-press + Expo boot waterfall (~06:58 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. Expo web `:8099` (local-only `react-native-web`, not committed). Stub `:54421` 200. Mock `:54521` 404. Fake iPhone 14 keyboard **336 px** (kbTop **508** on 844), plus viewport shrink to **508**. Long-press = CDP `touchStart` 450–800 ms then `contextmenu`. Guest / Plot Test / no password. No product PR. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthru `d16d60b2`. Evidence [`501fc786`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w27/).

| Probe | Timing | Result |
| --- | --- | --- |
| Survey Search / Sign in / jump / Text | keyboard wall **4084**; follow **~36 s** | Hub **Search** bottom **79**, **not** covered leftover [#2465](https://github.com/IsaiahCalvo/Survey/issues/2465). Dock tabs still in the keyboard band. Sign in email `inputMode=email` `autocapitalize=none` `autocorrect=off`, top **104**, not covered. Jump-to-page `inputMode=numeric`, top **13**, not covered. Text caret bottom **440** (tick/cross on the keyboard line). Hub Search has **no** autocapitalize/autocorrect. [search](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/kb/survey-search-osk.png?raw=true) [email](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/kb/survey-signin-email-osk.png?raw=true) [jump](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/kb/survey-jump-osk.png?raw=true) |
| Plot Find / File Rename | follow | Find popover at the **top** (input bottom **42**), not covered. `type=search` `spellcheck=false`. File **Rename** field bottom **476**; **Rename** submit sits in the keyboard band. Shrink to 508 + `scrollIntoView` clears it (bottom **371**). New [#907](https://github.com/IsaiahCalvo/Plot/issues/907). Dock-under-keys leftover [#902](https://github.com/IsaiahCalvo/Plot/issues/902). [find](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/kb/plot-find-input-osk.png?raw=true) [rename](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/kb/plot-rename-input-osk.png?raw=true) |
| Walkthru tester email / password | Expo open **1852** | Email `inputMode=email` `autocapitalize=none` `autocorrect=off`, bottom **472**, just above the keyboard. Password bottom **528**, overlap **20 px**; **Sign in as a tester** covered. `KeyboardAvoidingView` still iOS-only leftover [#871](https://github.com/IsaiahCalvo/Walkthu/issues/871). Web password still `autocapitalize=sentences` `autocorrect=on`. Shrink clears it. [password](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/kb/walkthru-tester-password-osk.png?raw=true) |
| Long-press sheet / pages / rows | Survey open **4223**; Plot **5055**; Walkthru **849** | Survey sheet: app **Page 1** menu leftover [#2460](https://github.com/IsaiahCalvo/Survey/issues/2460). Page thumb: **nothing** (`…` is the menu). Guest hub: **0** rows. Plot sheet: app **Paste / Select all** **220×278**. Pages **B01** row: drawer **closes**, same Paste menu — new [#906](https://github.com/IsaiahCalvo/Plot/issues/906). File row: **nothing**. Walkthru Sign in body: **nothing**, no selection. [Survey sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/longpress/survey-sheet.png?raw=true) [Plot sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/longpress/plot-sheet.png?raw=true) [Plot row](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/longpress/plot-page-row.png?raw=true) |
| Expo Sign in bundle / Fast 3G | warm **1231**; Fast 3G **15989**; gzip curl **212** | 8 requests, **12.86 MB**. `index.bundle` **12,915,361 B** (gzip **1.79 MB**), served uncompressed. Fast 3G script `responseEnd` **8993 ms**. Six Geist TTF **566 KB** gate paint via `useFonts`. Explains W26 **14690 ms**. New [#1032](https://github.com/IsaiahCalvo/Walkthu/issues/1032). Native 5.7 MiB leftover [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804). Expo web still undeclared leftover [#1030](https://github.com/IsaiahCalvo/Walkthu/issues/1030). [boot json](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/expo/w27-expo-boot.json) [slow json](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w27/expo/w27-expo-slow.json) |

**New issues:** Walkthru [#1032](https://github.com/IsaiahCalvo/Walkthu/issues/1032) Expo web 12.3 MB JS / 16 s Fast 3G. Plot [#907](https://github.com/IsaiahCalvo/Plot/issues/907) File Rename submit under the keyboard. Plot [#906](https://github.com/IsaiahCalvo/Plot/issues/906) Pages-row long-press opens the sheet Paste menu.

Comments: [#871](https://github.com/IsaiahCalvo/Walkthu/issues/871#issuecomment-7578032571) [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804#issuecomment-7578032579) [#1030](https://github.com/IsaiahCalvo/Walkthu/issues/1030#issuecomment-7578032563) [#2460](https://github.com/IsaiahCalvo/Survey/issues/2460#issuecomment-7578032568) [#2465](https://github.com/IsaiahCalvo/Survey/issues/2465#issuecomment-7578032834) [#902](https://github.com/IsaiahCalvo/Plot/issues/902#issuecomment-7578032830).

### W28 dark/200% + 280/320 split + 30 s idle CPU (~07:07 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. Expo web `:8099` (local-only `react-native-web`, not committed). Stub `:54421` 200. Theme: `prefers-color-scheme: dark` + `Emulation.setEmulatedOSTextScale` **2.0**, then `html { font-size: 32px }`. Narrow: 280×653 / 320×568 portrait and 653×280 / 568×320 landscape. Idle: 360×800, CPU **4×**, **30 s** after ready. Guest / Plot Test / no password. No product PR. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthru `d16d60b2`. Evidence [`bf3b696e`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w28/).

| Probe | Timing | Result |
| --- | --- | --- |
| Dark + OS 200% + root 32 px | theme wall **~13 s** (Survey **4082** / Plot **7630** / Walkthru **1205**) | Survey already dark `rgb(19,19,21)`. OS 200% leaves `html` **16 px**; chrome **11–22 px**. Root 32 px does not grow px labels. Contrast OK. Leftover [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251). Plot default **light** on OS dark (`htmlTheme=light`, body `rgb(244,244,246)`) leftover [#814](https://github.com/IsaiahCalvo/Plot/issues/814); `plot.appearance=dark` works. Dock stays **12 px** leftover [#903](https://github.com/IsaiahCalvo/Plot/issues/903). Walkthru dark-only; Google/Microsoft **13.3 px** leftover [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870). Computed black is RN-web lie (shot is white). [Survey OS](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w28/theme/survey-dark-os200.png?raw=true) [Plot default](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w28/theme/plot-osdark-default.png?raw=true) [Walkthru OS](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w28/theme/walkthru-dark-os200.png?raw=true) |
| 280 / 320 split | Survey 280p hub **3598**; Plot 280p **3389**; Walkthru 280l **889** | Survey 280: **Docu…**, Search empty square, Last edited vs New — new [#2489](https://github.com/IsaiahCalvo/Survey/issues/2489). 320 still **Documen…** / **Se…**. Survey 320l leftover [#2131](https://github.com/IsaiahCalvo/Survey/issues/2131). Plot 280 dock **PagesTemplate** — new [#908](https://github.com/IsaiahCalvo/Plot/issues/908). 320 dock readable. Tiny sheet leftover [#757](https://github.com/IsaiahCalvo/Plot/issues/757). 653-wide landscape still phone chrome. Walkthru 280l Microsoft clipped (y=266, vh 280) — new [#1033](https://github.com/IsaiahCalvo/Walkthu/issues/1033). 320l fits. [Survey 280](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w28/narrow/survey-280p-hub.png?raw=true) [Plot 280](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w28/narrow/plot-280p.png?raw=true) [Walkthru 280l](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w28/narrow/walkthru-280l.png?raw=true) |
| 30 s idle @ 360 4× | Survey ready **6319**; Plot **5441**; Walkthru **2457**; idle wall **~90 s** | Survey: 16 long **2927 ms** (all during boot; none after ready), 5 intervals (Vite 30 s, visibility 1 s, supabase 30 s, **two** PDFViewer 1 s watchdogs), rAF 140→651. Plot: 10 long **3480 ms** max **1167**, ThreadTime **27.88 s**, heap **108 MB**, **22×** `GET /api/agent/revision` (`followOutsideEdits` 1 s) leftover [#899](https://github.com/IsaiahCalvo/Plot/issues/899). Walkthru: 3 long **1940 ms** (boot max 1829), idleNet **0**, supabase 30 s + Expo ws 20 s. [idle json](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w28/idle/w28-idle.json) |

**New issues:** Survey [#2489](https://github.com/IsaiahCalvo/Survey/issues/2489) 280 hub Search empty / Documents clip. Plot [#908](https://github.com/IsaiahCalvo/Plot/issues/908) 280 dock PagesTemplate. Walkthru [#1033](https://github.com/IsaiahCalvo/Walkthu/issues/1033) 280-tall landscape clips Microsoft.

Comments: [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251#issuecomment-7578213925) [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870#issuecomment-7578213922) [#903](https://github.com/IsaiahCalvo/Plot/issues/903#issuecomment-7578213915) [#814](https://github.com/IsaiahCalvo/Plot/issues/814#issuecomment-7578213902) [#1008](https://github.com/IsaiahCalvo/Walkthu/issues/1008#issuecomment-7578214343) [#2131](https://github.com/IsaiahCalvo/Survey/issues/2131#issuecomment-7578214331) [#757](https://github.com/IsaiahCalvo/Plot/issues/757#issuecomment-7578214401) [#899](https://github.com/IsaiahCalvo/Plot/issues/899#issuecomment-7578214363).

### W29 PWA + 60 s resume + phone Back (~07:15 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. Expo web `:8099` (local-only `react-native-web`, not committed). Stub `:54421` 200. 390×844 `hasTouch`. Freeze = CDP `Page.setWebLifecycleState` frozen **60 s** then active. Back = `history.back()`. Guest / Plot Test / no password. No product PR. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthu `d16d60b2`. Evidence [`87537af0`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w29/).

| Probe | Timing | Result |
| --- | --- | --- |
| PWA head + offline | Survey open **3553**; Plot **3492**; Walkthru **875** | All three: SW regs **0**, `controller` false, `displayMode` `browser`. Offline reload `net::ERR_INTERNET_DISCONNECTED` (Survey **60 ms** / Plot **35** / Walkthru **28**), blank. Survey: no `rel=manifest`; `theme-color` `#131315`; `apple-touch-icon.png` **3160 B**; `/manifest.json` **200** JSON (`standalone`, `start_url: "."`); `/sw.js` HTML leftover [#2192](https://github.com/IsaiahCalvo/Survey/issues/2192). Plot: no manifest, no `theme-color`; apple-touch **2076 B**; all `/manifest.json` `/sw.js` HTML leftover [#895](https://github.com/IsaiahCalvo/Plot/issues/895). Walkthru Expo: **no** links at all; `/apple-touch-icon.png` HTML **1261 B**; native splash is `app.json`; Next leftover [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759); comment on [#1030](https://github.com/IsaiahCalvo/Walkthu/issues/1030). [Survey online](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/pwa/survey-online.png?raw=true) [Plot online](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/pwa/plot-online.png?raw=true) [Walkthru online](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/pwa/walkthru-online.png?raw=true) |
| Hide 60 s then resume | Survey hidden **60002**; Plot **60005**; Walkthru **60044** | Survey ink **75→77** kept; resume net 2 Vite HMR only. Plot ink **631→640** kept; resume **2×** `GET /api/agent/revision` leftover [#899](https://github.com/IsaiahCalvo/Plot/issues/899). Walkthru Sign in resume net **0**. No lost ink. No heavy refetch. [Survey after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/resume/survey-after.png?raw=true) [Plot after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/resume/plot-after.png?raw=true) |
| Phone Back | Survey hub **436**; Export **435**; flag Export **404** then leave **405**; Plot File **419**; Pages **420**; Walkthru Sign in **407** | Shipping Survey New/Import and Export Back → `about:blank` leftover [#2261](https://github.com/IsaiahCalvo/Survey/issues/2261). Flag on: Export Back closes sheet, drawing stays; second Back → Documents (guest try-out). Plot File / Pages Back → `about:blank` — new [#909](https://github.com/IsaiahCalvo/Plot/issues/909). Walkthru Sign in Back → `about:blank` leftover [#882](https://github.com/IsaiahCalvo/Walkthu/issues/882) (Notes still untested). [Plot File](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/back/plot-file.png?raw=true) [Flag Export after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/back/survey-flag-export-after.png?raw=true) [Walkthru Sign in](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w29/back/walkthru-signin.png?raw=true) |

**New issues:** Plot [#909](https://github.com/IsaiahCalvo/Plot/issues/909) Android Back from File or Pages leaves the job.

Comments: [#2192](https://github.com/IsaiahCalvo/Survey/issues/2192#issuecomment-7578379741) [#895](https://github.com/IsaiahCalvo/Plot/issues/895#issuecomment-7578379714) [#2261](https://github.com/IsaiahCalvo/Survey/issues/2261#issuecomment-7578379727) [#899](https://github.com/IsaiahCalvo/Plot/issues/899#issuecomment-7578380121) [#882](https://github.com/IsaiahCalvo/Walkthu/issues/882#issuecomment-7578380105) [#1030](https://github.com/IsaiahCalvo/Walkthu/issues/1030#issuecomment-7578380109).

### W30 stylus/palm + 12 MP/HEIC photo (~07:26 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. Stub `:54421` 200. iPad 820×1180 (`hasTouch`, `isMobile` false) for stylus; phone 390×844 for photo. CDP `Input.dispatchMouseEvent` `pointerType` pen with pressure/tilt; palm = touch while pen down; two-finger tap = two touch points down+up. Guest / Plot Test / no password. No product PR. Harness stayed in `/tmp/audit-mobile`. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthu `d16d60b2` — same as W25, so **skip** [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453) heap retest and Plot [#904](https://github.com/IsaiahCalvo/Plot/issues/904) camera retest. Evidence [`d6ba60af`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w30/).

| Probe | Timing | Result |
| --- | --- | --- |
| Survey iPad pen | open **3599** | Desktop chrome leftover [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191). First pen sets Pencil-only. Pro 3 pt. CDP pressure 0.12 / 0.88 reached `pointerdown`. Two red strokes look the **same width** (notes only; CDP mouse+pen may skip `penSampleFields`). Palm during pen: +2 paths is the pen stroke, zoom **56%**, no extra scribble, no pan. Two-finger tap: **96→96**, no undo — new [#2495](https://github.com/IsaiahCalvo/Survey/issues/2495). [Pressure](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/stylus/survey-pressure.png?raw=true) [Palm](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/stylus/survey-palm.png?raw=true) [Two-finger](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/stylus/survey-twofinger.png?raw=true) |
| Plot iPad pen | open **27171** then follow **4711** | Desk leftover [#889](https://github.com/IsaiahCalvo/Plot/issues/889). Viewport HUD leftover [#888](https://github.com/IsaiahCalvo/Plot/issues/888). `data-desk-tool=pen` in DOM; click left Select armed; paths **639** unchanged. Palm / two-finger / pressure **not scored**. [Armed](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/stylus/plot-pen-armed.png?raw=true) |
| Survey 12 MP JPEG | no flag: toast PDF-only; flag+device-files **2621** | Vite DEV ignores `photo-upload` `defaultOn`. With both flags: portrait PDF, bitmap **3024×4032** `from-image` (EXIF 6 honored). Long side 4032 vs 4000 cap (~0.8% shrink). File 72 KB solid. Heap **40.1→40.1**. Without `device-files`, convert then sign-in card. Guest sample still no Camera leftover [#2456](https://github.com/IsaiahCalvo/Survey/issues/2456). [Done](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/photo/survey-device-12mp.png?raw=true) |
| Survey HEIC | **39 ms** refuse | **Survey can't read “sample.heic”. Try a JPG or PNG.** `createImageBitmap` `InvalidStateError`. New [#2496](https://github.com/IsaiahCalvo/Survey/issues/2496). [Refuse](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/photo/survey-flag-heic.png?raw=true) |
| Plot 12 MP JPEG | **~3516** | Underlay imgs **3024×4032** (EXIF 6 honored). Not downscaled. `capture` still null leftover [#904](https://github.com/IsaiahCalvo/Plot/issues/904). Heap **272.8** flat. [JPEG](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/photo/plot-12mp.png?raw=true) |
| Plot HEIC | **~4009** | Underlay **1280×854** town photo (`heic-decode`). [HEIC](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w30/photo/plot-heic.png?raw=true) |

**New issues:** Survey [#2495](https://github.com/IsaiahCalvo/Survey/issues/2495) two-finger tap does not undo. Survey [#2496](https://github.com/IsaiahCalvo/Survey/issues/2496) HEIC photo import.

Comments: [#2456](https://github.com/IsaiahCalvo/Survey/issues/2456#issuecomment-7578597999) [#904](https://github.com/IsaiahCalvo/Plot/issues/904#issuecomment-7578597992) [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191#issuecomment-7578598020) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7578597993) [#889](https://github.com/IsaiahCalvo/Plot/issues/889#issuecomment-7578598304) [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453#issuecomment-7578598298).

### W31 a11y phone/iPad + 200% + reduced-motion + 60 s mid-edit resume (~07:33 UTC)

Survey Vite `:5199` guest `/mobile`. Plot Vite `:5173` guest **Plot Test**. Expo web `:8099` (local-only `react-native-web`, not committed). Stub `:54421` 200. Phone 390×844 `isMobile`; iPad 820×1180 `isMobile` false. Freeze = CDP `Page.setWebLifecycleState` frozen **60 s** with pointer down, then active. OS text = `Emulation.setEmulatedOSTextScale` **2.0**. Reduced-motion = Playwright `reducedMotion: reduce`. Guest / Plot Test / no password. No product PR. Harness stayed in `/tmp/audit-mobile`. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthu `d16d60b2` — same as W25, so **skip** [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453) and Plot [#904](https://github.com/IsaiahCalvo/Plot/issues/904). Evidence [`57fc5506`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w31/).

| Probe | Timing | Result |
| --- | --- | --- |
| Survey phone a11y | open **3494** | Named rail (Back, Export, Undo, Redo, Pan, Rectangle Select, Draw, Shapes, Text). **5 unnamed** 104×44 flyout leftover [#2464](https://github.com/IsaiahCalvo/Survey/issues/2464). **15** under 44, left rail **28×28** leftover [#2168](https://github.com/IsaiahCalvo/Survey/issues/2168). Jump to page now **61×44** named leftover [#2133](https://github.com/IsaiahCalvo/Survey/issues/2133). [390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/a11y/survey-390.png?raw=true) |
| Survey iPad a11y | open **3336** | Desktop chrome leftover [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191). **0 unnamed**. **40** under 44 (tools **28×28**, close **17×17**). [820](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/a11y/survey-820.png?raw=true) |
| Plot phone a11y | open **3624** | **0 unnamed**, **0** under 44. Dock Find/Pages/Template/Tools/Layers/File **65×56**. [390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/a11y/plot-390.png?raw=true) |
| Plot iPad a11y | open **26922** | Desktop desk leftover [#889](https://github.com/IsaiahCalvo/Plot/issues/889). **0 unnamed**. **58** under 44 (sidebar **43×34**, Pan **28×28**). [820](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/a11y/plot-820.png?raw=true) |
| Walkthru Sign in | phone **885**; iPad **852** | Google / Microsoft **342×50** named. No editor (no auth). [390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/a11y/walkthru-390.png?raw=true) |
| OS 200% text | Survey / Plot / Walkthru `html` **16 px** | Nothing grew. Leftover [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251) [#903](https://github.com/IsaiahCalvo/Plot/issues/903) [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870). [Survey](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/zoom/survey-390.png?raw=true) |
| Reduced-motion | `matchMedia` true; **0** running CSS anims | No new ticket. [Survey](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/motion/survey-390.png?raw=true) |
| Survey mid-edit freeze 60 s | frozen **60003** | Pen down, freeze, unfreeze, mouseup. Paths **75 → 75 → 77**. Red stroke kept. URL still `/mobile`. [after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/resume/survey-after.png?raw=true) |
| Plot mid-edit freeze 60 s | frozen **60002** | Down on sheet selected Viewport leftover [#888](https://github.com/IsaiahCalvo/Plot/issues/888). Paths **639** unchanged. Session stayed local. [after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w31/resume/plot-after.png?raw=true) |
| Walkthru Sign in freeze 60 s | frozen **60001** | Still Sign in on `127.0.0.1:8099`. Path count 5→4 is chrome SVG, not ink. |

**New issues:** none. Reduced-motion idle is clean. Survey mid-stroke survived 60 s. Plot phone dock hits now meet 44 px (text scale still #903).

Comments: [#2168](https://github.com/IsaiahCalvo/Survey/issues/2168#issuecomment-7578792452) [#2464](https://github.com/IsaiahCalvo/Survey/issues/2464#issuecomment-7578792493) [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251#issuecomment-7578792415) [#2191](https://github.com/IsaiahCalvo/Survey/issues/2191#issuecomment-7578792401) [#2133](https://github.com/IsaiahCalvo/Survey/issues/2133#issuecomment-7578792973) [#903](https://github.com/IsaiahCalvo/Plot/issues/903#issuecomment-7578793064) [#889](https://github.com/IsaiahCalvo/Plot/issues/889#issuecomment-7578792949) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7578792886) [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870#issuecomment-7578793708).

### W32 big files @ 4× CPU + rotate round-trip + phone export (~07:38 UTC)

Survey Vite `:5199` guest `/mobile` `device-files=1`. Plot Vite `:5173` guest **Plot Test**. Expo web `:8099` Sign in only. Stub `:54421` 200. Phone 390×844 `hasTouch`. CPU **4×** on big-file opens. Rotate = `setViewportSize` 390×844 → 844×390 → 390×844 mid-edit. Guest / Plot Test / no password. No product PR. Harness stayed in `/tmp/audit-mobile`. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthu `d16d60b2` — same as W25, so **skip** [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453) and Plot [#904](https://github.com/IsaiahCalvo/Plot/issues/904). Evidence [`9a006e60`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w32/).

| Probe | Timing | Result |
| --- | --- | --- |
| Survey 120-page PDF | first **4431**; wall **12629** | Pill **1 / 120**. **120** page divs, **8** canvases. 2 s fling → **4 / 120**. **6** long tasks, max **535 ms**. Leftover [#2463](https://github.com/IsaiahCalvo/Survey/issues/2463). `performance.memory` stuck **40.1 MB**. [p1](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/big/survey-120-p1.png?raw=true) [scrolled](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/big/survey-120-scrolled.png?raw=true) |
| Survey large sheet | first **4250**; wall **10103** | **1 / 1**, canvas **652×843**. **0** long tasks. [sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/big/survey-large-p1.png?raw=true) |
| Survey package2 6.1 MB | first **4974**; wall **15398** | Pill **1 / 36**. **12** canvases. **6** long tasks, max **662 ms**. [#2463](https://github.com/IsaiahCalvo/Survey/issues/2463). [p1](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/big/survey-pkg2-p1.png?raw=true) |
| Plot Test 2.4 MB | first **5730**; wall **17912** | Heap **272.8 MB**. **0** long tasks. File + 120-page PDF now **Place which page?** (120 thumbs), not DXF — leftover [#898](https://github.com/IsaiahCalvo/Plot/issues/898) still one page in set. [import](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/big/plot-import.png?raw=true) |
| Survey 390→844→390 | paths **77** kept | Landscape postage-stamp leftover [#2131](https://github.com/IsaiahCalvo/Survey/issues/2131). Back restores phone chrome. [land](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/orient/survey-land.png?raw=true) [back](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/orient/survey-back.png?raw=true) |
| Plot 390→844→390 | paths **639** kept | Landscape desk leftover [#889](https://github.com/IsaiahCalvo/Plot/issues/889). Viewport HUD leftover [#888](https://github.com/IsaiahCalvo/Plot/issues/888). Dock returns on portrait. [land](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/orient/plot-land.png?raw=true) [back](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/orient/plot-back.png?raw=true) |
| Walkthru Sign in rotate | open ~1 s | Google / Microsoft stay. No editor. |
| Survey Export PDF | open **3464**; wall **3959** | `Sample floor plan-annotated.pdf` **3149 B**. Toast covers Download PDF leftover [#2483](https://github.com/IsaiahCalvo/Survey/issues/2483). No PNG. No `navigator.share` leftover [#2262](https://github.com/IsaiahCalvo/Survey/issues/2262). [sheet](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/export/survey-sheet.png?raw=true) |
| Plot Export PDF | open **3416**; wall **4572** | `Plot Test.pdf` **2,307,519 B**. Toast **Exported Plot Test.pdf**. Download, not share. [after](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w32/export/plot-after.png?raw=true) |

**New issues:** none. 120-page hitch is leftover #2463. Plot PDF import now places one page. Rotate kept ink. Export downloads work.

Comments: [#2463](https://github.com/IsaiahCalvo/Survey/issues/2463#issuecomment-7578922624) [#898](https://github.com/IsaiahCalvo/Plot/issues/898#issuecomment-7578922655) [#2483](https://github.com/IsaiahCalvo/Survey/issues/2483#issuecomment-7578922629) [#2131](https://github.com/IsaiahCalvo/Survey/issues/2131#issuecomment-7578922634) [#889](https://github.com/IsaiahCalvo/Plot/issues/889#issuecomment-7578922971) [#888](https://github.com/IsaiahCalvo/Plot/issues/888#issuecomment-7578923029) [#2262](https://github.com/IsaiahCalvo/Survey/issues/2262#issuecomment-7578922972).

### W33 Walkthru public surfaces + cold Fast 3G bytes + offline (~07:50 UTC)

Walkthru **web** Vite `:3000` (local `npx vite`, not committed). Expo `:8099` Sign in only. Survey `:5199` guest `/mobile`. Plot `:5173` guest **Plot Test**. Stub `:54421` 200. Phone 390×844 `isMobile`; iPad 820×1180 `isMobile` false. Fast 3G = 562.5 ms RTT, 1.6 Mbps / 750 kbps + CPU **4×**, empty cache. Guest / Plot Test / no password. No product PR. Harness stayed in `/tmp/audit-mobile`. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthu `d16d60b2` — same as W25, so **skip** [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453) and Plot [#904](https://github.com/IsaiahCalvo/Plot/issues/904). Evidence [`7fd92a71`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w33/). W25 had **no** Fast 3G numbers; compare W24 / unthrottled W25.

No in-app `/pricing` or `/help` (404 “This page isn't here”). Footer Pricing / Docs / Privacy / Terms go to `kalvoe.com`. In-app `/privacy` and `/terms` work when opened directly.

| Probe | Timing | Result |
| --- | --- | --- |
| Walkthru web `/` 390 / 820 | **2106** / **863** | Sign in, Create account, Try it. Footer 19 px leftover height. [390](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/home-390.png?raw=true) [820](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/home-820.png?raw=true) |
| Walkthru `/try` 390 | **468** | Mark up a PDF / Open a PDF. Logo **99×21**, Create one **65×17**. [try](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/try-390.png?raw=true) |
| `/try` + sample PDF | wall **8584** after wait | Viewer **1 / 1 sample-floor-plan**, canvases 1688×1093 and 3517×2276. [plan](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/try-pdf-390-wait8.png?raw=true) |
| `/privacy` `/terms` | **~400–600** | Full policy. [privacy](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/privacy-390.png?raw=true) |
| `/guest` no hash | **8456** | Blank spinner. New [#1036](https://github.com/IsaiahCalvo/Walkthu/issues/1036). [guest](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/guest-390.png?raw=true) |
| `/shared/not-a-token` | **8511** | “This page isn't here”. Expo leftover [#883](https://github.com/IsaiahCalvo/Walkthu/issues/883). [shared](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/shared-390.png?raw=true) |
| Landscape 844×390 home | **834** | Try it **on screen**; footer still clipped leftover [#735](https://github.com/IsaiahCalvo/Walkthu/issues/735). [ls](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/home-844ls.png?raw=true) |
| Web `/` Fast 3G 4× | **50964**; 10.0 MB; **248** reqs | FP **50080**. New [#1035](https://github.com/IsaiahCalvo/Walkthu/issues/1035). [slow](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/walk/home-390-fast3g.png?raw=true) |
| Survey cold Fast 3G | TTI **never**; **4.75 MB**; **294** reqs | FP **644**. W25 unthrottled **3487**. Leftover [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253). [splash](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/cold/survey-fast3g.png?raw=true) |
| Plot cold Fast 3G | TTI **never**; **7.08 MB**; **644** reqs | FP **6492**. W25 unthrottled **3809**. Leftover [#891](https://github.com/IsaiahCalvo/Plot/issues/891). [blank](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/cold/plot-fast3g.png?raw=true) |
| Offline reload all four | SW regs **0** | `ERR_INTERNET_DISCONNECTED`. Leftover [#2192](https://github.com/IsaiahCalvo/Survey/issues/2192) [#895](https://github.com/IsaiahCalvo/Plot/issues/895) [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759). Walkthru web **does** serve JSON `/manifest.webmanifest` (473 B). [Survey](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w33/offline/survey-offline.png?raw=true) |

**New issues:** Walkthu [#1035](https://github.com/IsaiahCalvo/Walkthu/issues/1035) (web Fast 3G 10 MB / 248 reqs / ~50 s), [#1036](https://github.com/IsaiahCalvo/Walkthu/issues/1036) (`/guest` spinner until `getSession`).

Comments: [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253#issuecomment-7579159755) [#891](https://github.com/IsaiahCalvo/Plot/issues/891#issuecomment-7579159813) [#2192](https://github.com/IsaiahCalvo/Survey/issues/2192#issuecomment-7579159724) [#895](https://github.com/IsaiahCalvo/Plot/issues/895#issuecomment-7579159737) [#759](https://github.com/IsaiahCalvo/Walkthu/issues/759#issuecomment-7579160147) [#735](https://github.com/IsaiahCalvo/Walkthu/issues/735#issuecomment-7579160165) [#883](https://github.com/IsaiahCalvo/Walkthu/issues/883#issuecomment-7579160181) [#831](https://github.com/IsaiahCalvo/Walkthu/issues/831#issuecomment-7579160174).

### W34 Walkthru `/try` depth + phone JS chunks (~07:56 UTC)

Walkthru **web** Vite `:3000` `/try` (DeviceTry, no account). Expo `:8099` Sign in only. Survey `:5199` guest `/mobile`. Plot `:5173` guest **Plot Test**. Stub `:54421` 200. Phone 390×844 `isMobile`; iPad 820×1180 `isMobile` false. CPU **4×** on try/parity steps (no Fast 3G this window). Guest / Plot Test / no password. No product PR. Harness `/tmp/audit-mobile`. SHAs Survey `2790cd5` / Plot live `593f749` / Walkthu `d16d60b2` — same as W25, so **skip** [#2453](https://github.com/IsaiahCalvo/Survey/issues/2453) and Plot [#904](https://github.com/IsaiahCalvo/Plot/issues/904). Evidence [`qa-evidence/w34`](https://github.com/IsaiahCalvo/Walkthu/tree/qa-evidence/evidence/audit-mobile/w34/). W33 leftover: [#1035](https://github.com/IsaiahCalvo/Walkthu/issues/1035) overlaps Expo [#1032](https://github.com/IsaiahCalvo/Walkthu/issues/1032) (12.3 MB bundle) — cross-linked.

#### `/try` at 4× CPU

| Step | 390 ms | 820 ms | Result |
| --- | ---: | ---: | --- |
| Open PDF | **8041** | **8003** | Viewer 1/1 sample-floor-plan. Tools all **44×44** including **Pan tool**. Zoom string `100%75%50%25%Off`. iPad also **Zoom in / Zoom out** 44×44 and live **42% → 121%**. |
| Node tool | 801 | 913 | Toast **“Nodes need an account. Sign in to use them.”** 0 nodes. Leftover [#755](https://github.com/IsaiahCalvo/Walkthu/issues/755). [toast](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w34/try/390-node.png?raw=true) |
| Photo | 635 | 627 | 0 file inputs (photos live on node popups, blocked by #755). |
| Pinch | 769 | 784 | Phone sheet **358×232 → 1021×661**. iPad **691×447 → 1972×1276**. Same idea as Survey **326×211 → 930×602** (176%). [pinch](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w34/try/390-pinch.png?raw=true) |
| Two-finger pan | 811 | 969 | Size unchanged (pan, not zoom). Plot canvases empty (SVG sheet); Viewport HUD leftover [#888](https://github.com/IsaiahCalvo/Plot/issues/888). |
| Pen (first pass) | 1011 | 1434 | Tapping “Pen tool” missed — chrome groups it under **Draw tools**. |
| Draw → Pen follow-up | ~11 s wall | — | After Draw tools, Pen **inks** (paths 51→52). [ink](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w34/try/390-draw-pen.png?raw=true) |
| Handles | 696 | 862 | 11 / 14 small circles (plan art + 4–5 px after select). Leftover [#684](https://github.com/IsaiahCalvo/Walkthu/issues/684). |
| Long-press | 1121 | 1151 | Page menu Paste / Insert / Duplicate / Rotate / Delete. Survey same idea (Paste in place / Insert). [menu](https://github.com/IsaiahCalvo/Walkthu/blob/qa-evidence/evidence/audit-mobile/w34/try/390-longpress.png?raw=true) |

Survey open **5926**. Plot open **6202**. Web `/try` has Pan + zoom percents; Expo still does not ([#1014](https://github.com/IsaiahCalvo/Walkthu/issues/1014) [#802](https://github.com/IsaiahCalvo/Walkthu/issues/802)).

#### Five biggest JS chunks (phone cold, empty cache, unthrottled)

Dev Vite / Metro, not production gzip. Architecture targets:

**Survey `/mobile` — 1331 files, 70.2 MB encoded**

1. `src/PDFViewer.jsx` **6.27 MB** (disk 2.25 MB; leftover [#2119](https://github.com/IsaiahCalvo/Survey/issues/2119))
2. `pdfjs-dist` legacy **3.22 MB**
3. `react-dom_client` **3.13 MB**
4. `pdf-lib` **2.44 MB**
5. `src/components/SVGAnnotationLayer.jsx` **1.57 MB**

Then supabase-js 1.27, fabric 1.21 ([#2120](https://github.com/IsaiahCalvo/Survey/issues/2120)), PageAnnotationLayer 1.14, hashed `module-7cP4kCzS` = **@supabase/auth-js 2.118** 1.08, yjs 1.01. App-source group **50.9 MB**.

**Plot Plot Test — 1848 files, 119.5 MB encoded**

1. `GET /api/vendor-art` **19.7 MB** JSON, not JS. Leftover [#798](https://github.com/IsaiahCalvo/Plot/issues/798)
2. `camera-art.ts` **9.81 MB** (disk 1.62 MB inline SVG/art)
3. `verkada-board-art.ts` **3.95 MB**
4. `GET /api/plots/open` **2.46 MB × 2**
5. `pdf-lib` **2.44 MB** (then supabase-js 2.42, pdfjs 2.42)

jspreadsheet-ce 1.39 + jsuites 1.33 leftover [#775](https://github.com/IsaiahCalvo/Plot/issues/775). App-source group **83.0 MB**.

**Walkthru web `/try` — 246 files, 10.0 MB encoded** (same 10 MB as [#1035](https://github.com/IsaiahCalvo/Walkthu/issues/1035))

1. `react-dom_client` **2.82 MB**
2. hashed `dist-DtmjAeDO.js` **2.24 MB** — **@supabase/functions-js + supabase-js** (tslib inject at head)
3. `martinez-polygon-clipping` **211 KB**
4. `/@vite/client` **210 KB** (dev)
5. `globals.css` **190 KB** (not JS); next JS is `react` 130 KB, `crosscheck.ts` 128 KB, `@supabase/ssr` 128 KB

Leftover [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761) (PDF engine / notes on Home in prod). Dev `/try` is dominated by unminified React + the whole supabase client.

**Walkthru Expo web Sign in — 1 file**

- `index.bundle` Content-Length **12,914,916 B** (12.3 MB). CDP encoded **1.77 MB**. Same leftover [#1032](https://github.com/IsaiahCalvo/Walkthu/issues/1032) / native [#804](https://github.com/IsaiahCalvo/Walkthu/issues/804).

**New issues:** none.

Comments: [#755](https://github.com/IsaiahCalvo/Walkthu/issues/755#issuecomment-7579300106) [#802](https://github.com/IsaiahCalvo/Walkthu/issues/802#issuecomment-7579300073) [#1014](https://github.com/IsaiahCalvo/Walkthu/issues/1014#issuecomment-7579300071) [#786](https://github.com/IsaiahCalvo/Walkthu/issues/786#issuecomment-7579300078) [#2119](https://github.com/IsaiahCalvo/Survey/issues/2119#issuecomment-7579300376) [#2120](https://github.com/IsaiahCalvo/Survey/issues/2120#issuecomment-7579300371) [#798](https://github.com/IsaiahCalvo/Plot/issues/798#issuecomment-7579300380) [#761](https://github.com/IsaiahCalvo/Walkthu/issues/761#issuecomment-7579300360) [#775](https://github.com/IsaiahCalvo/Plot/issues/775#issuecomment-7579300633). Also [#1032](https://github.com/IsaiahCalvo/Walkthu/issues/1032#issuecomment-7579188681) [#1035](https://github.com/IsaiahCalvo/Walkthu/issues/1035#issuecomment-7579188671) cross-link.

### W2 window table (14:01–~16:57 UTC)

| Probe | Result | Timing | Issues |
| --- | --- | --- | --- |
| 1 a11y 390 | SR names present; Select looks like List; sizes leftover | 8145 ms | new Survey [#2245](https://github.com/IsaiahCalvo/Survey/issues/2245) |
| 2 200% + scheme | Dark-only; 200% ignored meanΔ 0 | 25664 ms | new Survey [#2251](https://github.com/IsaiahCalvo/Survey/issues/2251) Walkthru [#870](https://github.com/IsaiahCalvo/Walkthu/issues/870) |
| 3 keyboard + safe | Search not covered; Walkthru notes covered | 103838 ms | new Walkthru [#871](https://github.com/IsaiahCalvo/Walkthu/issues/871) |
| 4 slow net + photo | Survey Fast 3G blank 90s; Walkthru ~4s | 434760+26836 ms | new Survey [#2253](https://github.com/IsaiahCalvo/Survey/issues/2253) Walkthru [#873](https://github.com/IsaiahCalvo/Walkthu/issues/873) |
| 5 camera | Stamp vs Node; 12 MP 7.82 MiB vs 483 KiB | 18277 ms | new Walkthru [#877](https://github.com/IsaiahCalvo/Walkthu/issues/877) Survey [#2255](https://github.com/IsaiahCalvo/Survey/issues/2255) |
| 6 voice | Talk skipped; freeze still Recording | 51392 ms | new Survey [#2259](https://github.com/IsaiahCalvo/Survey/issues/2259) |
| 7 Android back | Flag on closes zoom/History; else / Walkthru leave | 57083 ms | new Walkthru [#882](https://github.com/IsaiahCalvo/Walkthu/issues/882) Survey [#2261](https://github.com/IsaiahCalvo/Survey/issues/2261) |
| 8 deep links | Walkthru share → Sign in; Survey native `/invite/` only | 50510 ms | new Walkthru [#883](https://github.com/IsaiahCalvo/Walkthu/issues/883) Survey [#2262](https://github.com/IsaiahCalvo/Survey/issues/2262) |
