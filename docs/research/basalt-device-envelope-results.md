# Configured cadence is not a phone hardware ceiling

The lab requested50ms updates. Its existing derived first-capture audit reports
49.793ms median native intervals, approximately20Hz. That is observed configured
cadence. It does not show that the iPhone, CoreMotion or Expo Go cannot provide a
higher rate. No app, QR, recorder, inbox or capacity setting changed in this lane.

## Primary native-source findings

Published `expo-sensors57.0.3` metadata identifies Git commit
`9e5319c0f821a27b7924841903abae50e2b41790`, distinct from the earlier SDK57 source
snapshot `396da4641605bb19c1e6b3efff1cafaab8890a29`. Fifteen free primary files,
406,650bytes total, were fetched within the frozen16-file/8MiB bounds. URLs,
observed source hashes and the MIT notice identity are preserved in
[primary identities][sources]; full third-party source/doc bodies remain external.
This source/version mapping is not an installed Expo Go binary fingerprint.

iOS AccelerometerModule, GyroscopeModule and DeviceMotionModule divide requested
milliseconds by1000 and set the corresponding CoreMotion update-interval property.
There is no20Hz clamp in those inspected setters. Apple's [interval documentation][apple]
says the property has hardware-dependent bounds and apps sensitive to cadence
must check delivered timestamps for the actual interval. Requesting5/10ms is an
available source API path, not evidence that this owner phone delivered200/100Hz.

Android's inspected path differs materially from a simple sampling-period setter:
`SensorProxy` forwards the requested integer milliseconds to `SensorSubscription`,
which throttles notifications using `System.currentTimeMillis()` and the strict
condition `elapsed > updateInterval`. Registration requests `SENSOR_DELAY_FASTEST`
before Android S, or when `HIGH_SAMPLING_RATE_SENSORS` appears in the package's
declared permissions; otherwise it requests `SENSOR_DELAY_NORMAL`. The module's
own manifest declares activity recognition, not that high-sampling permission.
The full installed Go manifest was not inspected and remains unknown; the module
manifest cannot prove whether Go has that permission. Changing a JS interval
does not itself change this native registration policy or an installed manifest.

Android's [primary documentation][android] describes NORMAL's200,000µs as a
suggested delay, subject to system/other-app behavior. It separately documents
the200Hz `registerListener` limit for affected sensors when targeting Android12+
without high-sampling permission, and notes microphone-privacy toggles can impose
rate limits even with that permission. Neither statement guarantees200Hz on an
actual Go build. Native sensor timestamps, the module's wall-clock throttle and
JS receipts are separate clocks/semantics; requested interval is not acquisition.

The inspected published and SDK57 snapshots have byte-identical iOS accelerometer,
Android SensorProxy and SensorSubscription files. This limited comparison does
not claim every file/build is identical. [Cadence source audit][cadence] records
requested configuration, observed derived cadence and unknown native build
separately. No hardware/runtime sensor test occurred here.

## Frozen causal envelope experiment

[The protocol][protocol] was committed as `c558ec4` before public sensor rows or
original replay results were opened. Implementation was frozen through `16f2c68`;
14 authored retention/orchestration tests passed in0.171s. The original public
owner completed all five cases before releasing data access. This lane reuses
its pinned original frontend/full estimator and acquired licensed room1 data.
No compiler, dataset download, source/config/gate tuning or new phone walk is needed.
Independent pre-data review reran14 authored tests in0.151s, verified207 frozen
runtime/source/config identities and all15 primary-source hashes, and exercised
two distinct fresh missing-freeze failures (exit1, zero data/native cases).

Three fixed full-sequence cases use identical causal<=8Hz160x120 monocamera
input: all original nominal200Hz IMU samples, causal minimum10ms retention, and
causal minimum50ms retention. Original rows/source nanoseconds are preserved;
retained indices/times stay external. The unchanged native loader applies the
same pixel transform/calibration; narrow staged roots contain no GT. Source20ms
maximum consumed-gap and10ms support-delay gates remain strict. Truth opens only
after all three new candidates exit, using original first-emitted-origin-only,
nearest-past<=20ms association with no scale/endpoint/trajectory fit.

Actual replay remains pending source review and the coordinated full-VIO CPU
lane release. No result is claimed from the authored tests. A later20Hz failure
will describe this current pipeline/configuration, not a hardware impossibility.
Row thinning also does not reproduce a lower-rate hardware sensor's filtering,
noise or aliasing. Unknown phone K/extrinsics/acquisition timing, native build, physical up and real
carry remain unqualified throughout this calibrated public-source comparison.

[sources]: ../../experiments/basalt-device-envelope/results/primary-source-identities.json
[cadence]: ../../experiments/basalt-device-envelope/results/cadence-source-audit.json
[protocol]: ../../experiments/basalt-device-envelope/protocol.md
[apple]: https://developer.apple.com/documentation/coremotion/cmmotionmanager/accelerometerupdateinterval
[android]: https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview
