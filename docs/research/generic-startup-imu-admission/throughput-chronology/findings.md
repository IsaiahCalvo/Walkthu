Both ordinary cases fail after their first actual frame. There is no second-frame
or steady-rate measurement. Within the same Worker clock realm, the160 case
spends154.9ms in process:69.3ms before the frontend span,17.6ms in the frontend,
2.7ms in camera ABI and27.1ms in pump. Its WebView realm spans180.5ms from validated
request to result-encoding begin; the outer measured processing is292.371ms.
The exact shared authored source-clock ACK is296.100ms after capture, followed by
a296.119ms published camera gap that trips the unchanged250ms guard.

The240 Worker process spans220.1ms:105.5ms before frontend,32.5ms frontend,
10.3ms camera ABI and30.2ms pump. WebView validation-to-encoding spans242.1ms;
outer processing is346.354ms and its ACK arrives356.963ms after source capture.
The first packet contains8raw batches/80samples and produces36derived IMU grid
points. Source reconstruction of the mirror's actual commit rules retains8raw
anchors/future records, then receives126more through the first retirement. The
last10-record batch would take its124retained records to134, exceeding128. This
is a source reconstruction from sealed actual metadata, not a logged live
occupancy counter. Neither ordinary case reports any post-cut counter delta or
retained per-kind gap over20ms.

The held case's Worker completes in215.9ms after RN has already retired on a
35.735311ms retained sensor gap. Its frontend alone accounts for73.1ms. The
Worker completion therefore remains unadmitted; there is no valid mirror commit,
no completed RN frame and no reached450ms hold. Generated source callbacks also
show that gap. Nothing resets or repairs this chronology.

The pre-frontend interval mixes bounded data/IMU validation, interpolation,
individual IMU ABI submissions and gray8 decode. The post-pump interval mixes
observer/quality checks and output copying. RN/controller preparation, bridge
transit, serialization and return are not individually timed; exact IMU ACK
receipt timestamps were not logged. Clock realms are never subtracted. Frontend
cold cost alone is not the dominant measured ordinary interval.

One concrete source cost is unnecessary: lossAdmission.commit copies/freezes and
JSON-encodes the same full immutable private baseline for every retained raw
batch, and the RN input/mirror equality check serializes that same full baseline
again for every batch. The prospective optimization owns each baseline once,
uses per-preview private transaction identity for validated tail commits, and
checks full independent per-layer equality once before caching stable identities.
Every source/counter/clock/order/lifecycle guard remains active. This is a source
optimization candidate, not measured recovery or proof the live budget will pass.
