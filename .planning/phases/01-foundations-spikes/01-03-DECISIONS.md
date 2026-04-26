# Phase 01 / Plan 03 — Decisions

## D-03-01: iOS build path = EAS Build (cloud)

**Decision:** Spike Wave 3 (Plans 05, 06) will deploy the dev client to the iPhone 17 Pro Max via **EAS Build** (Expo Application Services — Expo's hosted Linux/macOS cloud build service).

**Why:**
- User is on Windows 11. `npx expo run:ios` requires macOS (Xcode + iOS Simulator + code signing) — not an option without a Mac.
- EAS Build runs on Expo's macOS cloud workers, accepts the Windows-side `app.json` + plugin configuration verbatim, and outputs an installable `.ipa` the user side-loads onto the iPhone via the "Custom dev client" Expo Go flow or TestFlight.
- Free tier covers a few iOS dev builds per month (sufficient for two one-off Phase 1 spikes).

**Decided by:** Claude on user's behalf, 2026-04-25, after user's request to take charge ("Can you pick the iOS deploy path?").

**Cost / consequences:**
- One-time setup the user MUST do before Wave 3 starts: create a free expo.dev account, link an Apple ID (free Apple ID is sufficient for a 7-day re-signing dev client, no $99/yr Apple Developer Program required for spike duration).
- Per-build cost: 10–20 min cloud queue + compile.
- Downstream: Plans 05 / 06 will gain an `eas.json` setup task (currently they assume Mac; this decision flips them to EAS).

**Reversal cost:** Low. If the user later borrows a Mac, switching to `npx expo run:ios` is a one-line `eas.json` deletion + a new run command. No code changes.

---

*Decided: 2026-04-25 (Plan 03 Task 1).*
