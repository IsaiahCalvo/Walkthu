# Pass 4 — phone 390×844 and tablet 820×1180

7 Dec 2026. Audit only. Local Playwright + Survey Vite `:5199` + Walkthru Expo web `:8099` (throwaway, never pushed) after KAL-906 `e2712a0f`.

Not a store build. Not a real iPad. Not live sign-in. Chromium device metrics; fake camera flags on.

## What ran

- Parity shots at **390×844** (phone) and **820×1180** (tablet).
- Touch targets: painted box under **44×44**, overlap of More vs row.
- Pen: CDP `pointerType: pen` pressure 0.8, and a 80 px-radius palm touch.
- Keyboard: 346 px overlay (41% of screen) on Search and on the Survey viewer.
- Camera: Survey Insert → Camera; Walkthru Photo or video (RN `Alert` does not paint on Expo web).
- 6× CPU throttle: TTI, home scroll FPS, pinch FPS.
- PWA: manifest link, icons, service worker.

Side-by-side pairs: `compare/`. Videos: `video-mp4/`. Numbers: `pass4.json`, `remainder.json`.

## Headline numbers

| Probe | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Phone TTI | 1572 ms | 2414 ms |
| Phone pinch (unthrottled, this run) | 55.4 FPS, hitch 33 ms | 60 FPS, hitch 17 ms |
| 6× CPU TTI | 3975 ms | 3680 ms |
| 6× home scroll | 52.9 FPS | 60 FPS |
| 6× pinch | **9.6 FPS, hitch 683 ms** | **60 FPS, hitch 17 ms** |
| 6× drawing-view scroll | 17.6 FPS, hitch 383 ms | 60+ FPS |
| Home hits under 44 | 5 of 12 (avatar 28, Upload 28) | 5 of 9 (avatar 28, New 28) |
| Viewer hits under 44 | 19 of 29 (rail 28×28) | 15 of 20 (rail 28×28, Record 30 tall) |
| Palm 80 px radius | no ink (rejected) | inks |
| Pen pressure 0.8 | event seen | event seen, stroke still 3 px |
| Tablet 820×1180 | **desktop sidebar** (`phoneMedia: false`) | **stretched phone chrome** |
| PWA `<link rel=manifest>` | missing (file exists at `/manifest.json`) | none on Expo web |
| Service worker | `/sw.js` is HTML | none |

Pass-2 pinch on Survey was 22–33 FPS on a longer gesture. This run's short pinch was ~55 FPS until 6× CPU, then 9.6. Walkthru stays ~60.

## Files

Phone pairs: `compare/home-phone.png`, `viewer-phone.png`, `account-phone.png`, `projects-phone.png`, `templates-phone.png`, `draw-phone.png`, `keyboard-phone.png`, `landscape-phone.png`, `targets-phone.png`, `signin-phone.png`.

Tablet pairs: `compare/home-tablet.png`, `viewer-tablet.png`, `projects-tablet.png`.
