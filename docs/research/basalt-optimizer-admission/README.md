# Upstream publication does not require the convergence tolerance

Source-only finding; the prepared controls and saved-row analysis have **not run**
in this lane. Existing strict eligibility, optional geometric checks, numerical
code/config, app defaults and all baseline results remain unchanged.

The custom strict provider's `if (!converged)` is **stronger than upstream Basalt
publication semantics**. It is a conservative application policy, not a source
requirement for publishing a finite current iterate. It should not be described
as the estimator reporting every fixed-budget output as tracking lost. Conversely,
upstream publication is not a health or accuracy guarantee: it also publishes
retained state after explicit maximum-damping termination.

## Exact upstream control flow

Pinned upstream commit`0f3b2b52c807f70ff4e2973ce253c73329eea7bc`,
`src/vi_estimator/sqrt_keypoint_vio.cpp`, SHA256
`141dc9747dfb60e19e8ab93eab3b5600a6bb95fc249afdd5e15f4d844276c5c9`:

| Source location | Meaning |
|---|---|
|1012,1091–1097|`optimize()` returns void. It starts false/false and runs while `it <= config.vio_max_iterations && !terminated`.|
|1320–1321|A trial is accepted only when predicted decrease is positive and actual/predicted decrease is positive.|
|1357–1365|Only an **accepted** step can mark convergence via `0 < f_diff < 1e-6` OR increment infinity norm `< 1e-4`. These are stopping tolerances, not an exported pixel-error/accuracy test.|
|1388–1398|Rejected trial state is restored; attempt/rejection counters advance. Exceeding maximum lambda sets termination and an explicit nonconvergence message.|
|1411–1423|Nonconvergence is printed only under debug; it is not returned as a tracking-state enum or a publication veto.|
|1430–1434|`optimize_and_marg()` calls `optimize()` and then `marginalize()` unconditionally after it returns.|
|484–492|`measure()` calls that function and queues the current `frame_states.at(last_state_t_ns)` if the output queue exists, without inspecting convergence.|

Config7 means8 actual attempts0–7, and config15 means16. Exhausting this bound
without satisfying either tolerance yields `converged:false, terminated:false`
with an empty source reason. It does **not** imply all attempts failed: the
counters distinguish `iterations - rejected_iterations` accepted updates. Earlier
accepted steps remain when a later trial is restored. The backup/restore methods
copy frame states, frame poses and landmark direction/inverse-distance; they do
not undo the whole image's triangulation/marginalization or certify private
linearization caches. State can change again during marginalization before the
queued output. Emission revision0 is not restoration equality evidence.

The observed659 implementation preserves these numerical branches and adds
callbacks. It records current begin/linearization/finish fields, not a new
upstream tracking state. In the pinned rolling provider, lines195–196 first
require the unchanged30/30/.05 visual gates, then call `unsupported` for any
`!converged`. Before a candidate this resets startup history; after a candidate
it causes sticky source loss. The eight-mature-host/three-transition tests still
follow those requirements. Thus a finite budget-limited accepted iterate can be
published upstream yet never enter, or permanently retire, this strict provider.
This differs from the previously repaired five-state-count semantics error:
convergence was a deliberately stronger policy choice, not a malformed observer
interpretation or proof that a finite budget is physically safe.

## Distinctions that must stay visible

| Observed outcome | What is known | What is not established |
|---|---|---|
|Warmup, no attempted solve|No solver finish exists.|Convergence, visual support or candidate eligibility.|
|Converged after accepted step|An existing source stopping tolerance was met.|Physical correspondence, scale, calibration, error or walking direction.|
|False/false at exact budget, accepted count>0|Finite reported retained state, complete finite ordered linearizations and at least one accepted step.|Tolerance convergence, all inner trial costs/steps being finite, full restoration equality, final retained cost or positioning accuracy.|
|False/false at budget, no accepted step|The source can still publish the retained/predicted state.|An accepted visual update. Do not silently call it a retained **accepted** iterate.|
|False/true, maximum-damping message|Explicit failed LM termination after rejection/restoration; earlier accepted steps may remain.|Ordinary budget exhaustion or successful convergence.|
|Invalid/nonfinite linearization, missing/faulted metadata, nonfinite output|No admissible numerical evidence.|A usable output inferred from counters or a finite-looking subset.|

The original loop asserts linearization validity. Nonfinite increments may retry
with larger damping; if still invalid it logs and continues the trial path.
Nonfinite/invalid trials can be rejected/restored before a finite final emission.
The existing observer does not expose every trial's increment, predicted/actual
cost change, or model-validity flag. Therefore **finite final output and accepted
counts cannot certify every trial was finite or successful**. The prepared
classifier preserves those witnesses as null, not zero/true.

Existing [solver-health research](../basalt-solver-health.md) already provides
causal debug evidence: for two310-frame prefixes all282 rejected logged trials
had cost increases, and maximum-damping endings had small steps but increased
cost. That is not permission to accept small rejected steps. The new continuity
observer separately measures selected public-field equality after restore; its
currently built artifact does not supply full private-cache or final-cost proof.
This lane does not duplicate those builds, traces or601-row projections.

## Separately versioned alternative worth testing

A source-justified research alternative is an explicit **retained-iterate
conditional** source, e.g.`upstream-retained-accepted-iterate/v1`. Its declaration
would distinguish `tolerance-converged` from
`fixed-budget-retained-accepted-iterate`; raw `converged:false` stays false. It
would NOT claim native/hardware, geometric or physical accuracy qualification.

Before any implementation/output evaluation, freeze these falsifiable rules:

1. Retain all exact owner/artifact/model/source clocks, finite current output,
   consumption/gap/revision/fault rules,30current/30persistent/.05bbox and8exact
   mature identities across3transitions. No old strict candidate or lost owner is
   revived; a separate policy instance evaluates its own complete causal prefix.
2. Its additional solver class may accept **only** exact-budget false/false,
   empty nontruncated reason, complete ordered finite valid linearizations and
   positive accepted-attempt count. Explicit maximum damping, other termination,
   all-rejected budget, unknown/truncated/malformed fields remain ineligible.
   Positive accepted count is a conservative NEW policy assumption, not an
   upstream requirement. It avoids claiming a visual update from pure retention.
3. Keep the different qualification/version visible to every consumer. The current
   strict geometric combiner ANDs the unchanged provider, latches provider loss
   and requires its literal qualification basis. A new retained-iterate candidate
   must not be smuggled into it as the old strict source. A separately versioned
   integration would retain identical geometric thresholds if enabled. Current659
   has no residual extension, so geometric verification remains UNKNOWN.
4. Require fresh authored counterexamples for false/false partly accepted vs
   all-rejected, false/true maximum damping, invalid/nonfinite/incomplete protocol,
   no graph despite convergence, missing visual gates, stale owner/clock, broken
   lineage, loss and causal prefixes. Post-only diagnostics must report solver ×
   visual-gate × original-provider classes, not just a larger candidate total.
5. Any later candidate comparison must predeclare its source/profile/config and
   fixed map-fix schedule, preserve the strict baseline, report all waiting/lost
   and registered-state denominators, and use no GT/favorable-index selection.
   Accepting this class is falsified as a useful route if it still cannot sustain
   the unchanged registration/availability requirements. It does not become
   physically accurate because availability improves.

This proposal changes no current threshold/default and produces no candidate.
The immediate executable artifact is the metadata classifier/analyzer in
`experiments/basalt-optimizer-admission`, with25 authored protocol counterexamples
prepared but unrun. The proposed post-only plan pins the same closed201/101
public packaged rows and exact config7, compares category prefix equality,
and cross-tabulates unchanged visual gates and original strict provider states.
It reads no GT, pose coordinates, pixels or IMU vectors and executes no estimator.
This separates a plausible solver-policy availability factor from the known
persistent-support deficit; neither cause should be assumed from aggregate44
nonconverged solves alone. No new execution is claimed until a resource lease.

## Source and license scope

`source-proof.json` binds exact upstream/observed CPP, backup/restore headers,
rolling provider, current geometric combiner and prior reports. Original Basalt
is BSD-3-Clause with existing notices; new metadata code is original MIT. No
source is downloaded or modified, no app/shared/native/old experiment is edited,
and no source hook, compiler, WASM, browser, public numerical replay or reference
trajectory is executed by this source investigation.
