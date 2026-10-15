# Device API contract: hardware families, clocks, units and provenance

Research/implementation date: October 2026. The delivered artifact is [`experiments/device-api-contract`](../../experiments/device-api-contract/README.md): a zero-dependency runnable JS boundary with tests and a simulated JSON demo. It does not silently stand in for a native sensor implementation or a measured positioning result.

## What is implemented and verified

The code capability-gates actual probes/permissions; normalizes known native units; keeps frame, clock and correlated-source provenance; rejects invalid, duplicate and out-of-order observations; and represents AR tracking loss and local references. Tests cover iPhone/iPad AR/depth variants, Android ARCore/non-ARCore variants, absent tablet/Surface sensors, Android-only RTT discovery, and browser fallback. The demo intentionally produces accepted IMU/magnetic observations alongside an out-of-order rejection and an absent-pressure result.

Verification levels stay separate:

| Level | Evidence available here | Limit |
| --- | --- | --- |
| Documented/source-inspected | First-party OS documentation; exact Expo SDK57 source below | Shows intended/implemented API behavior, not the owner's native binary or physical accuracy |
| Simulated | Executable capability/unit/time/order/denial/frame tests and JSON demo | Tests the contract, not real sensor delivery or indoor positioning |
| Physical | The existing parent investigation has an owner iPhone trace; this lane does not add, copy, or reclassify it | No new Android, iPad, Surface, ChromeOS, ARKit or ARCore device test occurred here |

No paid calls, SDK subscriptions, uploads, remote models or customer plans were used. Broad support means feature discovery by device/runtime, not an unreviewable assertion about every commercial SKU.

## Device families and actual entry points

| Family | Candidate API calls and capabilities | Required fallback / constraint |
| --- | --- | --- |
| iPhone/iPad native, no LiDAR | `CMMotionManager` availability and streams; `CMAltimeter.isRelativeAltitudeAvailable`; permission state; `ARWorldTrackingConfiguration.isSupported` for optional camera VIO | ARKit world tracking does not imply scene reconstruction or LiDAR. Non-AR-capable hardware still uses available motion sensors and manual corrections. Camera remains optional, not a continuous-use baseline. [A1–A4] |
| iPhone/iPad native with supported LiDAR features | All above plus `supportsSceneReconstruction` / appropriate frame-semantic support checks before enabling reconstructed scene/depth | Test the particular capability, camera access and AR tracking state. Hardware marketing labels do not replace these runtime checks. A local AR coordinate is not a PDF position. [A2,A3] |
| Expo Go on Apple/Android | Expo sensor availability, permission methods and supported sensor streams | Custom AR/radio modules cannot be added through a JS update. The contract therefore gates BLE, arbitrary Wi-Fi scans, RTT, UWB and custom AR/depth in this runtime. Separate native builds would be required. [E1–E6] |
| Android phones/tablets with ARCore | `SensorManager.getDefaultSensor`; `ArCoreApk.checkAvailability`/installation flow; camera permission; session; `isDepthModeSupported` independently | AR Optional installation keeps non-ARCore devices viable. Google Play Services for AR and runtime checks are separate requirements. Not all ARCore hardware supports depth; ToF is not required for ARCore's depth-from-motion route. [G1–G4] |
| Android without ARCore / missing sensors | Enumerate available sensors and collect only those returned; optional radio/pressure/steps have their own availability and permission checks | Missing gyroscope, barometer or Google AR services must not block annotations or manual position corrections. `FEATURE_WIFI_RTT` is independently checked; Wi-Fi radio presence alone does not establish FTM capability. [G1,G5] |
| Windows Surface/tablets/laptops | WinRT `Accelerometer.GetDefault`, `Gyrometer.GetDefault`, `Magnetometer.GetDefault`, `Barometer.GetDefault`; actual available reading and timestamp fields | `GetDefault` can return null. A Surface model name or general Windows version cannot establish physical sensor presence. WinRT gyroscope degrees/s differ from Expo radians/s; pressure and magnetic units are explicit. [M1–M6] |
| ChromeOS | Browser fallback, or Android API provider if an Android app actually runs on that device | Android app support is itself device/runtime dependent; sensor and AR support is separately probed. Do not treat browser ChromeOS as Android SensorManager. [C1,G1] |
| Mobile/desktop browser, including ChromeOS | Secure-context DeviceMotion/Generic Sensor feature detection; user-gesture permission where required; optional WebXR actual session support | Browser barometer/generic AP scan/RTT/UWB are not baseline APIs here. Browser Bluetooth is authorized-device access, not the native ambient advertising collector. Hidden/locked delivery remains unverified until physically tested. [W1–W4] |

RTT gate is deliberately **Android-only within this implemented contract**. This means no reviewed supported equivalent was implemented for Apple/Windows/browser; it is not a claim that no vendor extension or future API can ever exist. A ready RTT API does not prove a usable responder or surveyed anchor exists. Likewise scene-depth availability is separate from a usable pose, known floor, or actual hallway geometry.

## Expo SDK57 native audit: differences that matter

Inspected Expo `sdk-57` commit **396da4641605bb19c1e6b3efff1cafaab8890a29**, plus the existing parent finding about the native raw-magnetometer module. These source observations are precise but do not prove what native code is bundled in an unspecified Expo Go release.

| Channel | iOS source behavior | Android source behavior | Contract action |
| --- | --- | --- | --- |
| Standalone acceleration | Core Motion acceleration XYZ in g; native timestamp in seconds | Native accelerometer divided by `GRAVITY_EARTH`, also g; timestamp ns divided by 1e9 | Multiply g by 9.80665 for SI, retain device frame and gravity inclusion. Never equate to gravity-free motion. [E1,E2] |
| Standalone gyroscope | Direct Core Motion XYZ rotation rate, rad/s | Direct Android gyro values, rad/s | Keep rad/s and source/device-frame identity. [E1,E2] |
| Calibrated magnetic | Uses `startDeviceMotionUpdates` and `data.magneticField.field`, not standalone raw magnetometer | SensorManager magnetic route | Convert µT to T; mark magnetic hardware/fusion correlation. [E3] |
| Raw magnetic | Inspected SDK57 code assigns `magnetometerUpdateInterval = intervalMs` without dividing by 1000 | Standard SensorManager stream interval path | Version-only override is unsafe. Qualify observed cadence and native-build fingerprint before a temporary seconds workaround; measure again after changing. [E3] |
| Barometer | `CMAltimeter` kPa multiplied by 10 to output hPa; relative altitude metres; `data.timestamp`; `setUpdateInterval` explicitly does nothing | Native TYPE_PRESSURE already hPa; native timestamp converted ns→s; no native relative altitude field | Convert hPa→Pa once, retain relative-altitude metres only when actually supplied. System cadence is not a 20 Hz promise. [E4] |
| DeviceMotion acceleration | User acceleration multiplied by 9.80665; each nested field gets Core Motion timestamp | Separate saved `SensorEvent` objects can have **different timestamps** per nested channel | Split nested channels; do not manufacture a synchronized sample from callback arrival. [E5] |
| DeviceMotion rotation-rate names | `alpha=z`, `beta=y`, `gamma=x`, converted rad→deg | `alpha=x`, `beta=y`, `gamma=z`, converted rad→deg | Native source-specific mappings are required. Do not reuse web DeviceMotion's standard alpha/beta/gamma mapping. [E5,W1] |
| DeviceMotion `interval` | Native `deviceMotionUpdateInterval` **seconds** | `updateInterval` **milliseconds** | Normalize this field separately by platform; it is still a requested/native configured interval, not observed delivery rate. [E5] |
| Android DeviceMotion `accelerationIncludingGravity` | iOS adds user acceleration and gravity | Inspected Android code subtracts **2 × gravityEvent** from accelerometer values | Quarantine this derived Android field until independently qualified. Do not silently “fix” source semantics from its public name. Standalone native acceleration remains available. [E5] |

The current JS dependency version `expo-sensors@57.0.3` is **reported JS metadata**, not a detected native Expo Go module version. The owner trace's approximately 50-second raw-magnetic gap is useful empirical support for the current-device cadence issue; it is not portable certification of every SDK57 native build. The implemented `intervalArgument` therefore requires a matching native-build fingerprint and observed ~1000× interval mismatch before changing the argument. It records native module version as unknown and requires fresh qualification after the change. Upgrading Expo Go invalidates old fingerprint evidence.

## Time and coordinate rules implemented

- **Keep acquisition time and delivery time.** `CMLogItem.timestamp` is seconds since boot. Android `SensorEvent.timestamp` is nanoseconds in the elapsed-realtime time base. Neither can be replaced with React Native callback `performance.now()`; those clocks need an explicit measured correlation. A first callback does not prove zero delivery delay. [A4,G1]
- **Do not lose integer precision.** Native Android nanoseconds can exceed JavaScript's exact integer range at long uptimes. Pass decimal strings/BigInt; subtract native anchors before conversion. Tests retain a 1 ms difference around a >2^53 ns anchor and reject unsafe number input.
- **Windows timestamps differ.** WinRT `Timestamp` is a `DateTimeOffset`; the adapter must explicitly convert it to Unix milliseconds before this profile. Windows also exposes nullable `PerformanceCount` (`TimeSpan`) for synchronization. This reference implements the explicit wall-time path and labels it `basis: wall`; native performance-counter correlation remains an adapter task, not an assumption. A backward wall-clock change is out-of-order; impossible forward acquisition times are rejected. [M5,M6]
- **Web timestamps are their own domain.** DOM high-resolution event timing is distinct from device boot time. The browser profile uses milliseconds and an explicit browser-origin anchor; no mixing with native epoch or Unix time. Secure context/permission/lifecycle states remain part of the capture contract. [W1,W2]
- **Frames remain explicit.** Converting g→m/s² or degrees→radians does not rotate axes, remove gravity, or establish a world frame. `ios-core-motion-device`, `android-sensor-device`, `windows-sensor-device`, and `web-device-motion-device` remain separate frame IDs. A world-frame estimator needs a tested mounting/orientation adapter.
- **AR pose is local and can change.** ARKit camera transform is relative to the AR session world origin. ARCore explicitly warns that environment adjustment can change its world coordinate space and recommends anchors for persistent positions. The implemented pose envelope preserves reference/anchor/frame identity and tracking quality, rejects lost tracking and invalid quaternion input, and explicitly says floor-plan registration is not provided. A native adapter must manage relocalization and reference epochs rather than treating a local metre value as an absolute plan coordinate. [A2,G4,W3]
- **Do not count correlated streams twice.** Calibrated/raw magnetic values share hardware; DeviceMotion may share raw accelerometer/gyro input; visual-inertial pose includes motion evidence. Correlation groups are conservative provenance tags, not a replacement for estimated covariance.

## Next implementations made concrete by this boundary

1. Wire this contract behind the existing capture recorder without removing raw logs. Expose actual permission, sensor availability, native app/build fingerprint, requested interval and observed delivery rate. An OS denied reading remains a recorded capability state.
2. Implement native clock-pair acquisition and its uncertainty, then feed this boundary. Until available, use native times for relative sensor synchronization and report JS arrival times separately; do not claim precise cross-clock latency.
3. Qualify standalone XYZ/gravity/sign conventions with stationary and known-axis rotation fixtures before the orientation estimator. These can first be deterministic mathematical fixtures; physical device qualification remains an explicit evidence tier.
4. Native adapters should independently probe AR support, depth support and optional radios, preserve AR session resets, and continue the manual/IMU route when absent. Camera/depth is optional augmentation; the contract does not require continuous scanning.
5. Add radio measurement adapters (RSSI/distance, identifier lifetime, responder status/accuracy) separately from availability. Unknown or moving transmitters need weak-evidence semantics; their mere detection is not a fixed anchor. Preserve permission and OS scan restrictions in that adapter.

No main application file, phone deployment, package dependency or native build was changed by this lane. Monorepo dependencies are absent in this isolated worktree, so the scoped zero-dependency tests are the runnable gate; the main `npm run verify` cannot run here without unrelated dependency installation.

## Primary sources

### Apple

- **A1:** [ARConfiguration.isSupported](https://developer.apple.com/documentation/arkit/arconfiguration/issupported) and [ARWorldTrackingConfiguration](https://developer.apple.com/documentation/arkit/arworldtrackingconfiguration).
- **A2:** [ARCamera.transform](https://developer.apple.com/documentation/arkit/arcamera/transform), [ARFrame.timestamp](https://developer.apple.com/documentation/arkit/arframe/timestamp).
- **A3:** [ARWorldTrackingConfiguration.sceneReconstruction](https://developer.apple.com/documentation/arkit/arworldtrackingconfiguration/scenereconstruction), explicitly requires support checking.
- **A4:** [CMLogItem.timestamp](https://developer.apple.com/documentation/coremotion/cmlogitem/timestamp), explicitly seconds since boot. [CMAltimeter](https://developer.apple.com/documentation/coremotion/cmaltimeter).

### Expo exact native source

All links pinned to inspected SDK57 commit; not inferred from package typings alone.

- **E1:** [iOS AccelerometerModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/AccelerometerModule.swift), [GyroscopeModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/GyroscopeModule.swift).
- **E2:** [Android AccelerometerModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/android/src/main/java/expo/modules/sensors/modules/AccelerometerModule.kt), [GyroscopeModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/android/src/main/java/expo/modules/sensors/modules/GyroscopeModule.kt).
- **E3:** [iOS MagnetometerModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/MagnetometerModule.swift), [MagnetometerUncalibratedModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/MagnetometerUncalibratedModule.swift).
- **E4:** [iOS BarometerModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/BarometerModule.swift), [Android BarometerModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/android/src/main/java/expo/modules/sensors/modules/BarometerModule.kt).
- **E5:** [iOS DeviceMotionModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/ios/DeviceMotionModule.swift), [Android DeviceMotionModule](https://github.com/expo/expo/blob/396da4641605bb19c1e6b3efff1cafaab8890a29/packages/expo-sensors/android/src/main/java/expo/modules/sensors/modules/DeviceMotionModule.kt).
- **E6:** [Expo development-build introduction](https://github.com/expo/expo/blob/4c90d637e418d1b397eb18d544924341fa877582/docs/pages/develop/development-builds/introduction.mdx), [react-native-ble-plx Expo limitation](https://github.com/dotintent/react-native-ble-plx/blob/92a496d60f81642d2f45cecfc44f47a62904a86d/README.md).

### Android / Google

- **G1:** [SensorEvent](https://developer.android.com/reference/android/hardware/SensorEvent) (timestamp, units/frames) and [sensor overview](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview).
- **G2:** [Enable ARCore](https://developers.google.com/ar/develop/java/enable-arcore): Optional vs Required, runtime/installation/camera checks.
- **G3:** [ARCore Depth](https://developers.google.com/ar/develop/java/depth/developer-guide): independent support, disabled-by-default depth and no mandatory ToF.
- **G4:** [ARCore Pose](https://developers.google.com/ar/reference/java/com/google/ar/core/Pose) and [Camera](https://developers.google.com/ar/reference/java/com/google/ar/core/Camera), local pose and tracking semantics.
- **G5:** [Wi-Fi RTT](https://developer.android.com/develop/connectivity/wifi/wifi-rtt): feature, permission and responder requirements. RTT ranging does not require association to the responding AP.

### Microsoft

- **M1:** [Accelerometer.GetDefault](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.accelerometer.getdefault?view=winrt-26100): nullable physical availability.
- **M2:** [AccelerometerReading](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.accelerometerreading?view=winrt-26100): g units.
- **M3:** [GyrometerReading](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.gyrometerreading?view=winrt-26100): degrees per second.
- **M4:** [MagnetometerReading](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.magnetometerreading?view=winrt-26100), [BarometerReading](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.barometerreading?view=winrt-26100).
- **M5:** [AccelerometerReading.Timestamp](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.accelerometerreading.timestamp?view=winrt-26100): DateTimeOffset.
- **M6:** [AccelerometerReading.PerformanceCount](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.accelerometerreading.performancecount?view=winrt-26100): nullable TimeSpan for synchronized readings.

### Web / ChromeOS

- **W1:** W3C [Device Orientation and Motion](https://www.w3.org/TR/orientation-event/): acceleration, gravity, rotation-rate axes/units, permission and secure context.
- **W2:** W3C [Generic Sensor](https://www.w3.org/TR/generic-sensor/): timing, permissions, lifecycle and feature exposure.
- **W3:** W3C [WebXR Device API](https://www.w3.org/TR/webxr/): local reference spaces/session and poses.
- **W4:** Chrome [Web Bluetooth](https://developer.chrome.com/docs/capabilities/bluetooth): user-selected/authorized devices and limited platform availability, not arbitrary building BLE enumeration.
- **C1:** Chrome [Android apps on ChromeOS](https://developer.chrome.com/docs/android/).
