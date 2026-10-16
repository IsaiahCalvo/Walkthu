# Separate acquired input from authored Worker execution

The cloud collector now records three independent results: acquired native
frame/IMU ACKs, the acquired-input Worker path, and a separate authored-input
Worker check. An authored runtime success cannot supply missing native camera
intrinsics, extrinsics, source-clock evidence or physical tracking accuracy.
The earlier collector/control checkpoints and four real failed boots remain
unchanged. No emulator, installed-guest metadata or Android result has been
observed by this source/control amendment.

Official AOSP camera-source inspection by the separate source lane identifies
missing calibration and UNKNOWN timestamp-source possibilities in an emulated
camera. Correspondence to the actual installed guest binary remains unknown.
The collector therefore uses actual app observations rather than assuming that
the source inspection proves a particular guest result: a native marker in
`waiting-model` after a source-frame attempt is **unknown-model**, not a guessed
K or a failed physical position. Explicit native failure remains failed. Asset
unavailability remains unknown. Before changing modes the collector stops/closes
the acquired source and retains its original primitive diagnostic.

The separate `Run authored Worker check` menu entry and agreed marker
`WALKTHU_AUTHORED_WORKER_V1 ` belong to Mono's app fixture, not the acquired
camera source. The fifteen-field `walkthu-authored-worker-selftest/v1` schema
requires `sourceKind: authored-packets-only`, `acquiredSamples: 0`,
`nativeQualified: false` and `metricPose: null`. A positive result requires
**all** of actual Worker initialization, two fulfilled processor frames, two
backend-completed frames, corroborated backend consumption, fulfilled dispose
and fulfilled asset stop. A mounted host, begun command, `processing` status or
one completed frame is insufficient. Unsupported is unknown; failed/retired
before completion is failed. Invalid/inconsistent completion, changed run IDs,
counter rewinds, duplicate/conflicting markers and acquired/pose claims fail.

The collection report keeps the acquired result in `worker`/`worker_outcome`
and the independent result in `authored_worker`/`authored_worker_diagnostic`.
After terminal authored evidence is observed, returning to the menu cannot
replace it with a missing-marker unknown. An acquired unknown plus an authored
positive becomes `completed-with-unknown`, **never** a full pipeline pass. Any
retained failed lane keeps the collection failed, even if another lane succeeds
or a later phase times out. The existing runner exits nonzero for an overall
result other than passed; a positive authored subresult is still separately
available in the inner receipt. All UI lifecycle results remain UI observations,
not camera CLOSED or hardware attestation.

Actual changed parser/workflow checks: **43/43 passed**, 2.087 s whole with
unchanged source hashes, retained in
`experiments/android-cloud-runtime/results/authored-separation/`. They include
bounded/authored schema parsing, false completion/disposal rejection, source
identity/count changes, explicit unknown/failure and a scripted UI transport
contract that preserves a native unknown or failure after an authored predicate
positive. The scripted contract does not start tools, Android, a WebView or
Worker; it is not an Android success fixture disguised as runtime evidence.
The actual owned-child cleanup and finite boot bounds remain separately covered
by the unchanged runner tests from the previous checkpoint. Root's concurrent
jobs shared resources; no responsiveness qualification follows.

The producer schema/menu contract was coordinated directly before implementation.
Final fixture source compatibility and real guest execution are separate steps;
this checkpoint does not borrow unrun app tests or a pending APK result. The
existing finite boot command remains the same, using the finished inspected
x86_64 self-test APK **containing both producers** after root releases resources.
The actual new kernel log must inform any choice of a longer software-boot
allowance. No customer input, account, external guest network or owner walk is
needed for this test.
