# Later-view pending landmark geometry

Source prepared only. No tests, Node imports, images, dataset, reference or
tracking execution have run for this new module. The root two-view geometry
has its separate14-control qualification; that does not qualify these bytes.

`third-view.mjs` imports the existing MIT plain-data helpers and root
`triangulatePendingLandmarks` / `CANDIDATE_POLICY` directly. It uses the exact
same1px reprojection, proper-SO3 tolerance, positive pinhole depth and bounded
map-gauge policy. No vendor library, new estimator, worker transport, caller
seeded map position or accepted/verified flag is introduced.

## API and algebra

`prepareThirdViewCandidates({scope,pastReadOrdinal,birthReadOrdinal,pairs,
model,pastPose,birthPose})` calls the real root triangulator. It returns a deep
frozen object with `.ticket`, `.candidates` (the original root geometry),
`.geometry` (including every birth rejection), copied scope/model and ordinal
metadata. The local opaque ticket is privately registered in a WeakMap.
A plain/structuredClone ticket cannot seed positions. Tickets deliberately do
not serialize across realms; a future worker tracker should own preparation
and checks in that same realm.

`checkThirdViewCandidates(ticket,{scope,readOrdinal,model,worldToCamera,
observations})` accepts the COMPLETE current observation array≤80, containing
`{id,point:[x,y]}`. Nonpending IDs are permitted and explicitly counted unused.
Duplicate IDs or pixels anywhere fail the whole call. Missing pending IDs
remain unknown; missing model/pose/observation packet is explicit unknown for
all pending candidates. Conflicting scope/numeric model, malformed finite
fields, invalid proper rotations or chronology fail the entire call, with no
partial result. Observed pixels must lie inside the birth model's image.

Scope has exactly seven fields: epoch,ownerEpoch,worldEpoch,imageFrameId,
pixelTransformId,processingImplementationSha256,modelKey. The processing value
is a64-character lowercase hex digest; the other strings are bounded. These
are declarations bound consistently, not independently attested source facts.
The check must have the SAME numeric `{width,height,K}` as birth, and an ordinal
strictly after birth; pastOrdinal<birthOrdinal also holds. Ordinals describe
software read chronology, not a fabricated acquired native frame or clock.

Poses are world→camera: `q=R*X+t`, matching root geometry. A finite proper-SO3
check and finite bounded translation precede projection. Camera depth must
exceed the root minimum, camera-relative norm must remain within the root gauge
bound, projection must remain finite/in-image and Euclidean pixel error must
be≤the same1px. This is a declared zero-distortion pinhole compatibility test,
not a calibrated statistical inlier, physical cheirality across all lens models,
metric scale or covariance statement. Any nonfinite derived projection is
unknown; nonfinite INPUT is malformed and fails the whole call.

Every result `.candidates` entry contains:

```
{id, positionInMapGauge, birthGeometry,
 birth:{pastReadOrdinal,birthReadOrdinal,featureId}, checkReadOrdinal,
 observation:null|[x,y],
 state:'future-view-supported-candidate'|'unknown'|'rejected',
 status:'compatible'|'unknown'|'rejected', reason, reprojectionPx?,
 usableForPose:false, mapInsertionAuthorized:false}
```

There is one entry per pending root candidate, including rejected/unknown.
`birthInputPairs` and `birthRejected` separately preserve the original cohort;
`pendingCandidateCount`, `suppliedObservations`, `unusedObservations`, `rows`,
`compatible` and unknown/rejected reason counts expose both denominators.
Exact duplicate world-coordinate triples (signed zero equivalent), even under
different IDs and distinct birth pixels, refuse the entire prepared batch.
This does not certify near-coincident points or different features as physically
independent observations; the future tracker owns support/conditioning rules.

## Future tracker boundary

The consuming tracker must independently join current owner/world/model/feature
lineage and independently ACCEPT past, birth and check poses BEFORE this helper
runs. No pending point can participate in authorizing its birth/check pose.
The result always retains usableForPose=false, mapInsertionAuthorized=false,
sourceQualified=false, calibrationQualified=false and
checkPoseIndependenceQualified=false, plus physicalUp/walkingHeading unknown.
A future internal tracker may insert supported points only AFTER an old-map-only
accepted check pose and use them only on a later frame. This leaf neither inserts
nor resets a map, revives tracking, advances support state or consumes a ticket.
Repeating a pure check cannot prove another independent observation; retirement,
one-time insertion, request identity, accepted-pose proof, map budgets and
pruning remain tracker-owned.

Source preparation is disjoint from root candidates and Tracking bootstrap.
The19 authored controls cover actual root births, chronology, all seven scope
fields, numeric model drift, out-of-plane check rotations/translations, depth,
reprojection/boundary, explicit unknowns, missing/unrelated observations,
ID/pixel/world duplicates, forged ticket/position seed refusal, full mixed/empty/
80 cohorts, malformed data/accessors, copied frozen arrays and pure repeats.

`source-plan.json` fixes these source and dependency hashes and the prospective
Node22 command. The isolated sparse authoring tree intentionally does not copy
or symlink another owner's source leaves. Execute only in a checkout containing
the pinned root dependencies and this new namespace after integration, under a
root-approved finite ownership/resource wrapper. Proposed60s whole/512MiB Node
heap and own forecast, one worker/one CPU, output4MiB/1MiB per file, workspace
temporary directory, .5s conservative shared memory/OOM guards and tmp512MiB/
workspace128MiB floors. Explicit concurrent growth reserve, source pre/post,
actual tool exit/whole/terminal and owned cleanup are required; no lease or pass
is implied by this plan. No raw data or physical quality authority is acquired.

## Current validation

Nineteen authored third-view controls passed together with nine real streaming
tracker controls, full Bash8.01s/tool0. See
../ordinal-monocular-streaming-tracking/checks/results/actual-v1. This records
later-view geometry and causal map use, not physical or image qualification.
The original source-plan/UNRUN preparation statements above describe the frozen
pre-execution stage; original numerical source and tests are unchanged.
