# Reference qualification after the sealed candidate inventory

This is a source-only audit of existing primary text/code. No BBG numeric row or
new reference body was consumed. The actual feature inventory remains sealed at
`ec728be557b933e9d9c2e283eaca9281606d840295e791ab307e03214f607fd0`, with
two unadjudicated candidates among 94 heldout windows. Physical FPR remains null.

## What the primary sources establish

The author [paper](https://www.mdpi.com/1424-8220/23/8/3897) describes the indoor
OptiTrack working volume in metres, groundstation motion-capture estimates at
120 Hz, and Chrony synchronization among the UAV and groundstation computers.
It distinguishes roughly 40 ms delayed radio packets received by the UAV from
groundstation observations used in postprocessing. That delay must not become an
automatic clock correction to our groundstation receive/log timestamps.

The same paper says its postprocessing rotates magnetometer vectors into the
world frame using motion-capture attitude. We deliberately did not consume those
features. It also replaces downsampled observations with a nearby fresher pose
when its pose-age rule fails, sometimes removing duplicate replacements. That
procedure cannot be copied after our inventory seals: it would change the fixed
feature/query universe using reference availability. Coverage failures must stay
unknown, with no replacement or interpolation. The existing predeclared source
join protocol is not retuned from this new reading.

The [current MIT relay source](https://github.com/JacobShatto/mocap_serial_relay/tree/0e1533377282ee468b7894ffd279a4d67fe2b28e)
copies native NatNet rigid-body position/quaternion fields into the logged packet
and propagates the tracking-valid bit. Its `-t` option applies an optional Y-up to
NED transformation; the current default is false. The CSV does not record the
launch option, NatNet version or capture-executable identity. The logger captures
`time_Since_Epoch_us` after receiving the packet and emits source values with six
decimal places. That is receive/log timing and serialization, not optical exposure
or a physical error bound. `ntpOffset_ms` is not a residual synchronization bound;
the wrapped radio `u_Time` remains text, not an inferred unwrapped epoch clock.

Relevant cached source locations: `relay-src-optitrack-optitrack.cpp` lines
375–417; `relay-src-main_files-opti_serial_relay.cpp` lines 61–62, 360–394 and
455–460; `relay-src-common-printing.cpp` lines 145–171. Historical 2022 commits
named in author notes remain unavailable in the inspected forks. Current source
guides schema semantics without attesting the 2022 capture configuration.

The author archive's `20220414_researchData/EXPLANATION.md` identifies test2 as
`scan_alpha` and test3 as `scan_alpha_perp`, after the rigid-body change following
incomplete test1. This supports the fixed logical enrollment/heldout split. It
does not establish independent trials or confirm the historical world transform.

## What cannot be called a spatial negative

Perpendicular planned scans are not disjoint observed locations. They can cross,
and the paper's trajectories include common origin/takeoff/return legs. Neither
different files nor different trajectory names make a candidate a false positive.
Planned trajectories cannot substitute for observed reference positions.

The paper's metre-based lab geometry and current relay decoder do not close the
historical CSV unit/transform/common-frame chain. Even if that chain is later
qualified for conditional supplied-point distances, optical capture timing,
tracking error, calibration applicability and parameter-training independence
remain unknown. The small working volume cannot manufacture strict 8 m negative
examples. No point-distance threshold or categorical spatial truth label is
introduced in this pass.

Safe next observations after explicit reference admission are source tracking
validity, exact receive/log clock continuity and coverage of the already-sealed
windows. These can classify **reference usability**, not candidate correctness.
Tracking loss is unknown truth, never a false-candidate label. A separate parser
can leave x/y/z/quaternion fields as unused text for that first audit.

For genuine nonmetric controls, use predeclared provenance incompatibility (wrong
device/calibration/clock/frame must abstain) and authored impossible associations.
They test an eligibility contract; they are not empirical spatial negatives or
population FPR. Synthetic order/corruption controls, if separately admitted, must
be called synthetic counterfactual acceptance tests. They cannot silently supply
physical negatives for these two real candidates.

## Executable admission prepared, all reference runtime still unrun

`empirical_reference_admission.py` requires six immutable artifacts: complete
feature acquisition receipt, canonical all-status inventory, scoped-v2 seal,
**passed outer producer execution**, exact executed plan, and successful terminal
proof. It checks source pre/post/final flags, exact producer/owner binding,
inventory/seal hashes, complete-source EOF counters, every query-status count,
no prior numeric reference consumption, zero OOM deltas, fixed timing/RSS and
postreturn epoch/group absence. A seal from either retained failed attempt cannot
unlock references. This qualifies byte identity and declared execution only.

`acquire_empirical_references.py` performs that gate before replacing itself with
the unchanged opaque ZIP member acquirer. Admission uses its own exclusive receipt;
the legacy acquirer owns a separate fresh output directory, avoiding the earlier
shared-mkdir bug. Exact source/tool/artifact pins remain guarded before each HTTP
range and at completion. No numeric optical CSV reader exists in this path.

The disabled plan selects only the two predeclared BBG members: 1,812,819 compressed
and 8,622,468 expanded bytes, totaling 10,435,287 B. Combined four-member source
bodies total 103,725,674 B, within the existing 192 MiB raw/output envelope with
declared receipt headroom. Proposed bounds are 128 MiB RSS/address space, CPU 0,
a five-second admission prefix plus the legacy 45 s work / 50 s whole phase under
a 55 s outer timeout. Fresh concurrent growth and at least 512 MiB filesystem
reserve must be admitted. Exact ranges, CRC/length/EOF, no redirects/retries or
whole-archive fallback are preserved. No customer document or paid tool is used.

Nine authored gate/disabled-entry controls are prepared, **UNRUN**. The plan has
null growth and disabled acquisition until H8 ends and root issues a fresh GO.
The earlier opaque BBG schema prefix remains disclosed and quarantined. Even a
successful reference acquisition will not authorize numeric parsing, metric
scoring or an automatic position correction; those require their own reviewed
scope and qualified evidence.
