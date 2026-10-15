# Indoor tracking: device and application capabilities

Research for KAL-505. Source audit authored October 14, 2026 (America/New_York). No devices were measured, applications built, or accuracy established. This is an initial decision aid, not a supported-device declaration.

## Decision supported by this audit

**Recommendation:** Keep a common tracking model, but use capability tiers rather than promising equivalent tracking on every mobile device. Investigate native iOS/Android sensor capture alongside a foreground browser prototype before deciding distribution. Treat Surface as a separate qualification target. Native Windows sensor APIs exist, but Walkthru's existing mobile package targets Expo/React Native iOS and Android; its dependencies do not establish a Windows implementation. [S1, S2, R1]

The strongest immediate constraints are:

- A device can have useful accelerometer/gyro sensors without a published barometer. Microsoft lists IMU/compass sensors for Surface Pro 11; Samsung lists those for Galaxy Tab S10 Ultra; neither published list includes a barometer. Apple lists barometers for the iPhone 16 and iPad Air M3. **Absence from a specification list is not runtime proof of absence.** Do not make automatic floor detection depend on pressure being available everywhere. [S3–S6]
- A browser's motion interface does not promise the same sensors, timestamps, sampling control, or lifecycle as a native API. Browser specs gate motion delivery to visible documents; Chrome documents visibility restrictions for Generic Sensor. Installing a PWA does not provide an exemption in those specifications. [S7–S9]
- Orientation measures the **device's** attitude or magnetic heading. **Inference:** when someone rotates a tablet to write, walks sideways, or holds it at an angle, device heading cannot be assumed to equal their direction of travel. Native access improves observability; it does not establish useful indoor position accuracy. [S7, S10, S11]

No option here requires customer Wi-Fi, beacons, external nodes, or continuous camera scanning. Software reference points on a plan remain a candidate correction mechanism; their placement accuracy and whether the user is physically there must be validated separately.

## Evidence labels and boundaries

**API-confirmed** means the platform owner's documentation defines a feature. **Published hardware** means a named manufacturer's model specification lists a sensor. **Inference/recommendation** is our interpretation, not an API guarantee. **Measure** marks behavior that needs a real build and device test. Broad OS availability does not imply sensor availability, permission, browser implementation, or reliable pedestrian tracking. Android explicitly requires discovery of individual sensors; Apple exposes separate availability checks for pedometer and altitude features; Windows `Accelerometer.GetDefault()` can return null. [S10–S13]

## Named hardware samples

These are qualification candidates, not an exhaustive inventory or a claim about every member of a product family.

| Named model and first-party source | Published inertial/heading hardware | Published pressure hardware | Consequence (inference) |
| --- | --- | --- | --- |
| iPhone 16 [S3] | High-g accelerometer, high dynamic range gyro; digital compass under Location | Barometer | Candidate for IMU + pressure trials; actual pedometer/floor APIs still require runtime availability checks. |
| iPad Air 13-inch M3 [S4] | Accelerometer, three-axis gyro; digital compass under Location, on all models | Barometer | Wi-Fi-only is not excluded from the listed inertial/pressure sensors. Do not infer the iPad's step-counting performance from iPhone results. |
| Samsung Galaxy S25 series, first-party launch specification [S5] | Accelerometer, gyro, geomagnetic sensor | Barometer | A pressure-capable Android phone candidate. Record the exact tested SKU and OS rather than generalizing to all Android phones. |
| Samsung Galaxy Tab S10 Ultra Wi-Fi, SM-X920 [S6] | Accelerometer, gyro, geomagnetic sensor | Not in published sensor list | Pressure availability remains unconfirmed until runtime inspection; plan a tier that works without it. |
| Surface Pro 11th Edition, Snapdragon X, consumer/commercial published specifications [S2] | Accelerometer, gyro, magnetometer | Not in published sensor list | Qualify Windows capture and no-pressure floor transitions independently. This list does not establish a pedometer sensor. |

“Digital compass” is the manufacturer's term, not proof of an app-accessible raw magnetometer stream. Likewise, the presence of a barometer is not proof that a particular browser can read it. [S3, S4, S7–S9]

## Application access matrix

Cells describe documented paths and their limits. All paths need real-device capability discovery and permission/error handling.

| Capability | iPhone / iPad native | Android native, phones / tablets | Windows native, including Surface | Browser / PWA |
| --- | --- | --- | --- | --- |
| Acceleration, gyro, fused attitude | Core Motion `CMMotionManager`; raw accelerometer, gyro and device-motion update paths. [S10] | `SensorManager`: accelerometer, gyro, linear acceleration, gravity, rotation vectors where provided. [S11, S12] | `Windows.Devices.Sensors` includes accelerometer, gyrometer and orientation APIs; missing devices must be handled. [S1, S13] | Device Motion provides acceleration and rotation rate; Device Orientation provides relative/absolute attitude, with null values possible. Chrome documents Generic Sensor alternatives. Implementation must be probed per browser. [S7, S8] |
| Magnetic heading | Magnetometer/device-motion reference-frame paths are documented. Confirm reference frame and accuracy before using it. [S10] | Geomagnetic/rotation-vector paths; Earth's reference axes are documented. Device-frame orientation is not a walking-direction measurement. [S11] | Compass returns heading relative to magnetic north; orientation is a separate API. [S1] | Absolute orientation needs relevant sensor permissions; relative orientation does not establish north. Do not treat every `alpha` value as a usable compass. [S7] |
| Steps / walking distance | `CMPedometer`: live/historical steps; distance, floor count, cadence and pace have separate availability checks. [S14] | Step counter/detector sensors are optional; Android 10+ requires `ACTIVITY_RECOGNITION`. Counter latency can reach 10 seconds; detector latency is expected below 2 seconds. [S11] | Pedometer is an API in the sensor namespace; its presence in Windows does not prove it exists on a particular Surface. [S1] | No step API is provided by the motion/orientation interfaces audited here. Expo's pedometer support is Android/iOS, not web. A web implementation would need an estimator or a different integration, with its own evidence. [S7, S15] |
| Pressure / relative altitude | `CMAltimeter`: relative/absolute altitude have separate availability checks. Core Motion describes barometric altitude data. [S16] | `TYPE_PRESSURE` is optional and must be discovered. Its availability is not guaranteed by Android API level. [S12] | Barometer interface exists; Surface model's published list above does not establish this hardware. [S1, S2] | No pressure/relative-altitude member is provided by the motion/orientation APIs audited here. Expo's barometer support is Android/iOS. Geolocation altitude must not be silently substituted for barometric change. [S7, S17] |
| Sample control / time | Requested intervals are hardware-capped. Apple says use delivered sample timestamps to determine the true interval. Core Motion timestamps are seconds since boot. [S18, S19] | Requested delay is a hint rather than a delivery guarantee; discover sensor limits. For apps targeting Android 12+, the documented limit is 200 Hz for relevant motion sampling unless high-rate permission is declared. Events carry nanosecond timestamps on the `elapsedRealtimeNanos` time base. [S12, S20] | `MinimumReportInterval` and `ReportInterval` expose per-sensor timing controls; no single rate can be promised for all Surface hardware. [S13] | Legacy Device Motion reports an interval rather than offering a guaranteed app-selected rate. Generic Sensor supports requested frequency/timestamps; Chromium's design caps sampling at 60 Hz for security. Use measured timestamps and record gaps. [S7–S9] |
| Permission / configuration | Add purpose-specific motion privacy description for APIs such as `CMPedometer`; Apple documents a crash when required `NSMotionUsageDescription` is omitted. Camera/microphone permissions are separate in the current app. [S21, R2] | Activity recognition permission for steps; high-rate permission if needed. These differ from existing camera/microphone permissions. [S11, S12, R2] | Check requirements of each selected sensor API and package model. This audit has not qualified a Windows app manifest. [S1, S13] | Secure context, permissions policy and consent apply. Safari introduced explicit `requestPermission()` for motion/orientation; call it from an appropriate user gesture and handle denial. Feature detection must distinguish missing API, blocked access and missing hardware. [S7, S8, S22] |
| Background / lock screen | Generic iOS background tasks are time-limited; suspension prevents arbitrary app work. Historic pedometer data is distinct from an uninterrupted IMU trajectory. Expo says pedometer live updates stop in background. Existing background audio configuration is not proof of sensor delivery. [S14, S15, S23, R2] | Android 9+ restricts sensor events in background apps; official guidance calls for foreground collection or an appropriate foreground service. Expo's JS pedometer background delivery remains limited. Validate actual service/module behavior. [S12, S15] | Depends on application model. Microsoft's UWP `DeviceUseTrigger` desktop path is time/resource constrained (including a 10-minute wall-clock limit); it is not a blanket solution for a full walkthrough. A desktop app's sleep/lock behavior needs separate design and tests. [S24] | Visible-document restrictions are an explicit barrier to reliable capture across backgrounding/lock. A service worker/PWA label does not grant the audited window sensor APIs background continuity. [S7, S8] |

For iOS/Android browsers, the shared standards describe potential interfaces; they do not establish universal browser support. Safari's permission path and Chrome's Generic Sensor path are confirmed vendor documentation. **Measure:** the exact Safari/Chrome/Firefox/Edge versions selected for support, including default/managed enterprise settings. This audit makes no blanket assertion about third-party browser engines on iOS or current support for every Generic Sensor subclass. [S7–S9, S22]

## Concurrent capture, offline operation, and natural carry

**API-confirmed:** Expo offers sensor modules independently of camera/audio modules; the repository already has camera capture and persistent master-audio capture. Expo's sensor list includes iOS/Android barometer, magnetometer and pedometer, and motion APIs with web support; it does not list Windows. [S17, R1–R4]

**Inference:** sampling non-camera sensors can be investigated while recording audio and taking photos, without requiring AR camera tracking. This is not a verified concurrency guarantee. **Measure:** audio gaps, sensor loss, capture latency, OS interruptions, Bluetooth/headset changes, camera transitions, thermal load, screen lock and battery over a representative visit. The existing muted-video path reduces competition for the microphone, but no combined tracking stress test exists in this audit. [R2–R4]

**Inference:** local sensor observation and local estimation can be designed to work without a network; the existing mobile SQLite/outbox and audio files provide integration points. This does not mean all current screens or future models/maps are offline-ready. Cache the required floor-plan assets and any inference model; append sensor batches locally, preserve monotonic timestamps plus an audio-clock mapping, and upload later. Browser offline storage/cache behavior remains a separate implementation and eviction investigation. [R4–R6, S18–S20]

**Measure:** actual note-taking carry is a mandatory test condition. Test portrait/landscape changes, writing while walking, holding the tablet flat or vertically, arm movements, pockets/bags for phones, standing still and elevators. Do not train or validate only with a phone rigidly pointing down a corridor. Device-frame sensor definitions explain why this matters, but none of the inspected platform docs establishes walking-direction or location accuracy under those conditions. [S7, S10, S11]

## Grounded integration choices

The inspected repository has Next.js 16 / React 19 web and Expo 55 / React Native 0.83 mobile packages. Mobile includes camera/audio, SQLite and filesystem modules; `expo-sensors` is not in its package dependencies. The mobile app configuration targets iOS/Android and contains camera/microphone and background-audio configuration, but no `expo-sensors` plugin or motion purpose string. These are observations of the checked-out source, not the proposed annotation model. [R1, R2]

| Option | Concrete first investigation | Cost / limitation (inference) |
| --- | --- | --- |
| Foreground web capability probe | Add an isolated sensor diagnostic screen to the existing web app in a later implementation ticket: granted/denied/missing, non-null readings, actual intervals, orientation reference, visibility gaps, recording overlap. | Lowest integration surface for Surface and broad mobile access, but strongest sensor/lifecycle constraints. It cannot establish native pressure/steps parity. [R1, S7–S9] |
| Expo native capture on iOS/Android | Evaluate a version-matched `expo-sensors` integration, permissions, local raw logs and replay; verify whether JS delivery preserves the timing/frequency needed. | Reuses the mobile stack and exposes pressure/step APIs when available. If logging must survive JS stalls or background transitions, assess a native batching/module path separately. [R1, S15, S17–S20] |
| Windows capture adapter | Small Windows-native hardware probe using `Windows.Devices.Sensors`, before selecting a production UI/framework. | Additional platform work: the existing Expo mobile package does not supply a proven Windows adapter. Verify Surface sensors and carry behavior before claiming parity or adopting a new framework. [R1, S1, S2] |

**Recommendation:** allow “view/edit/manual correction” on a broad device set while certifying automated tracking on individually tested capability tiers. An explicit correction must include the observation time and physical location being asserted. Merely opening an older sheet or editing its note must not reset calibration or the tracked physical floor. Current shared types contain `Floor`, page-relative `Node`, recording timestamps and audio ranges, but do not themselves supply a tracking session, independent physical-position state, sensor capability record or clock synchronization contract. This is a proposed separation, not an implemented architectural claim. [R5]

## Bounded next evidence

1. Inventory real candidate devices and probe actual sensors, permissions and sample timing. Include Surface Pro 11, a pressure-capable iPhone/iPad, an Android phone and an Android tablet with pressure unconfirmed.
2. Record identical routes with natural carry and concurrent audio/photos; compare native and browser on the same hardware. Preserve timestamps, dropouts and foreground/background transitions. Define acceptable error and correction frequency before scoring.
3. Exercise stairs and elevators across multiple floors with/without pressure. Ask for floor confirmation when observations cannot distinguish levels; do not manufacture a confident floor from an unavailable API.
4. Replay logs through candidate estimators; separately measure field accuracy, not just replay determinism. Include an edit to a previous floor while physically staying on the new one.

Open: acceptable accuracy/correction burden, required lock-screen/background behavior, which actual Surface/Android models matter, and whether native installation is acceptable. The API audit cannot settle those user decisions or promise that unaided inertial tracking reaches room accuracy.

## Sources

Primary sources were read through first-party pages/API data or Firecrawl retrieval. Published specs and living docs can change; references identify concrete models and APIs. `R` references are inspected repository files at the research branch's starting revision. No secondary claim is used as evidence of accuracy.

- **S1** Microsoft, [Windows sensor APIs and types](https://learn.microsoft.com/en-us/windows/uwp/devices-sensors/sensors) and [Windows.Devices.Sensors namespace](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors?view=winrt-26100).
- **S2** Microsoft, [Surface Pro 11 Snapdragon technical specifications, Sensors row](https://learn.microsoft.com/en-us/surface/tech-specs/surface-pro-snapdragon-tech-specs).
- **S3** Apple, [iPhone 16 technical specifications](https://support.apple.com/en-us/121029), Sensors and Location.
- **S4** Apple, [iPad Air 13-inch M3 technical specifications](https://support.apple.com/en-us/122242), Sensors and Location.
- **S5** Samsung, [Galaxy S25 series first-party launch specifications](https://www.samsung.com/hk_en/news/product/Samsung-Galaxy-S25-Series-Revolutionizing-Mobile-AI-Standard/), Sensor row.
- **S6** Samsung, [Galaxy Tab S10 Ultra Wi-Fi SM-X920 specifications](https://www.samsung.com/ca/business/tablets/galaxy-tab-s/galaxy-tab-s10-ultra-wi-fi-silver-1tb-sm-x920nzsixac/), Sensors.
- **S7** W3C, [Device Orientation and Motion](https://www.w3.org/TR/orientation-event/), coordinate systems, permissions, nullable attributes, interval and visibility algorithms. This is a specification, not a browser support table.
- **S8** Chrome, [Sensors for the web](https://developer.chrome.com/docs/capabilities/web-apis/generic-sensor), feature detection, sensor types, timestamps, permissions and suspended delivery.
- **S9** Chromium, [Generic Sensor design](https://www.chromium.org/developers/design-documents/generic-sensor/), frequency capping. A design limit is not a measured delivered rate.
- **S10** Apple, [CMMotionManager](https://developer.apple.com/documentation/coremotion/cmmotionmanager).
- **S11** Android, [Motion sensors](https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion).
- **S12** Android, [Sensors overview](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview), hardware discovery, rate limiting and background restrictions.
- **S13** Microsoft, [Accelerometer](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.accelerometer?view=winrt-26100), `GetDefault`, `MinimumReportInterval`, `ReportInterval`.
- **S14** Apple, [CMPedometer](https://developer.apple.com/documentation/coremotion/cmpedometer).
- **S15** Expo, [Pedometer](https://docs.expo.dev/versions/latest/sdk/pedometer/), supported platforms and background update limitation. Match the repo's Expo SDK before integration; latest docs are not a dependency lock.
- **S16** Apple, [CMAltimeter](https://developer.apple.com/documentation/coremotion/cmaltimeter) and [Core Motion](https://developer.apple.com/documentation/coremotion).
- **S17** Expo, [Sensors](https://docs.expo.dev/versions/latest/sdk/sensors/), platform support per sensor and config plugin.
- **S18** Apple, [accelerometerUpdateInterval](https://developer.apple.com/documentation/coremotion/cmmotionmanager/accelerometerupdateinterval).
- **S19** Apple, [CMLogItem.timestamp](https://developer.apple.com/documentation/coremotion/cmlogitem/timestamp).
- **S20** Android, [SensorEvent.timestamp](https://developer.android.com/reference/android/hardware/SensorEvent#timestamp).
- **S21** Apple, [NSMotionUsageDescription](https://developer.apple.com/documentation/bundleresources/information-property-list/nsmotionusagedescription), also checked through its first-party documentation JSON.
- **S22** WebKit, [New WebKit Features in Safari 13](https://webkit.org/blog/9674/new-webkit-features-in-safari-13/), motion/orientation consent. Historical introduction; runtime support must still be qualified on current devices.
- **S23** Apple, [Extending your app's background execution time](https://developer.apple.com/documentation/uikit/extending-your-app-s-background-execution-time).
- **S24** Microsoft, [Access sensors and devices from a background task](https://learn.microsoft.com/en-us/windows/uwp/launch-resume/access-sensors-and-devices-from-a-background-task), UWP-specific restrictions.
- **R1** [Web package](../../apps/web/package.json) and [mobile package](../../apps/mobile/package.json).
- **R2** [Mobile app configuration](../../apps/mobile/app.json).
- **R3** [CameraCapture](../../apps/mobile/src/features/capture/CameraCapture.tsx).
- **R4** [Master-audio persistence](../../apps/mobile/src/features/capture/masterAudioCapture.ts) and [local database](../../apps/mobile/src/storage/localDatabase.ts).
- **R5** [Current shared types](../../packages/shared/src/types.ts).
- **R6** [Mobile local files](../../apps/mobile/src/storage/walkthroughFiles.ts) and [sync coordinator](../../apps/mobile/src/sync/syncCoordinator.ts).
