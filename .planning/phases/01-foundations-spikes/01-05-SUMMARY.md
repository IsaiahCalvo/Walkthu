---
phase: 01-foundations-spikes
plan: 05
status: DEFERRED
subsystem: mobile-spike
tags: [fnd-03, gesture-overlay, react-native-pdf, deferred, hardware-blocked]

requires:
  - phase: 01-foundations-spikes/01-01-coords-contract
    provides: "PinCoord shape (the gesture overlay needs to emit canonical coords on tap)"
  - phase: 01-foundations-spikes/01-03-expo-prebuild
    provides: "react-native-pdf, react-native-gesture-handler, react-native-reanimated installed"
provides:
  - "(none — work deferred)"
affects: [04-mobile-canvas]

tech-stack:
  added: []
  patterns: []

key-files:
  created: []
  modified: []

key-decisions:
  - "Phase 1 closes WITHOUT this spike. Reason: the on-device test requires deploying a custom dev client to iPhone 17 Pro Max; EAS Build attempt failed on Apple's $99/yr Apple Developer Program requirement; user opted not to pay during prototyping (2026-04-25)."
  - "Plan 04 (mobile canvas) inherits the gesture-overlay risk. When Phase 4 starts, either (a) user enrolls in Apple Developer Program by then, or (b) Phase 4 first task becomes the gesture-overlay spike (re-opening this plan as 04-00-spike)."

patterns-established: []

requirements-completed: []
requirements-deferred: [FND-03]

duration: 0min (deferred)
completed: N/A
deferred: 2026-04-25
---

# Phase 01 / Plan 05: Gesture Overlay Spike — DEFERRED

**Status: DEFERRED. Cannot run without an iPhone-deployable dev client; EAS Build hit Apple's $99/yr Developer Program wall and user opted not to pay during prototyping.**

## Why deferred

The spike validates `react-native-pdf` + `react-native-gesture-handler` + `react-native-reanimated` working together on real hardware (iPhone 17 Pro Max) — specifically that:
- A tap on a PDF places a pin within ±2 CSS px of the touch point at default zoom.
- Pinch-to-zoom does NOT fire `Gesture.Tap` (no extraneous pins).
- Pan does NOT fire `Gesture.Tap`.
- Multi-page PDF page change re-measures `pageRect` correctly.

All four assertions are physical-device behaviors. There is no useful proxy on simulator (gesture conflicts manifest differently with mouse vs finger touch), so this is hardware-bound by design.

## What blocked it

EAS Build (Expo's cloud build service) requires an Apple Developer Program team association, which costs $99/yr. The user's free Apple ID returned `You have no team associated with your Apple account, cannot proceed` during `eas build --platform ios --profile development`. See `01-03-DECISIONS.md` for the full sequence.

## What's already in place to resume cleanly

- `apps/mobile/app.json` — config plugins for `react-native-pdf` + `react-native-blob-util` registered in correct order.
- `apps/mobile/package.json` — `react-native-pdf@^7.0.4`, `react-native-gesture-handler@~2.30.0`, `react-native-reanimated@4.2.1`, `expo-dev-client@~55.0.28` installed.
- `apps/mobile/eas.json` — `development` build profile defined (developmentClient: true, distribution: internal).
- Expo project linked at https://expo.dev/accounts/isaiahcalvo/projects/walkthrough.
- Bundle identifier `com.kalvoe.walkthrough` set.

## To resume

When the user is ready to proceed (paid Apple Developer enrollment OR borrowing a Mac):

**Path A — paid Apple Developer Program:**
1. Enroll at https://developer.apple.com/programs/ ($99/yr).
2. Re-run `cd apps/mobile && npx eas-cli@latest build --platform ios --profile development`.
3. Continue from "Generate a new Apple Distribution Certificate?" — the rest of the prompts work.

**Path B — borrow a Mac (free):**
1. On the Mac, clone the repo, run `npm install`, `cd apps/mobile`, `npx expo prebuild --clean` (regenerates `ios/` for real this time).
2. Run `npx expo run:ios --device` with the iPhone tethered. Free Apple ID re-signing is good for 7 days at a time.

Once a dev client is on the phone, re-open this plan and execute Tasks 2–N from `01-05-spike-fnd-03-gesture-overlay-PLAN.md`.

## Carry-forward to Phase 4

Phase 4 (mobile canvas) was scoped assuming this spike de-risked the gesture overlay before any production code landed. With the deferral, Phase 4 inherits the risk. Two options when Phase 4 opens:
- **Spike-first:** Phase 4 first plan becomes a re-do of this gesture-overlay validation, gating all subsequent Phase 4 work.
- **Build-and-validate:** Phase 4 builds the gesture overlay as production code, then validates on hardware as part of Phase 4 verification. Higher risk (a fundamental gesture conflict could force a redesign mid-phase).

Recommendation: spike-first, but Phase 4's CONTEXT.md should make the call when it spec's up.

---
*Phase: 01-foundations-spikes*
*Plan: 05-spike-fnd-03-gesture-overlay*
*DEFERRED: 2026-04-25*
