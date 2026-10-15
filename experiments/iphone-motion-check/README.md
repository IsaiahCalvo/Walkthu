# Walkthu iPhone Motion Check — experimental

A small, separate Expo Go app for a real walking recording. It answers **whether useful motion data arrives on this iPhone**. It does not yet estimate position, interpret a floor plan, or validate indoor-tracking accuracy. It does not change the Walkthu app.

## Phone delivery — permanent QR

**Current preferred route:** [self-host the compiled plain-JavaScript experiment](./STATIC-PHONE.md) on the existing authenticated Vercel Hobby account. This does not require Expo credentials, a live cloud tunnel, TestFlight, an Apple developer membership or a cloud-environment restart. The stable experience URL is `exps://walkthu-phone-lab.vercel.app/manifest.json`; return its QR only after remote hosting checks pass. Physical opening and sensor delivery still require the owner's iPhone.

The owner should scan one QR and receive later compatible updates by reopening the app, matching Survey's published Expo branch workflow. The agent handles compilation and publication; the owner is not expected to unzip code, install Node or run a terminal.

`publish-phone-update.mjs` prepares this workflow on a **separate** `walkthu-motion-check` Expo project and stable `phone-lab` branch. It refuses Survey's project ID. It generates `phone-qr.png` and a permanent branch link only after a successful authenticated publish and branch lookup. It does not generate a placeholder QR or claim a publish happened from a source build.

The current cloud environment has **no authenticated Expo session**; both Expo and EAS report signed out. The EAS publisher is an optional alternative, with credential setup in [CLOUD-AUTH.md](./CLOUD-AUTH.md). It is not a prerequisite for the self-hosted experiment. No password/token should be sent in chat, no paid build or SDK should be purchased, and no Survey release branch should be overwritten.

Updates use Expo Go SDK57's already installed native modules. New JavaScript can arrive through the same branch; adding an absent native capability such as BLE scanning requires a compatible native build and cannot be enabled by merely publishing JavaScript to Expo Go. Published updates are fetched on reopen, not guaranteed to replace a running recording session.

## Developer-only local fallback

The following is retained for developers. It is **not** the requested owner-facing delivery workflow.

Use a computer with Node.js 22.13+ or 24 and access to this repository. Update Expo Go on your iPhone to the current version (SDK 57).

From this directory, run:

```sh
node run-test.cjs
```

The launcher works on macOS, Windows and Linux. It installs the pinned dependencies, checks your Expo login, and starts Expo's tunnel. **Use the same Expo account on the computer and in Expo Go.** If prompted, sign in locally; do not send credentials to the assistant. A free Expo account is sufficient for this experiment; no paid Apple developer build is needed. On the iPhone, scan the terminal QR with Camera and open it in Expo Go. The tunnel command itself has not been authenticated or opened on a physical iPhone in this environment.

If you already have dependencies and the matching login, `npm start` is enough. For a same-network local connection instead of a tunnel, run `npx expo start --go --lan`.

Current Expo instructions: [start developing](https://docs.expo.dev/get-started/start-developing/), [Expo Go limitations](https://docs.expo.dev/develop/development-builds/introduction/). The tunnel/dev-server account path differs from the exported static production-manifest path documented in STATIC-PHONE.md.

## One-minute first test

1. Stand at a recognizable starting point. Press **Play**. Motion, pedometer and foreground location permission are requested automatically; previously granted permissions do not trigger another iOS prompt. Actual status is visible.
2. Use the **left/right arrows** for turns. **Pause** labels a stationary interval while sensors keep recording; **Play** labels walking resumed. Mark **Back at start** when returning. These are user-reported timestamps, not surveyed position fixes.
3. Press the separate **Stop test**, then **Send test**. One tap submits to the private [research inbox](./backend/README.md); receipt is shown in the app. No native share sheet or JSON attachment is required. Stopped tests are retained privately on the phone for retry/recovery; send before starting another.

The assistant can check whether readings arrived, the actual delivery cadence, sensor availability, step reports and gaps. Physical path accuracy remains untested because there is no location estimator in this first app. A later test can add a floor-plan position estimate and compare it against known locations.

An optional second recording can include a 10-second app switch or screen lock. Motion may stop; the experiment records lifecycle events and receipt gaps rather than claiming continuous background support. It deliberately does not keep the screen awake so this behavior can be inspected.

## What is recorded

- Exact available model/OS, sensor availability and permission status.
- Acceleration, gyro, device motion, calibrated/uncalibrated magnetic fields, pressure/relative altitude and pedometer updates when available. Requested interval is 50 ms; delivered cadence is measured, not assumed. iOS barometer interval control is not guaranteed.
- Optional OS-fused location/accuracy after the user enables it and grants foreground location permission. It does not expose nearby Wi-Fi APs or imply indoor position accuracy.
- Original sensor values/timestamps plus JavaScript receipt time relative to a monotonic start clock.
- Explicit checkpoint, app-state and stop events. Device attitude is not labeled as walking direction or geographic map orientation.

Logs are bounded to three minutes/30,000 events. Active capture stays in memory until Stop; Stop persists a pending test into private document storage. Send test uploads that recording, including permitted phone location, to the isolated private research inbox. Network failures keep the same pending test and receipt identifier for retry. No account credentials, audio, photos or floor plans are captured. Foreground phone location is requested automatically, but collection still requires OS permission. The app never fills missing sensor values.

The actual first iPhone trace had 1,613 distinct accel/gyro/motion/calibrated-magnetic samples per stream at about 20 Hz; equal counts were not equal values. Raw magnetic delivery was only two samples roughly 50 seconds apart. Installed `expo-sensors` 57.0.3 iOS code assigns the raw interval directly as seconds while other modules convert milliseconds. The experiment now narrowly compensates for that iOS SDK57 bug and records its sampling configuration; physical corrected cadence still needs a new trace. Readings show actual values/units, sample counts, measured rate, update age and delivery gaps. Step callback counts are kept separate from cumulative steps.

The experiment explicitly records that arbitrary iPhone Wi-Fi scanning is unavailable and BLE scanning is absent from Expo Go. It does not fill either with fake data. Motion/acceleration/gyro and calibrated/raw magnetism can share physical sensors and must not be treated as independent confirming evidence.

This short recorder is not the proposed 30-minute acquisition system: it has no durable background service, capture/audio concurrency qualification, route reconstruction or calibrated map transform. Those are later experiments, conditional on the short recording working.

## Developer checks

```sh
npm ci
npx expo install --check
npm run verify
```

`verify` tests recording bounds, late callbacks after stop and observable gaps, then bundles the iOS app. It does not run on an iPhone or prove sensor delivery. Tests use synthetic events and are labeled accordingly.

Source research: [Expo Go test options](https://github.com/IsaiahCalvo/Walkthu/blob/2cf9528/docs/research/indoor-expo-go-test-options.md), [existing indoor products](https://github.com/IsaiahCalvo/Walkthu/blob/51662dd/docs/research/indoor-positioning-product-options.md).

### Publisher operations (agent/developer only)

`node publish-phone-update.mjs --check` is a local preflight. Once authenticated and free-plan access is confirmed, `node publish-phone-update.mjs --initialize` links a dedicated project and writes its update URL. Review and commit that configuration, then run `node publish-phone-update.mjs` to publish and produce the actual permanent QR. Use existing free allocation only; do not enable a paid plan, accept overage charges or create a paid native build. No authenticated publish has been performed here.
