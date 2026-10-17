# Individually filtered correspondences with explicit cohort diagnostics

This opt-in research profile preserves the canonical LK forward/backward statuses,
finite/border checks and <=1px round-trip gate. Its distinct protocol and `partial`
state expose surviving candidate correspondences when at least8 pass but fewer
than half the prior cohort survives. It does not relabel that condition canonical
`tracked`, alter canonical sources, assert geometric consistency, or publish pose.
The new adapter emits `partial-observed`, validates the exact retained ratio and
policy declaration, and continues only the actual validated pixel identities.
Optional future quota60 uses the existing licensed helper and requires later flow
before minting newly added feature IDs.

`canonicalGateStateForCurrentCohort` and `canonicalGateReasonForCurrentCohort` apply
only the old cohort gate to this candidate’s actual cohort. They are not outputs
of a parallel canonical replay: histories diverge after the first partial result.
Actual baseline comparison must use the separately sealed canonical journal.

The first authored run FAILED4/11 pass. Six failures found a missing `c` binding
in the newly copied replenish helper. One found that unrelated authored noise
can still produce partial candidates passing individual LK/FB tests. That is a
real counterexample to treating round-trip consistency as true correspondence;
it is preserved in `results/authored-red-v1`. Subsequent tests feed those exact
candidate pairs to the unchanged independent geometry policy and require actual
abstention, without changing noise, LK or geometry thresholds. Recovery through
real provided images and old-map PnP remains unqualified until actually replayed.

Free primary-source rationale is recorded by exact fetched hashes in
`primary-sources.json`. OpenCV4.10 tracking.hpp lines141–142 defines status per
feature (“1 if the flow ... has been found ... otherwise ...0”). The inspected
VINS-Mono feature_tracker.cpp reduces successful in-border flows at lines111–123,
then separately invokes `rejectWithF()` at132 and geometric RANSAC at191. Those
sources illustrate separate correspondence and geometry gates; they do not prove
that this profile is reliable. No source from those investigations was copied or
linked into this implementation. Existing Walkthu MIT source and vendor notices
remain authoritative for the actual derived algorithm. VINS-Mono is GPL source;
this is a read-only citation, not a new runtime dependency.

All original source/frame clocks, unknown acquisition/native calibration/metric
scale/up/heading and physical-position versus page separation remain intact.
No app default, phone-lab publisher or stable QR is changed by this profile.

Corrected authored run:11/11 actually PASS, full Bash5.74s/tool0, all16 pins
held pre/post/final, sampled Python+child215,867,392B, known group absent and
OOM3 deltas zero. The unchanged noise fixture yields10/80 partial candidates;
actual unchanged geometry rejects10 matches (<24). This tests a real adverse
input, not an assertion that LK/FB can certify physical correspondence.

Corrected actual305 image→unchanged geometry replay completed: tool0, full Bash
16.31s, all633 pre/post/final source pins held. FIRST201 produces a seed at171
from159, then three independent PnP poses at172–174. Read175 retains27 actual
individual candidates but only22 match the existing45-point map, so the unchanged
24-match PnP gate abstains and tracking remains lost through200. This is roughly
0.1s of conditional arbitrary-gauge poses, not usable continuous tracking, measured
position accuracy, phone qualification or floor-plan registration. The geometry
owner accepts176 requests; the source binding still journals all201. Fresh101
full feature/geometry causal equality and all305 pixel headers (except declared
processing identity) pass. Empty/frozen yield zero poses. The original failed
setup, orphan ownership evidence and all original baselines remain preserved.

The corrected worker constructs owners and validates the exact case matrix before
spawning, and reaps the producer before downstream cleanup. Three actual lifecycle
controls pass for missing cases, invalid byte-header failure and SIGTERM during a
source wait. These do not retroactively clean the first failed attempt. Actual
new attempt group cleanup is empty; all8 recorded epochs are absent and OOM3
counter deltas zero. Sampled whole owned chain RSS255,414,272B, maxgap.241061s;
this remains best-effort observation rather than a continuous bound.

The next bottleneck is map support, not frontend unknown/reset: at172/173/174
mapped matches are47/47/44, each succeeds; one third-view checked landmark enters
after174’s pose. At175,23 of45 mapped IDs are absent and five current IDs are
unmapped (three first observed at175). Recent candidate births reject9 at173 and11
at174 for insufficient-forward-parallax; the sole pending candidate passes its
third view at174, with no later-view rejection/unknown. No birth/check occurs at175
because its current independent pose fails first. Descriptor relocalization or
stronger justified future map support can be investigated without reducing24 or
parallax gates. Exact map-member/candidate IDs were not emitted by the tracker;
any identity-specific claim beyond these journaled counts remains unknown.
