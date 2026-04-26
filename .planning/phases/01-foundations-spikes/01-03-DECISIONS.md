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

---

## D-03-02 (CORRECTION): EAS Build needs paid Apple Developer Program — Phase 1 closes without on-device spikes

**Decision:** Plans 01-05 (gesture overlay) and 01-06 (tus resumable) are DEFERRED. Phase 1 closes with status DONE_WITH_CONCERNS — contracts (01-01, 01-02), prebuild (01-03), and legacy-screenshot (01-04) all landed; the two on-device spikes did not.

**What changed:** D-03-01 above stated "free Apple ID is sufficient." That was wrong. Apple's Developer Portal now requires a "team association" for code signing via cloud services like EAS, and a team only exists with a paid Apple Developer Program enrollment ($99/yr). Free Apple IDs can ONLY be used for local Xcode "free signing" on a Mac — which the user does not have.

**The wall:** During `npx eas-cli@latest build --platform ios --profile development` the build attempt returned:
```
Authentication with Apple Developer Portal failed!
You have no team associated with your Apple account, cannot proceed.
(Do you have a paid Apple Developer account?)
    Error: build command failed.
```

**User decision (2026-04-25):** Defer rather than pay $99. The user explicitly preferred "as free as possible" for prototyping.

**What was kept from the partial EAS attempt:**
- Expo project linked at https://expo.dev/accounts/isaiahcalvo/projects/walkthrough (ID: `37099fcd-5298-4641-ad9f-a5002e64c4de`).
- `apps/mobile/eas.json` (development / preview / production profiles).
- `apps/mobile/app.json` bundle identifier `com.kalvoe.walkthrough` and `ITSAppUsesNonExemptEncryption: false`.
- `expo-dev-client@~55.0.28` installed.

These artifacts let a future EAS attempt (after Apple enrollment OR borrowing a Mac) resume with zero re-setup.

**Cost / consequences:**
- Phase 4 (mobile canvas) inherits FND-03's gesture-overlay risk — recommend spike-first when Phase 4 opens.
- Phase 5 (sync engine + uploads) inherits FND-04's resumable-upload risk — flag as "unspiked, verify on hardware during Phase 5".
- Web-only milestones (Phase 2, Phase 3) are completely unblocked.

**Reversal cost:** $99/yr (Apple) OR a Mac for an afternoon. The 01-05 and 01-06 SUMMARY files document the resume paths.

---

*Corrected: 2026-04-25 (after EAS build attempt failed at Apple authentication).*
