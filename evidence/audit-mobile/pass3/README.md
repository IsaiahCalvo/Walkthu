# Audit-Mobile evidence — pass 3 (field + pinch profile)

7 Dec 2026. Local only. No live sign-in.

## What ran

- Survey `/mobile` on local Vite (`127.0.0.1:5199`) + local Supabase (`127.0.0.1:54421`). Playwright Chromium, iPhone 390×844 / 430×932, `hasTouch`. Non-local hosts aborted.
- Walkthru Expo web throwaway (never pushed) on `127.0.0.1:8099`. Same Playwright. No Android SDK, no real mic.
- Pinch profile: CDP `Tracing.start` + rAF timestamps + long-task observer during `Input.synthesizePinchGesture`.
- Field: thumb-zone overlay, 44 px hit audit, bright-sun CSS filter, `context.setOffline`, `Page.setWebLifecycleState` frozen→active.

## Files

- `pinch-profile.json` — Survey FPS, long tasks, canvas counts, Chrome trace buckets.
- `field-conditions.json` — hit sizes, contrast samples, offline banners.
- `walkthru-plan-targets.json` — CaptureScreen / Record hit boxes.
- `*-reach.png` — red = hard reach for a right thumb; green = thumb zone.
- `*-sun.png` — contrast(0.78) brightness(1.45) saturate(0.65) stand-in for noon sun.
- `survey-offline*.png` / `survey-reconnect.png` / `survey-after-background.png`
- `walkthru-offline.png` / `walkthru-reconnect.png` / `walkthru-plan-after-background.png`

Gesture videos stay in pass 2 `video-mp4/`.
