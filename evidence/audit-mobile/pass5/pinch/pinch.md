# Probe 5 — pinch / pan FPS and zoom limits

7 Dec 2026 ~12:21 UTC. 390×844. Local stacks. Chromium `Emulation.setCPUThrottlingRate` 6. rAF during CDP `synthesizePinchGesture` / `synthesizeScrollGesture`. Not a phone SoC.

## Frame timing

| | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Pinch unthrottled | 56.6 FPS, hitch 33 ms | **60 FPS**, hitch 17 ms |
| Pan unthrottled | 60 FPS, hitch 17 ms | **60 FPS**, hitch 17 ms |
| Pinch **6× CPU** | **7.6 FPS**, hitch **617 ms**, 1853 ms gesture | **58.1 FPS**, hitch 33 ms, 479 ms gesture |
| Pan **6× CPU** | **24.6 FPS**, hitch **250 ms** | **60 FPS**, hitch 17 ms |

Unthrottled Survey rAF looks fine on this run; the 6× path still hitch-stutters (Survey `#2170`). Pass 2 video FPS was 22.4 — different meter.

## Zoom limits

| | Survey | Walkthru phone |
| --- | --- | --- |
| Code | `clampScale` 0.01–40 (1%–4000%); menu `MOBILE_ZOOM_MIN_PERCENT = 1`, `MAX = 4000` | `zoomAt` **1–5** (100%–500%) |
| Chrome | minus / percent / plus / Fit page·width·height (in Zoom and fit) | **none** (`#802`) |
| Live pinch max | visual deep zoom (matrix ~8) | matrix **5.0**, one room fills the view |
| Live min | minus shrinks **below fit** (tiny page on black) | double-tap returns to **fit**; cannot go smaller than 1 |
| Percent readout | stuck at **53%** (Fit page) while plus/minus change the page | n/a |

Pictures: `survey-zoom-menu.png`, `survey-zoom-plus-24.png`, `survey-zoom-minus-floor.png`, `survey-max-zoom.png`, `walkthru-max-zoom.png`, `walkthru-after-doubletap.png`.

Already owned: Survey `#2170` (FPS), Walkthru `#802` (no chrome), Survey `#2110` (suite limits; phone is 5× not web 14×). New: Survey percent stuck at 53%.
