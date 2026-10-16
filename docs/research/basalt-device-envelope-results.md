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

## Actual replay and remaining limitations

The frozen three-case replay ran once as `6e671ee468f649acbe015fef7ada1140`.
All three original native processes exited 0 in 41.033 seconds combined, within
240 seconds total and 100 seconds per case. The fresh receipt is complete with
execution integrity true. No candidate processes remained after the attempt;
no replay, threshold change or result-selected prefix followed. [Replay evidence][replay]
contains the exact argv, source/binary/config identities, consumed-clock audits
and unmodified aggregate scorer results. Its SHA256 is
`edf82e396c00011f010ea2e0a34436c34476095631d70a2d63e851a9924ff024`.

All cases decoded the same 941 source images, selected causally from 2,821 camera
queries. Their 282,929,638 source-image bytes were hashed before and after the
experiment; selected image identities, camera indices, runtime/configuration and
retained IMU CSVs remained unchanged. All cases emitted the same 941 target
queries and 941 finite states. **Each had zero diagnostic-supported poses and
zero native-qualified positions.** There are zero jointly supported queries, so
translation, rotation and rate-effect accuracy remain unknown. Finite estimator
states alone do not establish a usable tracking pipeline.

| Frozen IMU input | Retained / dropped samples | Actual retained rate | Largest retained gap | Outputs over 20 ms consumed-gap gate | Outputs over 10 ms lookahead gate |
| --- | ---: | ---: | ---: | ---: | ---: |
| All nominal 200 Hz source rows | 28,122 / 0 | 199.3684 Hz | 5.036 ms | 0 / 941 | 0 / 941 |
| Causal minimum 10 ms retention | 14,061 / 14,061 | 99.6842 Hz | 10.052 ms | 0 / 941 | 5 / 941 |
| Causal minimum 50 ms retention | 2,813 / 25,309 | 19.9368 Hz | 50.179 ms | 941 / 941 | 743 / 941 |

The 100 Hz-labelled case demonstrates why nominal rate cannot stand in for actual
source support: five consumed lookaheads exceeded the unchanged 10 ms bound;
the maximum was 10.026913 ms. The original loss latch consequently marks 925
outputs lost. At approximately 20 Hz every output violates the 20 ms maximum
gap contract, and the maximum consumed lookahead is 50.077474 ms. Its first
origin is temporally invalid, so no later origin was borrowed for scoring.
Consumed watermarks always identify actual retained source samples; none were
retimestamped to a camera target. All malformed/output-contract counts were zero.
These timing failures are preserved as current-pipeline limitations. An independent
stdlib audit performed 2,923 checks in 1.313 seconds, reconstructing retained
source bytes/indices, causal decisions, every cumulative consumed gap and the
saved support/diagnostic counts. It did not import the estimator/scorer, refit
truth or rerun a candidate. All checks passed; its [aggregate proof][postaudit]
keeps raw rows external.

A separate [post-execution diagnostic][diagnosis], with no scoring or candidate
change, explains why this comparison cannot isolate a rate-induced accuracy loss:
the unchanged grid-40 low-resolution frontend produced only 7–19 current unique
IDs and 0–16 shared IDs per query in every case, below the required 30. All 941
baseline queries fail both feature-count gates despite passing the temporal
bounds. No query had invalid source pixels or insufficient bounding-box area.
Thus raising IMU cadence alone does not resolve the existing visual support
bottleneck; relaxing the gates here would obscure that failure.

Only after all three new candidate processes exited did this lane open the
16,541-pose public reference. The independent scorer retained the frozen
first-emitted-origin-only and nearest-past-within-20-ms rules; no endpoint, scale,
global trajectory, interpolated or future-truth fit was used. No metric errors
are published because the supported denominator is zero. Raw images, IMU rows,
retention index/time lists, reference rows, emitted poses and logs remain external.
[External artifact identities][artifacts] preserve hashes and sizes only. The
fresh receipt measured 8,816,537 derived bytes before final manifest/receipt
publication; the completed external artifact inventory contains 22 files and
8,934,032 bytes, within the frozen disk/file bounds.

This does not reproduce a lower-rate hardware sensor's filtering, noise or
aliasing. The observed lab cadence is still a requested configuration, not a
hardware ceiling. Unknown phone K/extrinsics/acquisition timing, actual native
build, physical up and real carry remain unqualified throughout this calibrated
public-source experiment. The experiment does not establish phone runtime
performance or successful native capture at a higher requested rate.

The next executable task is a separately frozen crossing of the already
independently studied low-resolution frontend/feature-support lane with exact
IMU support checks: select a configuration before replay, preserve these grid-40
failures, keep the 20 ms / 10 ms bounds unchanged, and score only jointly supported
queries. For a live Go source, use a source-reviewed higher-rate request as an
optional diagnostic and verify delivered native timestamps/build identity before
qualifying it; no new owner walk is required to advance the public replay lane.

[sources]: ../../experiments/basalt-device-envelope/results/primary-source-identities.json
[cadence]: ../../experiments/basalt-device-envelope/results/cadence-source-audit.json
[protocol]: ../../experiments/basalt-device-envelope/protocol.md
[replay]: ../../experiments/basalt-device-envelope/results/replay.json
[diagnosis]: ../../experiments/basalt-device-envelope/results/post-execution-diagnosis.json
[artifacts]: ../../experiments/basalt-device-envelope/results/external-artifact-identities.json
[apple]: https://developer.apple.com/documentation/coremotion/cmmotionmanager/accelerometerupdateinterval
[android]: https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview
[postaudit]: ../../experiments/basalt-device-envelope/results/independent-postrun-audit.json
