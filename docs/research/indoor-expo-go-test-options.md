# iPhone and Expo Go: a concrete first test

Research date: October 15, 2026. This is a feasibility/source review, not a physical-device test. No app was installed on the owner's phone and no indoor positioning accuracy was measured.

## Recommendation

Build a small standalone Expo Go lab using SDK 57, rather than require the owner to install the full Walkthu development build immediately. It can import a floor-plan **image**, record available motion/step/pressure readings, let the owner mark known locations, and export a JSON recording through the iOS share sheet. This can establish actual sensor availability, delivery gaps, and a replayable experiment. A logger is not an indoor-positioning engine: it does not establish that raw IMU integration, a compass, or step count can place someone correctly on a supplied plan.

The existing mobile application at base `f77f57f` uses Expo SDK 55, `expo-dev-client`, `react-native-pdf`, and `react-native-blob-util`. Its custom native modules and SDK version mean that opening the unchanged application in current Expo Go is not a sound route. Keep the first lab separate; use a development build when testing full product integration or custom native behavior. [1–3]

## Current compatible baseline

Expo's current upgrade guide identifies SDK 57 and states that Expo Go supports the latest SDK. The npm registry currently resolves `expo-template-blank@sdk-57` to **57.0.32**, with `expo ~57.0.30`, React **19.2.3**, React Native **0.86.3**, and `expo-status-bar ~57.0.1`. Main-branch template files already target SDK 58 and should not be copied as a released compatibility recipe. [1,4]

The published `expo@57.0.30` `bundledNativeModules.json` specifies:

| Package | Compatible range |
| --- | --- |
| expo-sensors | ~57.0.3 |
| expo-file-system | ~57.0.7 |
| expo-image-picker | ~57.0.20 |
| expo-sharing | ~57.0.23 |
| expo-keep-awake | ~57.0.2 |
| expo-document-picker | ~57.0.3 |
| expo-audio | ~57.0.5 |

Use `npx expo install` against the lab's SDK, and preserve a lockfile. The SDK 57 docs explicitly list Expo Go support for DeviceMotion, Pedometer, Barometer, FileSystem, ImagePicker, and Sharing. Runtime availability and permission checks remain necessary. [5]

## What can actually be recorded

| API | Useful output | Important limit |
| --- | --- | --- |
| DeviceMotion | Gravity-removed acceleration, acceleration including gravity, attitude, rotation rate, timestamps | Device attitude is not body-facing direction or direction of travel. SDK 57 iOS chooses magnetic-north attitude when available, otherwise an arbitrary corrected reference. Plan rotation still needs calibration. |
| Accelerometer / Gyroscope | Separate raw-ish motion streams | Rates are requests; measure delivered samples and gaps. Accelerometer uses g while DeviceMotion acceleration uses m/s²; gyroscope uses radians/s while DeviceMotion rotationRate uses degrees/s. |
| Pedometer | Step-count updates and iOS historical count query | No per-step position or direction. Live updates are explicitly not delivered in background. Historical totals cannot recreate the missing route. |
| Barometer | Pressure in hPa; iOS relative altitude in meters | Relative altitude is not a building floor number. Availability and useful stability must be tested on the actual iPhone. iOS ignores the requested update interval. |

Permission flow: call `DeviceMotion.requestPermissionsAsync()` and `Pedometer.requestPermissionsAsync()` from the start action, inspect `granted`/`canAskAgain`, and handle denied/unavailable cases visibly. iOS native builds need `NSMotionUsageDescription`; the `expo-sensors` config plugin supplies a configurable message, but config changes do not rewrite the installed Expo Go binary. SDK 57 Barometer inherits a permission method without a native implementation, so its default `granted` response alone is not proof of altimeter authorization or delivered data. [5,6]

**Units/source traps:** published `expo-sensors@57.0.3` iOS code emits DeviceMotion `rotation` in radians, with alpha=yaw, beta=pitch, gamma=roll. It emits `rotationRate` alpha=z, beta=y, gamma=x in degrees/s. The `interval` field is emitted as Core Motion's interval in **seconds** although its TypeScript comment says milliseconds; compute actual delivery intervals from sensor timestamps instead. Preserve the original reading and capture a separate receipt time. [6]

## Foreground, screen lock, and app switching

The first lab should be described as a **foreground experiment**. Keeping the screen awake can support that test; it does not grant background execution. Record React Native AppState transitions, checkpoint times, and timestamp gaps. Do not draw a continuous path through a gap.

Pedometer source explicitly stops updates when entering background and restarts on foreground from its remembered start date. The source documentation warns that background updates are not delivered and suggests iOS historical queries for totals. DeviceMotion and Barometer source do not establish uninterrupted JS delivery while iOS suspends Expo Go. A later development build can test specific native acquisition and lifecycle designs, but changing build type alone does not promise reliable background inertial tracking. [6]

## Getting it onto the owner's iPhone

Current first-party documentation adds a consequential requirement: **Expo CLI and Expo Go must be signed in to the same Expo account for projects served to a physical iOS device.** An anonymous tunnel QR code from this container is therefore not a verified zero-setup install path. Expo says the server can run normally while the account error appears only on the phone. A free account is sufficient; no paid build is implied. [7]

The most dependable initial delivery is a checked-in lab the owner runs on their own computer, logged into the same account as Expo Go, then opens by QR code on the same Wi-Fi. `expo start --tunnel` is documented for routing problems, but does not remove the same-account requirement. A remote running server would require an appropriately authorized matching login, or another separately validated distribution route. Do not ask the owner to paste a password or token into chat. [7]

## Export and plan input

SDK 57 supports either the new FileSystem `File`/`Paths` API or the legacy API imported specifically from `expo-file-system/legacy`. `writeAsStringAsync` plus a file under `documentDirectory`/`cacheDirectory` can create JSON or CSV; `Sharing.isAvailableAsync()` and `Sharing.shareAsync(fileUri, {mimeType: 'application/json', UTI: 'public.json'})` can present the native share sheet. No backend is required. A cache file can be evicted; use durable session files for recovery. [5,8]

For a minimal experiment use `ImagePicker.launchImageLibraryAsync({mediaTypes: ['images'], allowsEditing: false})`, handle cancellation, and retain image dimensions for normalized map checkpoints. This accepts a screenshot or exported plan image; it is not PDF support or wall extraction. The complete native PDF viewer can be exercised later in the development build. No customer drawing needs to be bundled, uploaded to a model, or committed to the repository. [5,8]

## What the agent can verify without a phone

The agent can typecheck and bundle the lab, test timestamp/gap handling and checkpoint logic, replay exported readings, and validate exported file schemas. Synthetic/replayed traces verify software behavior only. The agent cannot remotely establish actual iPhone sensor availability, permissions, delivered frequencies, compass interference, iOS suspension behavior, stride error, or indoor route accuracy without a physical recording and independent checkpoints.

For a first user exercise, prefer a short walk with a known start, several observable checkpoints, and a return to the start. The owner marks checkpoints; the agent analyzes the exported recording. Expand to 30 minutes and locked-screen segments after the basic capture/export path works. Keep observed checkpoints separate from any “I'm here” correction that an estimator consumes, so the same points do not serve as both calibration and supposedly independent accuracy evidence.

## Sources

1. [Expo upgrade guide](https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/) — [reviewed source snapshot](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/workflow/upgrading-expo-sdk-walkthrough.mdx).
2. [Development builds introduction](https://docs.expo.dev/develop/development-builds/introduction/) — custom native code requires a development build.
3. [Walkthu mobile manifest at reviewed base](https://github.com/IsaiahCalvo/Walkthu/blob/f77f57f/apps/mobile/package.json).
4. npm registry metadata queried for `expo-template-blank@sdk-57`; [published Expo 57.0.30 package](https://www.npmjs.com/package/expo/v/57.0.30).
5. SDK 57 documentation source: [DeviceMotion](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/versions/v57.0.0/sdk/devicemotion.mdx), [Pedometer](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/versions/v57.0.0/sdk/pedometer.mdx), [Barometer](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/versions/v57.0.0/sdk/barometer.mdx).
6. Published [expo-sensors 57.0.3](https://www.npmjs.com/package/expo-sensors/v/57.0.3), reviewed `src/{DeviceMotion,DeviceSensor,Pedometer,Barometer}.ts` and `ios/{DeviceMotionModule,PedometerModule,BarometerModule,SensorsUtils}.swift`; these package files establish actual implementation, separately from the moving repository main branch.
7. [Start developing](https://docs.expo.dev/get-started/start-developing/) and [Expo Go sign-in required](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/) — [pinned troubleshooting source](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/troubleshooting/expo-go-sign-in-required.mdx).
8. SDK 57 [FileSystem](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/versions/v57.0.0/sdk/filesystem.mdx), [ImagePicker](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/versions/v57.0.0/sdk/imagepicker.mdx), [Sharing](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/versions/v57.0.0/sdk/sharing.mdx); confirmed legacy/export method presence in published SDK-compatible npm package source.
