# Actual JSfeat device profiles feeding original Basalt

The unchanged actual JSfeat frontend now feeds the original compiled Basalt
backend at three practical dimensions through a bounded one-frame ACK stream.
All five fixed candidates completed, with all3,845 finite outputs and no missing,
unexpected, revised or invalid-clock outputs. This is software integration and
limited diagnostic support; native-qualified positions remain **0**.

The known TUM-VI room1 regression uses the first1,201 camera0 samples at original
source cadence (60.0027s,19.9991Hz,48.755–50.831ms intervals) for each nominal
profile. Controls use121 samples (6.0003s). The independent original scorer ran
only after all five candidates exited successfully.

| Input/control | Observed JS packets | Max current/shared IDs | Diagnostic support | Supported span | First loss ordinal | Supported translation RMSE |
|---|---:|---:|---:|---:|---:|---:|
|160×120 nominal|1,096/1,201|40/40|10/1,201|0.450s|171|0.01293m|
|320×240 nominal|1,122/1,201|79/76|156/1,201|7.750s|158|0.01517m|
|512×384 nominal|1,122/1,201|80/80|156/1,201|7.750s|158|0.01838m|
|320×240 empty|0/121|0/0|0/121|none|0|unavailable|
|320×240 frozen|0/121|0/0|0/121|none|1|unavailable|

Ordinals are zero-based.160×120 support covers161–170; the larger profiles cover
2–157. Every emission after first loss remains lost under the original latch.
The supported-error statistics describe those short subsets of a60s prefix,
not sustained accuracy.320×240 reaches the same supported span as512×384 in
this frozen regression; neither establishes continued tracking or phone speed.
The earlier low-rate whole-sequence result remains unchanged and is not a
controlled resolution comparison: both source cadence and prefix differ here.

The canonical JSfeat tracker and current-ID adapter are unchanged, including
max80 IDs and maxHeight480. An authored512×512 image explicitly returns unknown
with no observations/provenance; it is not a sixth public candidate. Python
holds one decoded source frame, transforms it to gray8 and sends a bounded
framed pipe message. The real JS frontend appends observations before ACK permits
the next decode. ACK is software ingestion, not sensor acquisition or backend
consumption. No raster staging is used.

Raw source nanoseconds remain exact decimal text/BigInt/native int64, independent
of synthetic receipt/presentation elapsed-ms envelopes and actual raw-popped
backend IMU watermark. Known dataset calibration uses independent x/y
pixel-center scaling: fx′=fx·w/512, fy′=fy·h/512,
cx′=(cx+.5)·w/512−.5, cy′=(cy+.5)·h/512−.5. The double-sphere tail and extrinsics
are unchanged. Exported calibrated IMU receives no second affine correction.
These are dataset calibration and synthetic replay plumbing, with zero native
or phone qualification.

The original30-current-ID,30-shared-ID,.05 bbox, clock/order/gap/consumption gates
and conservative loss latches remain unchanged. All five candidate processes
must exit before the exact original scorer opens truth. Alignment uses the first
emitted valid origin only, nearest-past reference within20ms, without trajectory,
scale, endpoint fit or later reanchoring. Every missing, failed, invalid and
unsupported denominator is retained. This known regression cannot establish
phone performance or justify threshold tuning.

The source checkpoint is9eeab75; freeze SHA256
`0f00ba7cc24c948ee47916fa5e6853336bfac002b17468a646854012a0afe76c`
verifies32 selected own/tool inputs plus207 original runtime leaves and clean
pinned source/header commits. Existing scientific Python passes11 authored
controls in9.287s; Node passes six in5.321s. One initial timeout-fixture startup
failure and its freeze are retained. The corrected fixture installs TERM-ignore
before writing readiness and verifies escalation after the leader exits. No
public inputs or native candidate were involved in those authored tests.

Independent pre-data review passes all selected hashes and authored controls at
the immutable source checkpoint. Its audit SHA256 is
`0af747b0ba063c9573f51a6252f5fda24c526ad47827f680ad430fc4a75b792d`.
The reviewer decoded no public profiles and ran no compiler or estimator.

The single wrapper-only compile passed in32.746s under the180s cap after the
incremental/OpenVINS queue release. Original backend source/archive/config and
all frozen inputs remained unchanged. The actual native selftest passed103
projection/identity/dimension/ID checks before public frames were processed.
Streaming preprocessing plus all five frontends used131.463s of their shared
240s cap; native selftest plus all candidates used19.706s of240s. This local
offline throughput includes decoding/IPC/frontend work and is not phone latency.
Total new external disk was13,068,264B; peak recorded IPC buffer was196,608B.
Every nominal frame and control frame received exactly one software-ingestion
ACK. Empty produced121 zero images; frozen produced120 repeated frames and no
observed packets. Both controls remained unsupported; frozen's first-origin
anchor does not constitute a supported metric result.

Run UUID is `d657dcb9edf04755a6c0dadb1ca093f7`. Binary SHA256 is
`611a2d29506bc13839d595b80f920f3876594c01efb55ab4d40164083b32d076`.
The whole attempt exited0; a post-exit owned-process scan found no children.
Scored outputs have zero contract violations,0–5.011ms raw-popped IMU lookahead
and5.036ms maximum consumed-IMU gap (controls5.027ms). Post-execution metadata
aggregation uses no pose/reference values and changes no eligibility or scores.

The caps remain: Each command reserves4s for whole owned
process-group cleanup inside its remaining inclusive phase budget. New disk is
capped at128MiB and each child regular file at32MiB. All images, coordinates,
feature/pose/reference rows, binaries and runtime logs stay external. TUM-VI
retains its reviewed CC BY4.0 attribution; upstream components retain their
licenses. There is no distributed native binary or app/phone release.

Independent final publication review is pending. The independent pre-data
clearance, actual child-exit receipts and source/hash verification stand; this
checkpoint does not claim an independent recomputation of residuals.
