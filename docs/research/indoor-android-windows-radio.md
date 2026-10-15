# Android and Windows radios for open indoor tracking

Primary-source audit, October 15, 2026 (America/New_York). Companion to the existing platform-capabilities audit. No physical device, AP, beacon or positioning algorithm was tested; no accuracy or compatibility result is established. No paid service, customer upload, account creation or purchase was used.

## Findings

**Existing Wi-Fi and Bluetooth can help without network credentials or pairing.** Android and Windows offer native nearby Wi-Fi AP identities/signal strengths and BLE advertisement signal strengths. Authentication/association is a separate operation. Thus opportunistic environmental observation need not require a customer password. This does not establish equivalent iPhone access; see the separate iOS audit. [A1–A6, W1–W5]

**Receiving signals does not immediately identify a room.** RSSI is received power, not geometric distance; an SSID is a name shared by potentially many APs, and BSSID identifies a radio/interface rather than its floor-plan coordinates. In an unknown building we have no prior relationship between a radio pattern and the drawing. We can investigate learning observations during the actual walkthrough, anchored by explicit “I am here” fixes, then use repeat-place matching and joint estimation. A first-ever visit cannot match an unrecorded fingerprint. These are proposed experiments, not a demonstrated solver. Microsoft explicitly warns against true distance from BLE RSSI because radios and environmental factors differ. [W4, O5]

Record all available streams together, with independent permission, availability, freshness and uncertainty. A stale or misleading radio match must be rejectable. Compare IMU alone, plus pressure, magnetic, Wi-Fi/BLE, and all sources on identical logs to establish whether each helps. Lack of radio permission must leave audio, notes and manual fixes usable.

## Android phones and tablets

| Source | Documented access | Limits |
| --- | --- | --- |
| Wi-Fi scan | `WifiManager.startScan()` / `getScanResults()` returns nearby AP BSSID, RSSI, frequency and timestamp; no association/password operation is part of this scan. [A1, A8] | Modern targets need runtime `ACCESS_FINE_LOCATION`, `CHANGE_WIFI_STATE` for initiating scans, `ACCESS_WIFI_STATE` for results, and device Location enabled. Android 13+ `NEARBY_WIFI_DEVICES` is **not** a substitute for fine location for these scan APIs. Do not use `neverForLocation` or cap fine location at SDK32 for navigation. [A1, A2] |
| Scan freshness | Android10+ can observe broadcasts from platform/other-app scans without initiating each scan. [A1] | Active cap: foreground app four scans/two minutes; all background apps combined one/30minutes. Cache reads are not new observations. Preserve each AP's elapsed-real-time timestamp and updated-status flag. Throttling developer override is not a production dependency. [A1, A8] |
| Wi-Fi RTT / FTM | Android9+ can measure range to compatible APs **without joining**. Android15 adds 802.11az NTB on compatible hardware. [A3] | Both device and AP need supported FTM/NTB. Check `FEATURE_WIFI_RTT` and `isAvailable()`. Location/Wi-Fi scanning settings must be on; foreground/foreground-service rules apply. Target33+ requires Nearby Wi-Fi permission; discovery scan APIs and deriving precise location still need their applicable location path. Do not copy `neverForLocation` examples into navigation. [A1–A3] |
| RTT coordinates | At least three ranges can support 2D multilateration. Platform guide's typical1–2m is **not** our result. Some APs provide LCI/LCR location via `ResponderLocation`. [A3] | Usually need AP coordinates. Supplied lat/lon/altitude still need registration to the drawing. One range is not a unique position; unknown AP coordinates can be an estimation problem, not a fact supplied by scanning. |
| BLE scan | `BluetoothLeScanner` hears advertising payloads and RSSI before any pairing/GATT connection. Active scan can retrieve extra scan-response payloads and still is not pairing. [A4–A6, A9] | Target31+ needs runtime `BLUETOOTH_SCAN`; official guidance also requires fine location when deriving physical location. Older versions use legacy Bluetooth/location permissions; Android10/11 background discovery can need background location. `neverForLocation` is inappropriate and can filter beacons. Request connect/advertise permissions only for operations actually used. [A4] |
| BLE background | Process-alive scanner or filtered `PendingIntent` scans can support background detection. [A6] | Not a promise of uninterrupted JS callbacks through lock, process death or vendor battery management. Guidance discourages periodic wake-and-scan loops. CompanionDeviceManager targets associated companions and has random-address/filter limitations, so is not a generic environmental scanner replacement. [A5,A6] |
| IMU/magnetic/pressure/steps | Native `SensorManager`, detailed in previous audit. [A7] | Phone/tablet class does not guarantee pressure, step or other sensors. Discover individually. Android9+ background sensor restrictions apply. Hardware/service/lifecycle must be measured on actual devices. |

Wi-Fi can scan without joining, but radio/settings/vendor behavior still need testing; do not assume apps can turn on Wi-Fi themselves. BLE/Wi-Fi and Bluetooth audio share spectrum. API availability is not proof of ideal cadence, battery or concurrency with recording/photos. Test them together.

## Windows and Surface

| Source | Native path | Limits |
| --- | --- | --- |
| Wi-Fi | WinRT `WiFiAdapter.ScanAsync`, available-network BSSID/RSSI; Win32 `WlanScan` / `WlanGetNetworkBssList`. No `ConnectAsync` or password is required to scan. [W1,W2,W6] | Current API docs require precise-location consent for BSSID access; denial causes WinRT denied/errors or Win32 `ERROR_ACCESS_DENIED`. Packaged app capability/model matters. WinRT ScanAsync is foreground; its docs explicitly say background tasks get access denied. Do not extrapolate this to every Win32 lifecycle path. [W1,W3] |
| BLE | `BluetoothLEAdvertisementWatcher` and `RawSignalStrengthInDBm`; listen without pairing. [W4,W5] | Packaged UWP declares `bluetooth` capability. Active scanning has greater power drain and is unavailable in background modes in Microsoft's guide. RSSI may be raw or filtered depending on configuration; log that distinction. |
| IMU/compass/pressure | `Windows.Devices.Sensors`; `Barometer.GetDefault()` returns null if absent. [W7] | SurfacePro11 published IMU/compass specification does not establish pressure. Test exact SKU/driver and sleep/lock. Current Expo iOS/Android app is not a proven Windows acquisition adapter. |

A browser/PWA on Surface does not gain these native APIs merely by installation. No public general-purpose Windows FTM API equivalent to Android's WifiRttManager was established here; leave capability unconfirmed rather than inventing parity.

## Free/open-source candidates

Heads/licenses checked October15,2026. Activity is a maintenance signal, not verification of our Expo/RN/toolchain compatibility. No integration/build was attempted.

| Project | License; latest inspected default-branch commit | Useful scope and missing pieces |
| --- | --- | --- |
| [WiFiAnalyzer](https://github.com/VREMSoftwareDevelopment/WiFiAnalyzer) | GPL-3.0; `7e2019d294d4ac40b70e770d9e2c55fdc1b18281`, Oct3,2026. [O1] | Actual Android AP scans/history/export app; README states no internet permission. Good acquisition reference; not positioning. Copying GPL code carries GPL obligations. |
| [Android Beacon Library](https://github.com/AltBeacon/android-beacon-library) | Apache-2.0; `aca69f9bc7f3526032e6e5fcc3593a3259c7d2d4`, Jan16,2026. [O2] | Beacon parsing/detection/ranging, custom parsers. Not a floor-plan location solver; model-derived distance is not ground truth. |
| [react-native-ble-plx](https://github.com/dotintent/react-native-ble-plx) | Apache-2.0; `92a496d60f81642d2f45cecfc44f47a62904a86d`, Mar9,2026. [O3] | BLE scanning/connection primitives. Explicitly cannot run in Expo Go; requires custom native build. README excludes beacon support, so beacon-specific formats may need separate AltBeacon/CoreLocation paths. |
| [react-native-wifi-reborn](https://github.com/JuanSeBestia/react-native-wifi-reborn) | ISC; `988214f078cf8e30c1fe0781be43dcc267a86217`, Jun25,2025. [O4] | Android scan/re-scan plus Wi-Fi management. iOS surface differs; not iOS scanning parity. Native module, not an Expo Go workaround. Current compatibility untested. |
| [irurueta-navigation-indoor](https://github.com/albertoirurueta/irurueta-navigation-indoor) | Apache-2.0; `22942bfbdf1c3c517f0a5059a78e6d859c3c81bb`, Jul26,2026. [O5] | Java21 estimators: fingerprints, robust lateration, radio-source estimation. Fingerprints need known-position observations; direct solving needs located sources; source estimation needs readings at known locations. Algorithms, not acquisition or a ready unsurveyed SLAM app. Android Java/toolchain compatibility needs review. |
| [Anyplace](https://github.com/dmsl/anyplace) | MIT; `7229551823757cc39174cc693947d9077e770bfb`, Aug6,2022. [O6] | Real open indoor mapping/navigation/server/client precedent, useful historical radiomap workflow. Default-branch inactivity means research reference, not maintained drop-in recommendation. |

Read linked README and root licenses plus repository/commit metadata. Code accuracy was not independently validated; inspect dependencies/assets before reuse. A JS update cannot add a missing native module to installed Expo Go. Rich Wi-Fi/BLE acquisition requires a suitable native client, a separate delivery question from QR/live updates. [O3,O4,E1]

## Additive optional access tiers

1. **Unknown building, no credentials:** capture available IMU/magnetic/pressure and permitted AP/BLE observations, supplied-page relationships and explicit current-location fixes. Learn during the actual visit, separating first-visit portions from revisits in evaluation. Page links provide topology/context, not AP calibration.
2. **Revisited places:** test magnetic/radio sequence matching and loop closure. Identical floors and AP signals through floors can cause false matches; preserve ambiguity and reject contradictions.
3. **Site information available:** optionally import trustworthy AP/beacon coordinates or label observations at explicit “I am here” points. Ordinary user equipment nodes may be remote/proposed; never treat node placement as current device location without an explicit assertion.
4. **Compatible existing ranging:** attempt FTM/NTB opportunistically. No new hardware required for base feature. Without AP coordinates, record ranges for research rather than show fake absolute position.
5. **Operator cooperation available:** optional network inventory/authenticated metadata adapters. Password alone supplies neither AP coordinates nor reliable RSSI distance.

Next radio experiment: one Android phone and one Surface, no network joined, logging permission/hardware states, fresh versus cached AP observations, BLE patterns, sensor availability and dropouts. Repeat connected and with audio/headset/photos/screen lock. Replay the same route with sensors added/removed to test actual benefit. No such devices were available here; the user's iPhone cannot establish Android/Surface behavior.

## Primary sources

- A1 Android [Wi-Fi scan](https://developer.android.com/develop/connectivity/wifi/wifi-scan), permissions, timestamps/cache, throttling; updated Oct1,2026.
- A2 Android [Nearby Wi-Fi permissions](https://developer.android.com/develop/connectivity/wifi/wifi-permissions), scan exceptions and location semantics.
- A3 Android [Wi-Fi RTT](https://developer.android.com/develop/connectivity/wifi/wifi-rtt), no association, FTM/NTB, feature checks, AP coordinates/LCI.
- A4 Android [Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions), physical-location use and filtered beacons.
- A5 Android [Find BLE devices](https://developer.android.com/develop/connectivity/bluetooth/ble/find-ble-devices), scans and battery guidance.
- A6 Android [BLE background](https://developer.android.com/develop/connectivity/bluetooth/ble/background), process lifetime, pending intent, companion limits.
- A7 Android [Sensors overview](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview).
- A8 Android [Wi-Fi ScanResult](https://developer.android.com/reference/android/net/wifi/ScanResult), RSSI/BSSID/timestamp fields.
- A9 Android [BLE ScanResult RSSI](https://developer.android.com/reference/android/bluetooth/le/ScanResult#getRssi()).
- W1 Microsoft [WiFiAdapter.ScanAsync](https://learn.microsoft.com/en-us/uwp/api/windows.devices.wifi.wifiadapter.scanasync?view=winrt-26100), foreground and current location consent requirement.
- W2 Microsoft [WiFiAvailableNetwork](https://learn.microsoft.com/en-us/uwp/api/windows.devices.wifi.wifiavailablenetwork?view=winrt-26100).
- W3 Microsoft [Wi-Fi/location changes](https://learn.microsoft.com/en-us/windows/win32/nativewifi/wi-fi-access-location-changes); rollout narrative remains, but W1 confirms current requirement.
- W4 Microsoft [BLE advertisements](https://learn.microsoft.com/en-us/windows/uwp/devices-sensors/ble-beacon), capability, watcher, active scan/background and RSSI-distance warning.
- W5 Microsoft [RawSignalStrengthInDBm](https://learn.microsoft.com/en-us/uwp/api/windows.devices.bluetooth.advertisement.bluetoothleadvertisementreceivedeventargs.rawsignalstrengthindbm?view=winrt-26100).
- W6 Microsoft [WlanGetNetworkBssList](https://learn.microsoft.com/en-us/windows/win32/api/wlanapi/nf-wlanapi-wlangetnetworkbsslist).
- W7 Microsoft [Barometer.GetDefault](https://learn.microsoft.com/en-us/uwp/api/windows.devices.sensors.barometer.getdefault?view=winrt-26100), null if absent.
- O1–O6 linked repositories above, cited commit README/root licenses and GitHub metadata.
- E1 Expo [Custom native code](https://docs.expo.dev/workflow/customizing/), fixed Expo Go runtime versus development builds; read through the [official MDX source](https://github.com/expo/expo/blob/main/docs/pages/workflow/customizing.mdx), because direct docs retrieval returned HTTP403.
