# Actual persistent browser estimator

The real incremental Basalt estimator now executes through a persistent C ABI in
both Node and Chromium. Each module owns one engine; inputs are ingested one at
a time and each target pumps only after strict IMU lookahead. This does not rerun
a batch per target or replace numerical work with a JavaScript simulation.

Five fixed authored cases produce **545 finite states per runtime**. Node and
Chromium positions and orientations agree exactly (quaternions compared up to sign). Both agree with the actual native
incremental engine within **3.683814569336662e-12 authored metres**. Both prefix
and future-mutation comparisons are exact: 244 compared prefix pairs across the
two runtimes. Category, clock, target, frame, revision and support checks pass;
empty vision qualifies zero positions. All native-qualified counts remain zero.
These are ideal calibrated fixtures, not real-phone/building accuracy.

## Actual execution and failures

| Phase | Actual result |
| --- | --- |
| Thin ABI build + SDK/source checks | Exit 0, 110.818 s of persisted 300 s; no math objects rebuilt |
| New ABI compile / reactor link | 90.588 s / 0.824 s, exit 0 |
| First Node attempt | Preflight `fixture-role` failure; no worker, controls or cases ran |
| First repaired Node run | Five cases passed; historical separate source retained |
| First Chromium run | Three malformed controls passed; stereo hit the unchanged 30 s limit through per-event automation round trips |
| Final same-source Node | Exit 0; 545 outputs; supervisor 28.760 s |
| Final same-source Chromium | Exit 0; 545 outputs; supervisor 38.536 s |
| Post-candidate comparison | Exit 0, all fixed comparisons pass |

The existing empty-vision fixture labels its raw mode `empty`, although its
camera layout is stereo. The narrow compatibility repair preserves that raw
metadata and maps only the create command to stereo. The failed preflight is
retained. No numerical output was observed before that repair.

The browser transport repair moves the exact same causal command sequence into
the page controller. Future events stay outside the worker and estimator until
the preceding command, ACK, pump and immutable output copy finish. It removes
Playwright round trips without batching inputs. Both runtimes were rerun under
the same amended source. Algorithms, cases, calibration, confidence gates and
30/180-second limits remain unchanged; the first successful Node run is not
mixed into the final comparison. The failed browser's exact partial-emission
count was not retained and remains unknown, rather than zero. Later failures
save bounded partial outputs externally.

## Boundary and identities

The module is **4,388,298 bytes**, SHA-256
`07f3c7e6449bab73b6a11cd227564fe7cb3aadf5f0824a495950160d6ac08f1d`.
It has 19 function imports: 13 allowed WASI functions and six terminal C++
exception imports. Its seven exports are memory, `_initialize`, and five C ABI
functions; there is no `_start`. Initial memory is 64 MiB and linked maximum
512 MiB. Peak physical memory was not measured.

The unchanged pinned WASI shim and current client bundle is 74,600 bytes, SHA-256
`116d8405e5ff12190f1e58bc7fdf178e2eeae2dc8e35a14eb763308b111d193a`.
Calibration/config are bounded readonly files. No event/reference path is exposed
to the worker filesystem. Exact source/ingested/consumed/host nanoseconds cross
JavaScript as decimal strings. An output copies its owned state and never
relabels receipts as sensor acquisition. Geometry, source/world epoch, unknown
physical up and missing graph/solver health remain explicit.

Every final runtime observes 545 no-data waits and 1,090 duplicate ACKs without
extra emissions. The actual invalid gyro shape, invalid source-validity and
fractional feature ID controls fail closed. Exceptions retire the instance;
there is no fake C++ catch/unwind or subsequent free/destructor call.

Independent final review passes **365 checks** against actual source, binary,
SDK/link receipts and saved aggregate comparisons. It does not parse raw pose
rows, recompute residuals, instantiate the module or duplicate the replay.
Authored tests independently cover caller/host ownership and the specific
observed detached/TERM-ignoring process schedules. Supervisors exit 0, report
zero tracked active descendants and absent original groups. A final exact root
run/compiler command scan finds zero matches. Polling is not exhaustive proof
against every possible fast double-fork/reparent schedule.

## Physical integration boundary

The actual viewer currently has real camera feature observations and conditional
WebXR support, but no browser IMU capture. Camera intrinsics, extrinsics and
acquisition remain unknown; those fields cannot be replaced by benchmark values.
The next implementation is real user-initiated browser motion capture through
the existing panel and bounded local journal, while keeping event timestamps,
permissions, raw units and unavailable fields explicit. A live reactor create
still needs a defensible calibrated/time/axis input source or independently
qualified online calibration. No authored success authorizes a physical pose,
walking direction, floor, page registration or annotation relocation.

All code, notices, actual aggregate receipts and failures live under
`experiments/basalt-vio-reactor`. Module/object/bundle artifacts and all raw
feature/IMU/pose rows remain external. The stable phone lab/QR/inbox and production
are unchanged; no owner walk, paid build/service or customer upload was needed.
