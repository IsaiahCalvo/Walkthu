# Startup IMU admission

This generic variant may start a retained IMU window after explicitly unadmitted
startup history. It does not certify lossless sensor acquisition. The original
659 runtime and canonical native-worker-vio synchronizer remain unchanged.

The RN controller records the last valid startup batch only after the current
profile has been reconstructed, while the Worker is still initializing. The input
adapter and mirror independently validate its raw cumulative decimal counters,
session/registration, monotonically increasing source clocks, receipts and global
observation ordinals. Global ordinal gaps are unknown: camera and auxiliary
callbacks legitimately share that counter. Startup source rows are not queued or
submitted to either ABI. Counter rollback, unknown/missing metadata, saturation at
Long.MAX_VALUE, malformed values or scope/order failure invalidate the witness
permanently; later valid history cannot replace an invalid witness.

The first retained batch must be fully valid, have exactly the witnessed raw
counters, and follow the witnessed source/receipt/ordinal boundaries. Its internal
per-kind gaps remain at most 20 ms. No gap is inferred across the deliberately
unretained history cut. Without any startup witness, only the existing exact-zero
first-window path is admitted. Conflicting history never falls back to zero.
After retention, every counter change, including rollback, remains fatal. There
is no subtraction, counter reset, later rebase, source timestamp rewrite or
provider revival. Raw128/derived64, camera250ms, IMU20ms, first-later10ms and all
solver/support/geometry gates remain intact.

## Wire and ownership

`imuStartupWitness` on each `native-worker-frame/v1` packet is null or the exact
last RN witness. Its exact fields are `protocol`, `authority`, `profileBinding`,
`observedBatches`, `counters`, `lastOrdinal`, `lastReceiptNs`, `lastSourceNs`.
The authority is
`RN-observed-unadmitted-history/current-profile-not-native-attestation`.
`profileBinding` is the exact JSON serialization of the owned immutable current
profile, including model files, declared clocks, world/session, camera scope,
registration and full restart key. This is a source equality binding, not a hash
attestation or an acquisition-clock mapping.

`imuStartupOwner` is the actual fulfilled generic software context. RN input and
mirror bind it once from their current Worker port before ready. The Worker binds
its own independently created context; a nonnull startup witness must carry that
same current owner before any retained ingest or ABI work. The Worker imports
history once at packet sequence zero and verifies subsequent witness equality.
No caller packet can replace the current software owner.

`backend.imuLossAdmission` and controller source evidence `imuLossAdmission`
carry the independently compared immutable admission. Fields are `protocol`,
`authority`, `profileBinding`, `runtimeOwner`, `rawCounterBaseline`,
`startupWitness`, `historicalLossUnknown:true`, `losslessNativeAcquisition:null`.
The protocol is `native-imu-retained-window-admission/v1`. RN input, mirror and
Worker derive and compare this evidence before completed consumption/candidate
publication. Every retained batch is independently checked for source/receipt
and ordinal order, and per-kind gaps. The native transport ACK still means only
bounded local ownership; backend consumption has its separate actual watermark.

The controller snapshot exposes `imuLossAdmission` and
`startupImuWitnessState:{retained,invalid,observedBatches}`. It retains the original
startup frame/IMU unknown counters. This evidence concerns owned software
history/current profile, never native HAL attestation, physical calibration,
physical uncertainty, walking direction or metric accuracy.

## Verification scope

The source derivation records every isolated admission insertion and reverses the
original bodies byte-exactly. A regression using the actual failed run's 62/36
counter values, with explicitly authored clocks/rows, first failed at the old
`native-imu-loss-reset-required` guard. Current focused checks cover that positive
cut and independent owner/model/witness/counter mismatches, invalid latest-history
fallback, saturation, post-retention increase/rollback/missing fields, per-kind
clock/receipt/ordinal failures, legitimate global ordinal gaps, raw128/derived64,
retirement and bounded ownership. These are software controls, not execution of
Android, the real backend modules or the real-time browser schedule.
