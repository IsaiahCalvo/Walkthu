# Cloud phone publishing for the indoor-tracking experiment

Owner requirements: keep this work in Codex Cloud; agent compiles/publishes; owner scans one permanent QR and receives later compatible changes by reopening the app. Do not revert to asking the owner to download source, install Node or run a local terminal. No paid positioning SDK, subscription, runtime, native-build purchase or overage is authorized.

The experiment and publisher are on branch `prototype/iphone-motion-check`, directory `experiments/iphone-motion-check`. Read its `CLOUD-AUTH.md` before publishing. [Versioned publishing/auth instructions](https://github.com/IsaiahCalvo/Walkthu/blob/prototype/iphone-motion-check/experiments/iphone-motion-check/CLOUD-AUTH.md).

Authentication is a one-time secure environment configuration: Expo personal access token stored as Codex environment Secret `EXPO_TOKEN`; the documented setup snippet provisions a mode-0600 credential at `~/.config/walkthu/expo-token`. This intentionally authorizes the task's publisher to act for the Expo account. The token stays outside Git, application bundles and chat. Codex only exposes Secrets to setup, so an ordinary setup `export` is insufficient. The publisher loads the private credential and passes it only to EAS commands. Never print or inspect the actual credential contents while checking access.

The owner should create/store the credential in the providers' UIs, then refresh the cloud environment so setup can use it. Until that happens, do not claim publication, a working QR, real-device capture or automatic updates were verified. No cached interactive Mac login is required by the chosen route.

Use a separate lab Expo project and stable `phone-lab` update branch. The publisher refuses Survey's project ID and requires reviewed clean source. Verify free allowance before use. Expo Go SDK57-compatible JavaScript updates can use the same branch; native additions absent from Go, including BLE, require an appropriately built runtime. A QR/update cannot add a native module to the installed Go binary.

Canonical research map: [Reliable indoor tracking across mobile devices](https://linear.app/kal-voe/issue/KAL-504/wayfinder-reliable-indoor-tracking-across-mobile-devices). Current stage is parallel research/experiments; grilling is paused. Build open source, use all permitted useful signals opportunistically, and do not require a separate building-mapping visit. No paid SDK integration is a candidate.
