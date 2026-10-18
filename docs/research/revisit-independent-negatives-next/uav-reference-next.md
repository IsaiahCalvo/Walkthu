# A concrete independent-reference magnetic pilot, with separate claims

The next usable path is the authors' CC-BY4.0 UAV/Optitrack dataset, Zenodo
7814818, by Prince Kuevor, Ella Atkins and James Cutler. The earlier research
deferred its small arena because it could not establish the existing 8m negative
criterion. That does **not** prevent measuring candidate disagreements against
its supplied continuous independent optical reference. Such distances are useful
conditional empirical evidence, without a physical-error bound or population FPR.

This increment implements `empirical_reference.py` and `uav_source.py`,
plus ten authored controls that actually **PASS**. It does not change the matcher,
calibration gate, thresholds, strict negative checker or app. One actual BBG partial
compressed CSV prefix was acquired for header inspection only. Its row bodies were
not parsed/evaluated. A later separately admitted Maggie-header/calibration task
now passes, followed by a separately admitted fixed32-body-position arithmetic
diagnostic. It supports only first32-position logger-transform compatibility,
without physical accuracy, full-record applicability or matcher promotion.

The author record supplies a 3,114,077,566B archive and publisher MD5, explicit
CC-BY4.0, magnetic/IMU records and motion-capture reference. Only its 65,536B ZIP
tail, 271,466B central directory and three tiny EXPLANATION members were read.
The directory has 2,352 entries. Each opened explanation was CRC checked;
neither the archive nor any sensor member has been validated in full.
Exact URLs, observed metadata hashes, file offsets/sizes and licensing scope are
in `uav-source-evidence.json`. Transport metadata identity is not publisher content
attestation or whole-archive integrity.

The paper describes 120Hz optical motion capture and 200Hz RM3100 measurements,
shared Chrony clocks, and postprocessed non-delayed groundstation reference. It
also rotates magnetic vectors using optical attitude: **those features would leak
the reference** into our evaluation. Use neither those rotated vectors nor planned
trajectories, controller estimated X/Y/Z, radio-delayed XBee poses, or MPU magnetic
fields as substitutes for raw RM3100 plus groundstation optical observations.

Primary current MIT logger/driver source identifies raw `rm3100_x/y/z` in uT and
`rm3100_time_ns` populated with `rc_nanos_since_epoch()`. Current source is pinned;
historical 2022 commits named in the author explanations return HTTP422 in the
inspected public forks. Thus these are exact current-source semantics and schema
guidance, **not capture-executable attestation**. Current relay code also contains
a 32-bit microsecond radio clock; do not silently unwrap or treat it as epoch ns.
The magnetic row adapter refuses guessed aliases, float epoch conversion and backwards source
clocks, and preserves raw zero/read-failure ambiguity. It explicitly returns
`calibrated=False`: unit scaling does not establish hard/soft-iron calibration.
The existing matcher requires calibrated input; no metadata lie bypasses that gate.

The fixed pilot selection follows acquisition notes, before reading sensor or
reference values. Test1 is incomplete and a new rigid body was created afterward.
Select **20220414 test2** (first complete scan after that change) for enrollment,
and **test3** (next orthogonal scan) for held-out queries. Their four CSV members
total 19,065,155 compressed /84,660,519 expanded bytes. They share drone/day/arena;
episode separation is explicit, independent-trial statistics remain unestablished.
Common optical frame across those flights is a hypothesis to verify, not inferred
from filenames. The supplied reference error and residual clock error are unknown.


Actual first header attempt failed safely: the old permitted-character set excluded
bracketed names and terminal empty fields. Its rejected source bytes were not
preserved, so its byte identity is not retroactively asserted. A separately authorized
diagnostic inspected **only the same test2 BBG member**, with two exact Range requests,
one 16KiB compressed prefix and64KiB bounded expansion. It passes/tool0/Bash2.45s,
peak19,267,584B, six pins held pre/post/final and OOM0. Receipt SHA256
`3ea45fcbd6104921e4093a2946df9c00f51b52a5ec2405212fbeaddd55c01f1b`.
The partial compressed prefix SHA256 is
`e0cb52919ef72f96235fc986f6a3ba6b6b5c5169f339ec7481621c4f39979bb9`;
this is **not** a whole-member hash or CRC. Partial raw bytes remain external.

The actual BBG header has17 fields: `Quad 1`, `u_Time`, `x/y/z`, `qx/qy/qz/qw`,
`trackingValid`, `state`, `w1[1..3]`, `time_Since_Epoch_us`, `ntpOffset_ms`, and an
empty final field16. Spaces and terminal padding remain part of the source schema.
Observed bracketed names and terminal padding would fail the original predicate.
Current public relay code writes64-bit `time_Since_Epoch_us` from `utime_now()`
**at the groundstation receive/log loop**. It is not attested optical exposure time;
the32-bit `u_Time` is unnecessary for an epoch join. No NTP offset is automatically
added/subtracted, no offset is treated as a bounded synchronization error, and no
coordinate unit/frame is inferred merely from x/y/z names. Current logger can
retain a prior packet between updates; source-log coverage is not physical
capture attestation. The new BBG adapter preserves these distinctions, explicit
tracking failures, duplicate receipt times and original wrapped-time text.

The new scorer closes a canonical feature-only inventory containing every declared
training window and every query status before any reference rows enter evaluation.
It retains candidate/no-match/low-information/ambiguous/unknown denominators and
enforces original 30s causal eligibility. Per-window coverage requires actual
tracking-valid reference rows throughout the window, including internal gaps;
both nearest source brackets must be within the predeclared 100ms join tolerance.
It interpolates no positions. Candidate output gives the min/max Euclidean
separation across the two observed source-point clouds, explicitly **not** a path
alignment error, physical lower bound, new binary correctness threshold or FPR.
Coordinate-bearing per-candidate output stays external; Git receives safe counts
and hashes only. All physical-error/FPR/independence fields remain unknown/false.

The eight controls PASS/tool0/Bash0.95s, combined owner+child peak23,252,992B,
five source/tool pins held pre/post/final, child groups absent and OOM0. Receipt
SHA256 `12f50d1f1226910d07b5a37713eb9ef7d50975ed3de48d385aeb10f446114ab3`.
The first attempt failed before spawning tests because whole-read hashing of the
30.9MB Python executable exceeded the explicit64MiB owner address-space cap.
That failure and exact source/plan are preserved; streaming32KiB SHA fixed it
with identical binary identity and unchanged limits. No data was acquired by
either gate. Exact successful command and evidence limits are in
`experiments/revisit-independent-negatives-next/results/empirical-controls-v2/proof.json`.

After the header diagnosis, eight extended authored controls PASS/Bash0.52s. Then
two extra BBG adapter controls make the final **ten** PASS/tool0/Bash0.62s. Receipt
`3852f18647109044d1f4992b42c2ab25010d81154cf7b48563d30a0910d9c19c`;
exact plan/source pins/outputs are in `results/empirical-controls-v4`. These test
integer epoch-us conversion without32-bit unwrapping or NTP correction, unknown
exposure/error/unit fields, duplicated final receipt and explicit tracking/schema
failures. No actual row or source matcher was evaluated by these controls.

Next executable sequence after a fresh acquisition lease:

1. Completed: run ten authored controls, preserving failure before repair. They
   challenge internal invalid tracking/gaps despite valid endpoints, clock/frame
   mismatch, all abstentions, causality, inventory tampering, exact large ns and
   calibrated/estimated-state leakage. No sensor acquisition is needed for this gate.
2. BBG and Maggie header/tiny calibration source qualification is now completed.
   See `maggie-calibration-next.md`: actual Maggie124 fields and complete109B
   calibration CRC/schema pass, while applicability remains unknown/applied=False.
   Separately admitted first32-body-position audit now PASS (32 positions/all96
   axes inside fixed serialization envelopes); this is logger compatibility only.
   Pin source unit/frame/time mapping before metric reference construction; keep
   receipt/capture clock distinction and parameter-training independence unknown.
3. If supported, acquire only the four preselected complete members with explicit
   compressed/expanded/time caps, CRC/source guards and external raw storage.
   Resolve calibration provenance before invoking the unchanged matcher; never
   pretend raw-uT is already calibrated. Freeze generated candidate/abstention
   inventory before reference loading, then run this empirical scorer and the
   existing strict negative checker separately. Small arena may yield zero 8m
   negatives while still exposing useful supplied-reference candidate disagreement.

RIDI's current preprocessing demonstrably interpolates positions/vectors, and its
separate dataset grant remains unestablished despite MIT software. OxIOD still
requires an author form with no explicit grant found. They are not silently
treated as admitted alternatives. This licensed UAV path is the bounded next
experiment, with the BBG schema/calibration questions made executable and explicit.
