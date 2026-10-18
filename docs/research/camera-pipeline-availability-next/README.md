# First availability gate after software-map recovery

Status: the fixed-cohort diagnostic actually passes; a distinct refinement
candidate resolves one known-development cohort under unchanged final gates.
Original-source product qualification is the next authorized step. Derived
browser/H9 sources remain unchanged.

## Completed H9 evidence

Use H9 source/evidence commit `841efa4b`, application `2a70fb37`, runtime body
`d072b137d8baf711fe6ff8147dbce4a20dc312fcc58af0a9de69a869f7926c55`.
The complete actual H9 supervisor passes in 172.611 seconds, including both
actual-viewer integration cases. Tracking availability remains negative. All four
real confirmation windows receive zero eligible current replies; phase counts
outside a window do not establish an opportunity to confirm inside it.

Retained inputs are the safe `harness-v9/availability-negative.json` and
`arm-window-audit.json`, and the completed external browser attempt
`065b7fec-b480-4872-a2c8-eb76a87e7f41`. The latter remains external. Metadata
inspection selects the first actual numerical Worker, joins request/response IDs
and keeps software map generations separate; lifecycle Workers do not enter
this diagnosis. No raw source clocks, pixels, features, positions or poses are
exported here.

## The first decisive gate is PnP support

In the endpoint-held case, the original map loses on
`pnp-insufficient-ransac-support` with 75 current features, 75 mapped matches
and 75 existing landmarks. The frontend reports pixel correspondences, no
retired features and no continuity reset on that read.

In the continuous case, the original map loses on `pnp-refit-support` with 76
current features, 76 mapped matches and 76 existing landmarks. Again there is
no frontend retirement/reset on the loss-causing read. The exact source order
in `solveFixedMapPnP` means the initial RANSAC hypothesis already passed both
24-inlier and 70-percent full-cohort support. A DLT fit using those inliers is
then scored against every original match; that fit fails one of the same gates.
The retained H9 response does not reveal whether its count fell below 24, its
ratio fell below 70 percent, or no refit hypothesis survived. Those alternatives
remain unknown. This is not the earlier zero-feature-ID-overlap failure.

After the genuine loss, generation 1 starts and consumes the first current read.
Its first cohort has all 76 tracks retained. The next two relative reads also
retain all 76 tracks, yet reject the two-view bootstrap as
`rotation-explains-motion`. This immediate rejection is not explained by a
frontend reset between those three reads. Across the same continuous Worker,
generation 1 has 298 replies: 200 rotation explanations, 8 waiting for a common
anchor, 5 homography explanations, and 85 waiting for current features.

The rotation test fits a rotation to image rays and checks residual/support
against fixed thresholds. Its rejection does **not** assert that the person
only rotated. Small-baseline translation, scene depth/distribution and image
noise may also admit that explanation. In this implementation it runs before
homography, essential-matrix and triangulation/parallax stages. A rotation
rejection therefore leaves those later stages unexecuted, rather than proving
their failure or proving physical zero translation.

## What cannot be reconstructed

The H9 recorder deliberately retains feature counts/state and safe quality/
retirement summaries, not feature IDs/coordinates, raw rasters, the selected
bootstrap anchor or initializer check internals. We cannot recover H9's actual
point pairs, anchor age/common-ID intersection, residuals or parallax from its
trace. No authored scene reconstruction may be presented as those actual pairs.
No delayed DOM click could repair the absence of an eligible reply in all four
windows. No gate, scene, motion schedule or window should be changed to obtain
a passing outcome on this clip.

## Fixed public replay that can answer the next question

The existing canonical 601-frame public TUM-VI stream has the same refit-support
rejection after its second seed. Its PnP implementation is byte-identical to
the browser kernel:
`91dd3d59ccf5c38b8747d5638630cc72d26ac3e0b6416c767c3d8bd604492b53`.
The complete nominal 601, independently produced prefix 301, empty 1 and frozen
2 journals are already checksummed locally. They are known development data;
reusing them diagnoses a solver, not heldout accuracy or a false-positive rate.

An observer-only experimental import derivation can collect actual bootstrap
check results, selected-anchor metadata, and both genuine PnP cohorts without
changing original files. It must compare every output against the unchanged
manager, deep-exact, and retain the independent fresh-prefix test. Two diagnostic
hooks around initial/refit support may read counts without changing arithmetic,
sampling, thresholds, pose selection or the returned object. All pair/model/pose
values and raw observed rows remain external. Seal those cohorts before running
an independent fixed OpenCV PnP comparison on the exact same full inputs.

The already cached OpenCV/NumPy environment requires no download or installation.
OpenCV 4.12 is Apache 2.0; NumPy retains its BSD/component notices. A finite
reference pose alone is not accepted support or tracking authority. Score every
original match using the original positive-depth, finite-bound and 2-pixel gate;
report the unchanged 24/70-percent support predicates separately. Do not feed
reference poses back into the manager or manufacture an app/provider result.

## Distinct refinement candidate and precedent

The experimental candidate starts the **unchanged** nonlinear `refine()` from
the already-qualified RANSAC best. It omits the intervening full-inlier DLT
reinitialization. The initial hypothesis/mask hash must be identical to the
unchanged solver for every fixed cohort. The original initial-support veto,
refinement convergence requirement, full-cohort final reprojection support,
positive depth, map/image shape and pose validity checks all remain. This is a
distinct algorithm candidate, not fallback acceptance of a rejected result.

OpenCV 4.12's primary source supplies precedent:
https://github.com/opencv/opencv/blob/4.12.0/modules/calib3d/src/solvepnp.cpp#L337
copies the RANSAC local model into the iterative solver's initial guess, then
refines the consensus inliers (lines 337–345). Lines 893–907 route the iterative
case to `findExtrinsicCameraParams2` using that guess. Lines 369–377 still return
false when refinement fails. This supports a choice of initialization, not a
claim that a failed pose should be accepted. Observed exact source SHA256:
`437793c9b49825d60016b8b00e5d474d4f04f14ca5089de22b6ef695fad6a007`.

The new source includes eight predeclared authored controls: analytic positive,
original twelve-mismatch positive/full-cohort scoring, planar/collinear rejects,
collapsed/insufficient cohorts, unrelated matches, behind-camera rejection,
invalid contracts and exact short/long causal prefixes. All eight actually pass.
The full fixed public baseline and cohort seal run before this candidate or the
independent OpenCV reference. The reference uses the existing cached monocular
method's 200 iterations, 2-pixel error, .999 confidence, EPNP then iterative
consensus optimization with a supplied guess; it is a different implementation.

## Bounded execution forecast, not an admission

`experiments/browser-bootstrap-availability-next` contains the source-only
derivation and executable sequential diagnostic. Forecast: CPU 2, 170 seconds
whole/135 work, stages replay 70, authored controls 30, candidate 15, reference
20 seconds; 512 MiB sampled combined RSS limit inside a 768 MiB own reservation,
4 MiB maximum output, separately declared 3 GiB other growth and the unchanged
1 GiB floor inside strict 15 GiB accounting. Every input/source/tool/package body
is verified before/after; processes are owned/reaped and OOM counters retained.
OS DSOs/stdlib and between-sample peaks remain outside attestation.

The forecast is based on the prior exact 1,810-transaction public comparison's
26.017 seconds/159,358,976 observed RSS and the cached OpenCV ten-scene comparison's
8.717540 seconds. Neither measurement is a measurement of this new stage.
No replay or library import is authorized by a JSON file or this forecast.
Root must admit the exact frozen source/input/module plan against current joint
memory reservations. Final product verification can proceed independently.

## Actual fixed-cohort result

Root admitted exact plan
`ea0caa8976839cbfb5076d11ae8dbc75fa9a7e5f899a15957fa5dca23606dbd5`.
Whole Bash execution passes in 58.714 seconds (supervisor 58.547853), with all
557 source/tool/import/package pins held before/after, unchanged OOM counters,
151,552,000 bytes peak sampled combined RSS and all eight observed process
epochs absent after the tool returned. Python/Node were CPU 2. Bash/timeout
initially inherited CPUs 0–4; root corrected those exact matching epochs to 2
during execution. Keep that scheduling variance.

Every one of 905 baseline/observer outputs is deep-exact, including the fresh
301 prefix and empty/frozen cases. The cohort seal precedes candidate/reference
execution. The informative public cohort has 47 matches: initial RANSAC supports
47/47, while the full-inlier DLT reinitialization supports only 32/47 and fails
the unchanged 70-percent gate. Starting the unchanged refinement from the exact
same RANSAC hypothesis/mask converges in three accepted iterations and supports
47/47 under every original final gate. The independent cached OpenCV method also
supports 47/47. The fresh prefix duplicates that same outcome; it is **one unique
known-development cohort**, not two independent samples. The zero-match cohort
remains rejected; the corresponding OpenCV errors remain UNKNOWN.

This identifies a concrete avoidable numerical bottleneck. It does not show
sustained tracking, H9-specific geometry, heldout generalization, physical accuracy
or a false-positive rate. No truth, image decode, favorable offset or policy/window
change was used. Raw cohorts and candidate/reference poses remain external.
Safe counts, source derivation, frozen plan, full resource receipt and terminal
audit are in `results/actual-a`; receipt SHA256
`b2df73ca60e07afb4d3a8aaf032aa2b7a60cf21ef4dea17f561364fb69ccd758`,
safe comparison SHA256
`087796bbe4f41fd41b1350e198b179a358b8faf5df3b7e2a42adb63eb2e7a5ac`.

This diagnostic motivated the versioned original-product implementation and full
causal qualification recorded below. New H10 pixels-to-viewer qualification and
final application checks remain separate requirements. A finite reference or
candidate pose alone is not Walkthu tracking authority.

## Original product candidate and pending qualification

Original source now declares
`walkthu-ordinal-fixed-map-six-point-pnp/v3-ransac-initialized-refinement`.
The only numerical method change removes the second full-inlier DLT
initialization. Six-point RANSAC, its initial support gate, the nonlinear refiner,
the convergence requirement and every full-cohort/final support, spread, shape,
normal-rank and pose gate remain unchanged. This is a new method, not acceptance
of a rejected result or a fallback. Original source is published before a later
browser derivation; numerical changes must be declared in that derivation.

Four new focused controls accompany the existing 27 tracking controls. A test-only
exact-source module exposes the unchanged private refiner with absolute import
paths and an added export. It records every result from four predeclared distant
finite initializations and requires actual numerical nonconvergence. This covers
the private numerical routine; it does not claim public end-to-end coverage of
the nonconvergence branch. Public controls exercise original-cohort denominators,
outliers, degenerate geometry, contract failures and exact causal prefixes.

`product-prepare.py` freezes a complete ordinary-file JavaScript import closure.
Its causal manager uses the previous canonical implementation with only the PnP
module replaced by the original product candidate. Other source bodies and
relative imports remain exact. `product-cohort.mjs` requires deep-exact numerical
agreement with the already-sealed candidate for all four external cohorts,
including the one unique informative 47-match cohort and its duplicate.
`product-replay.mjs` then consumes all unchanged 601/fresh 301/empty/frozen source
transactions, verifies raw ingress identity and source-clock receipts, preserves
unknown physical authority and requires the complete fresh causal prefix.

The admitted product qualification's bounded forecast was CPU 2,
50 seconds controls, 15 seconds fixed cohorts and 205 seconds causal replay,
270 seconds work/300 whole. Own reservation is 768 MiB with a 512 MiB sampled RSS
cap; other growth is separately reserved at 3 GiB and the 1 GiB safety floor stays
inside strict 15 GiB accounting. The replay allowance accounts for more PnP work
if the candidate continues where the old method lost. These are proposed caps,
not observations or automatic execution authorization. H9's actual browser
sources and evidence remain unchanged until a separate H10 qualification.

## Actual original-product result

Root admitted exact frozen plan
`b825c5582126819f91a3b01196af050b2c51c4097e7ba9e6b57e440d4ff6acd3`.
Whole Bash execution passes in 27.415 seconds; supervisor time is 27.274120.
All 150 source/tool/data pins hold before and after, peak sampled combined RSS
is 164,982,784 bytes, OOM counters are unchanged and all eight observed epochs
are absent after the tool returned. Bash, timeout and Python are independently
observed on CPU 2, with taskset outside the guardians. These measurements are
within the preceding caps, not a claim of 300 seconds of tracking.

All 31 authored controls pass. Every one of the four predeclared distant finite
private-refiner initializations actually returns nonconverged after its unchanged
12-iteration budget. That is private numerical coverage; the public nonconvergence
branch remains independently source-reviewed rather than newly covered end to end.
All four fixed-cohort product results are deep-exact with the sealed experimental
candidate, including the one unique informative 47-match cohort and duplicate.

The entire unchanged causal 905-transaction replay also passes its ownership,
source-clock, negative and exact fresh-prefix checks. Nominal 601 now produces
one genuine current camera-gauge pose, compared with zero for the prior method.
Fresh 301 duplicates the same pose and matches the full causal prefix exactly;
empty and frozen cases produce none. **Sustained availability remains negative:**
the longest pose run is one. The next read loses with zero mapped matches.
No physical accuracy, metric registration, heldout generalization or false-positive
rate follows from this known-development improvement.

A separate bounded read-only count audit explains that next boundary. Reads
213–215 each contain 51 actual input features and 51 IDs common with the preceding
input. Read 216 explicitly has localPort state `unknown` and zero features;
217 is `seeded` with zero features. The original input arrays equal the port's
arrays. The journal hash holds before and after the audit. This is genuinely
missing current geometry, not another numerical rejection among available pairs.
The sealed journal does not retain the frontend's unknown reason, so that cause
remains unobserved. Reusing the earlier pose would not solve it.

Safe proof, frozen import mapping, actual checks and full resource/terminal
receipts are in `results/product-a`. Receipt SHA256:
`4e7b1abf8c2a1cec025685f01609e0aab40ae5257ff6417563b8320a1170b2fb`;
safe replay SHA256:
`908bbdeb9f2a238f8dc556433eb52d77cc23bc7716e532b4ad8db30f6f90832d`.
Source preparation attempts a and b are retained failures: respectively, a scanner
mistook a regex literal for an import (0.114 seconds), and a non-streamed executable
hash hit the 128 MiB address-space limit (0.585 seconds). Neither imported an
estimator. Corrected preparation c passes in 1.316895 seconds with 665,393 bytes
output and 12,599,296 bytes child RSS. No failed receipt was rewritten.

Next executable task: publish the original v3 source, regenerate the browser
kernel with `numericalChanges: true` and a truthful method scope, then qualify the
same actual H10 camera scenes, paths and arm windows with the new method and
already-qualified long resource profile. Preserve H9's negative result. In a
separate fixed-input frontend lane, capture the unknown/reseed reason at this
public boundary before proposing any availability recovery. Keep every unknown,
retired ID, gauge withdrawal and source-clock boundary; do not tune offsets or
reinterpret an empty input as a current pose. A later application verification
must cover the final derived source, not reuse the old-geometry check.

The experiment should distinguish a portable DLT/refit numerical failure from
a cohort that an independent solver also cannot explain. Either outcome is
actionable without weakening gates: improve a verified solver implementation,
or qualify a stronger licensed frontend/map hypothesis against fixed inputs.
Actual H9-specific causality will still require newly collected bounded internal
diagnostics on unchanged inputs; the public clip cannot fill that missing record.
