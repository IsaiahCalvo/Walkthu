# Pre-data six-case OpenVINS runtime/scorer completion

This extends the original committed protocol without changing the six seeds,
normal covariance priors, thresholds, masks, source model or first401/final200
split. It is written before this lane opens any public image, sensor index or
reference row. Earlier native CMake attempts used only source configuration/masks
and compiler probes and failed before target compilation. Source/dependency
discovery failures do not authorize a new estimator or tuned default priors.

Freeze `stage.py`, `controls.py`, `metrics.py`, `replay.py`, their authored tests
and exact native build inputs in a separate replay-freeze receipt. Obtain a
read-only pre-data source review before `replay.py --execute`. Independently
reviewed native build clearance alone is insufficient. No benchmark file access
occurs on module import or in authored tests. No new dataset/download, customer
data, private recording, contact, paid service, AI or application/backend change.

## Actual native negative controls before benchmark access

After a genuine source-hashed target build passes six real option-parser smokes,
eight authored malformed inputs must return the actual driver's rejection2:
empty IMU, nonfinite IMU, reversed IMU, negative clock, beyond120s source epoch,
600-camera denominator, wrong supplied focal seed and unknown calibration mode.
All indexed images deliberately do not exist. These parser failures must occur
before estimator construction/image reading; they never stand in for an actual
estimator. Maximum10s total,2s per command,1MiB aggregate stdout/stderr per command,
fresh external control receipt with partial failures/timeouts retained. A failed
control blocks all public sensor/archive reads. No synthetic pose is provided to
OpenVINS, and `initialize_with_gt`/simulation APIs are never called.

## Narrow original input staging

Reuse only the existing verified TUM-VI room1 512_16 archive SHA256
20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f;
anonymous author CC BY4 provenance is already recorded by the public replay lane.
Verify the existing archive identity before sensors. No extraction or acquisition.
Read exactly first601 camera0 index rows and original corrected IMU prefix through
the first source sample strictly later than the last camera target. Retain every
source IMU cadence/sample, verbatim scalar text, original CSV row hash/source line
index, ordinal and exact19-digit nanosecond string. No correction, synthetic
sample, resampling, timestamp compression or device-frame rotation. Choose only
the minimum original first IMU/camera integer epoch; subtract it before converting
relative seconds. This subtraction does not establish a phone/session mapping.

Stage only601 image links plus camera/IMU TSV and provenance sidecars, with no
reference/calibration file or dataset-root argument passed to the candidate.
Each image is the original regular nonsymlink source512x512 uint16 PNG. Record
all601 byte hashes before candidates; repeated pixels do not prove unique native
captures. The unchanged driver divides each uint16 pixel by256, no resize/crop,
undistortion, exposure model or trueK preprocessing. Source official mask0 is a
fixed disclosed image-domain prior identical across all6 cases.

The stage has180s maximum,128MiB per source index,2MiB per original image,100,000 retained IMUs maximum,
128-character scalar text/filename limits and the driver's original120s relative
source epoch bound. These are parser/resource bounds, not invented physical
sensor ceilings or accuracy gates. Combined derived output reserve1GiB before
stage writes. Camera/IMU labels, body/unit/frame and common source acquisition
clock semantics remain author-reported conditional priors, never native-phone
qualification. Do not pass source ground truth even when it is in adjacent
original directories. Ground-truth paths are not searched until candidates exit.

## Six immutable candidate executions

Use the successfully built original binary/library hashes and current reviewed
seed directory hashes; all3 focal fractions(.25,.5,1) ×frozen/refine, exactly6
sequential fresh processes. Normal online suffix sensor adaptation remains on;
it is held out from reference-based selection, not from sensor input/adaptation.
No seventh control/trueK run, adaptive seed, restart or fitted initial pose.
Previous failed candidate execution wall remains charged to600s total across all
attempts,100s maximum per process. A timed-out/nonzero candidate is a result:
retain its explicit failed receipt, actual exit/deadline/signal/log/output hashes,
partial publications and full601/200 denominators. Do not retry it later.

Each new process reserves two128MiB files plus1MiB metadata against the combined
1GiB derivative cap before spawn. Parent pipe logging checks its cap before
writing; child RLIMIT_FSIZE enforces128MiB for direct output files. Fresh output
must not exist; no overwrite. Terminate/wait the fresh process group on failure
and require no original group before a reference stage. No GPU/model/plugin
download, native-phone build, upload or backend event publication. Logs/raw
images/IMU/feature/pose/coordinate series remain local outside Git/messages.

The driver ingests only through each camera's first later raw IMU bracket; its
source observer records actual raw numeric-use copies/interpolation endpoints
and static-initializer means separately from ingested count. A later bracket is
explicit source lookahead, not falsely called target-only acquisition causality.
Each output is a **driver post-feed publication**, not an upstream emitted-state
callback. Driver host publication/receipt, revision0 and source integer clocks
remain separate; no cross-device error bound or unknown intermediate filter
revision is inferred. Position is original IMU body in filter local world; it is
never the user's walking heading, plan position, floor or page registration.

## Post-candidate-only scoring

Only after all6 process receipts are final exited/failed with no original child
may the scorer search/read original reference CSV and publisher/source camera K.
Reference is nearest-past within20ms, no future/interpolated label. First finite
emitted pose owns the sole possible origin; if its source contract/reference
fails, do not anchor a later pose. Uninitialized warming statuses are not poses;
missing consumption while warming does not invent a state. Malformed source
identity/clock/revision fails the epoch even while warming. After the first pose,
finite/temporal failure latches unknown for that epoch. No trajectory, scale,
endpoint, best seed or hidden trueK image fit.

Every eligible row must match the exact source query index/epoch and relative
time, integer source/raw host clock strings, source ordered identity, revision0,
unique software IDs/valid pixels, actual consumed source in[target,target+10ms],
maximum observed consumed source gap<=20ms, host publication<=receipt, camera
gap<=250ms,30current/shared IDs and bbox>=.05. Source software IDs and mechanical
gates do not establish calibrated/physical accuracy or detect every wrong gravity
convention. Wrong/missing native/physical qualification flags never become true.

Retain all601 input queries and final200 suffix queries, failed/missing/scored/
unscorable counts, first pose/origin, support/loss, source lookahead and model
residuals. The fixed49-ray equidistant projection is actual same-family model
math, not pinhole substitution. The initially declared recovery requires median
fx/fy relative error<=5%,cx/cy error<=5px,fixed-ray per-query median discrepancy
<=2px and>=160/200 mechanically supported suffix queries with all200 model/pose
entries finite/projectable. No missing denominator reduction. Supported suffix
position/rotation/consecutive-step errors use the first origin only and no scale
fit. Raw mechanically plausible outputs and these conditional public diagnostics
remain separate from **0 native-qualified positions**, null physical carry,
heading, calibration, unknown acquisition bounds and no real ExpoGo validation.

## Pre-data independent review amendments

An authored counterexample omitted suffix query500 and duplicated600:601 rows
could previously supply200 model records and falsely satisfy recovery. Recovery
now requires unique complete601-query coverage, exactly200 unique finite and
projectable suffix models, no order/duplicate violations and no latched contract
loss. Explicit counters retain these failures; a duplicate cannot replace a
missing denominator. Focal/parameter/support thresholds remain unchanged. This
is an integrity fix before real data, not a fitted result or accuracy improvement.

All6 cases with601/200 denominators and explicit not-executed states are durably
created before preflight. Fsync/atomic replacement preserves a complete receipt.
Each actual candidate has durable launch intent BEFORE Popen and immediately
records its actual started/PID state. A prior unknown interrupted launch intent
or actually started candidate prevents a fresh batch, even if only a global
pending flag is later cleared. No additional/restarted seventh candidate.

The original audited pipe/process-group wrapper enforces control logs<=1MiB
BEFORE writes, without bulk capture. Controls apply stricter serial harness limits
and restore them afterward; no estimator setting changes. Their inclusive
per-command/batch times include cleanup/hashing, with explicit overruns failing.

Candidate execution reserves4s cleanup/hashing INSIDE each inclusive100s/global
600s allowance. Record actual inclusive child and batch wall plus within-budget
flags. An overrun is an explicit failure and cannot yield execution_integritytrue
even when the child exits0. Partial failed publications can remain post-exit
diagnostics, without being a completed candidate or native-qualified position.

Before staging can read a source prefix, durably set sensor_access_started=true
and sensors_opened=null; only successful completion sets sensors_opened=true.
Before launch intent, no_children_remaining becomes null, then false when an
actual PID is reported; only completed group cleanup may restore true. Interrupted
receipts must not falsely claim absent source access or absent children.
