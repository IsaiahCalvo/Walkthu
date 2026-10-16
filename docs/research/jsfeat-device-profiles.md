# Actual JSfeat device profiles feeding original Basalt

Execution is pending. This source-only checkpoint freezes five cases on the
already-known TUM-VI room1 regression: the first1,201 camera0 samples at source
cadence for160×120,320×240 and512×384 nominal inputs, plus the first121 samples
for320×240 empty and frozen-image controls. No new public profile pixels have
been decoded and no new native wrapper has been compiled at this checkpoint.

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

The one small wrapper-only compile is capped at180s, queued after incremental
VIO and OpenVINS. Streaming preprocessing plus all frontends share240s; native
selftests plus all candidates share240s. Each command reserves4s for whole owned
process-group cleanup inside its remaining inclusive phase budget. New disk is
capped at128MiB and each child regular file at32MiB. All images, coordinates,
feature/pose/reference rows, binaries and runtime logs stay external. TUM-VI
retains its reviewed CC BY4.0 attribution; upstream components retain their
licenses. There is no distributed native binary or app/phone release.
