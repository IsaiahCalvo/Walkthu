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
