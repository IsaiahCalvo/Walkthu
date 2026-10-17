# Retain the existing IMU buffer while transport ACK is pending

The actual continuous-camera replay failed because the native-style producer
discarded its accumulated IMU batch whenever the preceding publication still
awaited an ACK after25ms. Subsequent callbacks retried and discarded again.
In the failing retained windows, generated per-kind source gaps stayed below
14.165ms, but publication discarded17/23/19 records and introduced51–61ms holes.
See the sealed safe chronology under
`docs/research/native-camera-owned-mailbox/actual-realtime-v1`.

`RetainedImuBatch` now keeps the **same32 slots** while a publication is pending.
An atomic non-dropping ACK-window query distinguishes deferral from actual loss.
The next sensor callback after ACK can publish the retained batch. Real overflow
still increments the saturated loss counter; it is neither hidden nor repaired.
Even a full buffer can drain after ACK. Existing source timestamps, registration
IDs, ordinals, units,25ms/16-record dispatch thresholds and one-outstanding-token
policy remain. There is no added consumer queue, expiry, automatic ACK, stop-tail
delivery guarantee, or relaxation of downstream128raw/64derived/20ms bounds.
The native payload reports `imuTransportPolicy: retain-pending-32/v1` and
`pendingImuCapacity:32`. Old native builds remain distinguishable as unknown.

Actual cached Kotlin compilation plus81 existing contract and128 new production
buffer assertions PASS in58.092s; all18 input pins held and three owned groups
were absent. New assertions exercise a50ms delayed ACK, exact source-record
retention, stale ACK rejection, real overflow, full-buffer recovery, dispatch
thresholds, ownership isolation and copied deliveries. Independent source review
found no blocker. Exact plan/commands are in `jvm-plan.json`; actual receipts and
hashes are in `docs/research/native-retained-imu-source-review/actual-jvm-v1`.

These are authored JVM controls, not Android API, sensor acquisition, steady
estimator replay, phone performance or tracking accuracy. The current View API
compile, separately branded authored transport replay and whole application
checks remain required. Historical failing producer/replay inputs are preserved.
