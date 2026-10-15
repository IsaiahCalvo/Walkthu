# Device API measurement contract

Runnable, zero-dependency Node.js reference boundary for capability discovery and measurement normalization. This is implemented code with simulated tests, not a native sensor driver or a positioning result.

```sh
node --test experiments/device-api-contract/contract.test.cjs
node experiments/device-api-contract/demo.cjs
```

No install, network service, device, credential, subscription, or native build is needed to run those commands. Node 18+ is sufficient. The demo deliberately labels every input `simulated` and prints unavailable features and rejected observations alongside accepted SI samples.

## Integrating a collector

1. Call `assessCapabilities` with the actual API provider (`ios`, `android`, `windows`, `chromeos`), runtime (`native`, `expo-go`, `browser`), real availability probes, and the actual permission result **for each feature**. Permission states are `granted`, `denied`, `restricted`, `undetermined`, `not-required`. Use `not-required` only where the native API genuinely requires no permission. A device brand is never a hardware probe.
2. Create an explicit clock mapping using `createClock`. Its source anchor and session anchor must refer to the same sampled instant, with a measured uncertainty. An arbitrary callback-receipt time is not proof of this correlation. Core Motion seconds, Android nanoseconds, Windows wall time, and browser performance time are distinct domains. There is no automatic first-event clock fit in this code.
3. Create one normalizer per native clock/session. Pass a known profile, unique stable stream ID, native sample timestamp, clock ID, callback arrival time in session milliseconds, and the native reading. Preserve the complete original recording separately. `createNormalizer` rejects wrong platform/runtime/clock units, impossible/null values and unavailable/denied streams.
4. Persist every result. Only `accepted: true` observations are ordered inputs; rejection results can retain normalized samples for audit. A valid measurement is **not** a guarantee it is useful for localization. `limited` pose tracking stays explicit; `lost` pose tracking is rejected.
5. Transform device vectors into a common world frame only after an independently qualified axis/sign and attitude adapter. The contract converts units but intentionally preserves platform frame IDs, gravity inclusion and correlation groups. It cannot decide that a phone points in the walking direction.

For ChromeOS, `platform` names the measurement API provider: an Android app running on ChromeOS uses Android profiles, while the browser uses browser profiles. This is not an assertion that every Chromebook supports Android, ARCore or a physical sensor. Probe the actual runtime.

## Implemented interfaces

- `assessCapabilities`: explicit hardware/permission/runtime/lifecycle state. No false fallback from denial to an empty successful scan. Generic iOS Wi-Fi scanning, unsupported RTT routes, unsupported Expo Go native modules, and broad ambient BLE scans in the baseline browser are gated out. Authorized-device Web Bluetooth remains a separate capability requiring a real browser probe and user authorization.
- `createClock`: explicit seconds/milliseconds/nanoseconds/wall-time mapping. Subtracts nanosecond integer anchors **before** numeric conversion, preserving small differences at long device uptimes. Records original source time/unit, uncertainty and clock identity. Unsafe numeric nanoseconds are rejected; use decimal strings or BigInt.
- `createNormalizer`: SI vector/pressure profiles for Expo iOS/Android, Android native, Windows and web; local ARKit/ARCore/WebXR pose envelopes. Validates order independently per stream. No resampling, fabricated samples, inferred locations or automatic floor numbers.
- `splitExpoMotion`: retains each nested native timestamp; maps the exact SDK57 platform-specific rotation-rate fields; normalizes the SDK57 `interval` field; quarantines the Android derived gravity channel pending qualification.
- `intervalArgument`: system-controlled iOS pressure cadence; a narrowly qualified raw-magnetic workaround. **A JS package version is not a detected Expo Go native module version.** For the workaround, require a native-build fingerprint matching an observed ~1000× cadence error, and qualify the resulting cadence again. A new native build cannot reuse old cadence evidence.
- `sharedEvidenceGroups`: identifies hardware/fusion overlap so calibrated/raw magnetometers, standalone IMU and visual-inertial pose cannot become independent votes by accident. Group overlap is conservative metadata, not a fitted cross-covariance matrix.

Depth and radio features have capability gates here, not native ranging/image adapters. `wifi-rtt` ready means a probe reports the Android API/hardware/permission route exists; useful ranging additionally needs responsive compatible APs and known or learned anchor geometry. ARCore pose samples need frame identity because its world estimate can adjust. Pose reference/anchor epochs must be managed by the native adapter; these coordinates are never automatically registered to the PDF.

Read [the primary-source audit](../../docs/research/device-api-contract.md) for the device-family matrix, exact native inconsistencies and what remains unverified.
