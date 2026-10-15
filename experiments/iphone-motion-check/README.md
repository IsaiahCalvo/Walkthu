# Walkthu iPhone Motion Check — experimental

A small, separate Expo Go app for a real walking recording. It answers **whether useful motion data arrives on this iPhone**. It does not yet estimate position, interpret a floor plan, or validate indoor-tracking accuracy. It does not change the Walkthu app.

## Open on your iPhone

Use a computer with Node.js 22.13+ or 24 and access to this repository. Update Expo Go on your iPhone to the current version (SDK 57).

From this directory, run:

```sh
node run-test.cjs
```

The launcher works on macOS, Windows and Linux. It installs the pinned dependencies, checks your Expo login, and starts Expo's tunnel. **Use the same Expo account on the computer and in Expo Go.** If prompted, sign in locally; do not send credentials to the assistant. A free Expo account is sufficient for this experiment; no paid Apple developer build is needed. On the iPhone, scan the terminal QR with Camera and open it in Expo Go. The tunnel command itself has not been authenticated or opened on a physical iPhone in this environment.

If you already have dependencies and the matching login, `npm start` is enough. For a same-network local connection instead of a tunnel, run `npx expo start --go --lan`.

Current Expo instructions: [start developing](https://docs.expo.dev/get-started/start-developing/), [Expo Go limitations](https://docs.expo.dev/develop/development-builds/introduction/). A QR served by an anonymous remote environment is not a verified substitute for the matching account requirement.

## One-minute first test

1. Stand at a recognizable starting point. Tap **Start new test** and allow Motion & Fitness.
2. Walk normally for about one minute. Tap **Turn** when turning, **Stopped walking** during a stop, and **Back at start** when you return. These buttons only mark events for review; they do not feed a location estimator.
3. Tap **Stop test**, then **Share recording**. Save the JSON to Files or choose where to share it. You can attach that file to this chat for analysis.

The assistant can check whether readings arrived, the actual delivery cadence, sensor availability, step reports and gaps. Physical path accuracy remains untested because there is no location estimator in this first app. A later test can add a floor-plan position estimate and compare it against known locations.

An optional second recording can include a 10-second app switch or screen lock. Motion may stop; the experiment records lifecycle events and receipt gaps rather than claiming continuous background support. It deliberately does not keep the screen awake so this behavior can be inspected.

## What is recorded

- Exact available model/OS, sensor availability and permission status.
- Acceleration, gyro, device motion, pressure/relative altitude and pedometer updates when available. Requested interval is 50 ms; delivered cadence is measured, not assumed. iOS barometer interval control is not guaranteed.
- Original sensor values/timestamps plus JavaScript receipt time relative to a monotonic start clock.
- Explicit checkpoint, app-state and stop events. Device attitude is not labeled as walking direction or geographic map orientation.

Logs are bounded to three minutes/30,000 events and remain in memory until shared. Reloading, closing or OS termination loses an unshared log. A share writes one JSON into the app cache and opens the native share sheet. No account credentials, audio, photos, GPS, floor plans or automatic uploads are collected. Expo's development tunnel serves the development bundle; test recordings are not posted to it by this app.

This short recorder is not the proposed 30-minute acquisition system: it has no durable background service, capture/audio concurrency qualification, route reconstruction or calibrated map transform. Those are later experiments, conditional on the short recording working.

## Developer checks

```sh
npm ci
npx expo install --check
npm run verify
```

`verify` tests recording bounds, late callbacks after stop and observable gaps, then bundles the iOS app. It does not run on an iPhone or prove sensor delivery. Tests use synthetic events and are labeled accordingly.

Source research: [Expo Go test options](https://github.com/IsaiahCalvo/Walkthu/blob/2cf9528/docs/research/indoor-expo-go-test-options.md), [existing indoor products](https://github.com/IsaiahCalvo/Walkthu/blob/51662dd/docs/research/indoor-positioning-product-options.md).
