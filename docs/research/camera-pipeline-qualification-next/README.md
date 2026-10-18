# Camera map loss: causal qualification

Status: recovery wrapper implemented; actual 22/22 genuine-kernel controls pass.
This is not a delivered tracking MVP or physical-device accuracy result.

## Inputs and boundary

Read the frozen H8 application in `/tmp/walkthu-browser-gauge-actual-viewer-v8`.
Inspect only the two completed case journals in the external attempt
`91562189-3b5d-4f16-b25d-a23c38db2ad5`. The journals, source values, images,
positions and clocks remain external. A line-streaming inspection joins genuine
Worker responses to actual request IDs and retains source ordinal identities.
No image, pose, feature, reply, confirmation ticket or application state was
injected by this investigation. No thresholds or authored motion changed.

The H8 owner reports both actual-viewer lifecycle cases and the whole supervisor
passed. The numerical result remains negative: neither case obtained three
current fixes, an accepted registration or a projection. Those are separate
claims, not contradictory pass/fail classifications.

## Observed causal chain

The endpoint-held case seeds its map at source read ordinal 17. Subsequent
genuine PnP consumes ordinals 21 and 23 and returns two confirmable replies.
Ordinal 24 reports a frontend receipt gap and retires 76 active IDs; ordinal 25
is a seed without a current measurement. Both are withheld from the numerical
map while still passing ingress validation. At ordinal 26, an observed cohort
contains 80 features but zero matches to the existing 76-landmark map. Genuine
PnP rejects it and the tracker enters `lost`.

The continuous case seeds at ordinal 13. The next delivered read is ordinal 17,
with three explicitly skipped ingress attempts. Its 79 genuine pixel tracks
have zero matches to the 80-landmark seed. Its first PnP rejects and enters
`lost`. The delivered reads do not identify the reason for the intervening
lineage discontinuity: the skipped frontend states are unavailable in this
journal. Do not infer a particular receipt gap or stationary interval there.

All three continuously moving confirmation windows were actually armed. They
contain respectively 32, 38 and 37 joined responses, all with genuine observed
pixel correspondences, zero new PnP calls and `currentInputConsumed=false`.
Each repeats the old `pnp-insufficient-map-matches` reason. The windows time out;
there is no fix dispatch. This falsifies an explanation based solely on the
endpoint-held case becoming stationary. A healthy frontend is insufficient once
the numerical owner has retired.

## Source mechanism

`createTracker.accept` in `ordinal-monocular-streaming-tracking/tracker.mjs`
returns immediately for terminal `lost`, `failed` and `retired` phases. This is
intentional: a retired map must not silently reopen. `createPlanTrackingSession`
owns one such tracker for its lifetime. The browser runtime currently continues
delivering future reads to that same terminal plan, producing no new work.
Resetting the plan's registration alone cannot recover the tracker. This is a
wrapper lifecycle gap; changing PnP acceptance would not repair its ownership.

## Bounded implementation, not yet qualified

Keep the derived numerical kernel unchanged. On a genuine numerical map loss,
withdraw all old authority and retire that plan. The next independently admitted
source read may begin a fresh plan in an explicitly distinct software map
generation. Preserve the original capture epoch, frame IDs, raw clocks and read
ordinals, and retain the independent ingress owner's complete retirement history.
Restart request numbering only inside the newly named numerical domain. Do not
reconsume the loss-causing read or reuse old map landmarks, fixes, registration,
private tickets or projection. Preserve the user's explicit physical-level
selection, which is not a sensor estimate. Require new source-backed fixes.

Contract failures and exhausted/failed owners remain terminal. New-map admission
cannot revive a retired ingress feature ID or relax any original geometry,
bootstrap, PnP, frontend, source-age, floor or budget gate. Keep accepted fix-event
IDs unique over the runtime lifetime, including across map generations.

Qualify with genuine unchanged kernel controls for loss, fresh bootstrap, later
PnP, new fixes and future projection; reject stale tickets and old registrations;
retain source rollback and retired-ID rejection; check causal prefix invariance.
The source includes 22 authored runtime controls, including real geometry
through a fresh map and three new fixes, plus an explicit causal-prefix check.
Actual execution passed all 22 in 9.173102 seconds, with 50 complete source/tool
pins and five dependency aliases held before/after, OOM counters unchanged and
all three observed outer/Node process epochs absent after the tool returned.
Peak observed combined RSS was 172,392,448 bytes under a 512 MiB reservation.
The source-pinned runner materialized only the two new source leaves; read-only
aliases reused the existing frozen geometry closure. Node was explicitly pinned
to CPU 1. The outer Python process was not explicitly pinned and its affinity
was not independently captured; retain this scheduling limitation. Receipt
SHA256 `09cea0180edc20d7037339181a4a889a6219a962477d3455433ff3267ac0ca80`;
exact plan, full safe receipt/TAP and terminal audit are in `results/green-a`.
These controls supply authored pixel observations directly to the real kernel;
they do not establish pixels-to-feature availability or phone performance.

The separately preserved old-runtime RED diagnostic completes in 2.233362
seconds. It reaches genuine old-map registration/projection and a real numerical
loss with one new PnP call, then fails precisely at
`assert.equal(lost.planState.closed,true)` (line 216). It is not a setup failure.
Node reports one test and one failure; the original wrapper remains `success:
false`/exit 1. All 51 source/tool pins and aliases held, OOM was unchanged, and
all observed outer/Node epochs are absent. The separate terminal audit qualifies
that specific expected failure; it does not relabel the failed wrapper as passing.
Outer/child affinity is explicitly CPU 1 for this diagnostic. Receipt SHA256
`cc810d3d7a4f67a02971d5f1f6c41833672a579e79b8c061b86860b1dc8becf3`;
see `results/red-a`. The old runtime and every earlier H8 output remain intact.

Then rerun the actual pixels-to-frontend-to-Worker-to-viewer path without changing
the original windows or motion to obtain a green result. Recovery source alone
does not establish that this authored camera stream, much less a phone, can hold
a map long enough for useful tracking.
