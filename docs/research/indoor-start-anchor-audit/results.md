# Actual entrance-anchor audit result

**18/18 authored actual-engine checks passed**, whole1.535657866s/30, CPU4, official Node22.23.3 with256MiB old space. Source/tool/input pins held; child groups344308/344311 and adopted children were absent after cleanup. OOM/kill counts stayed0. This was a shared host with other assigned work, not a latency or device qualification. No public data rows, GT, estimator, WASM, browser or native capture were read/executed.

The earliest tap is retained, not lost: `lastConfirmedFix` still contains the manually confirmed entrance. What is absent is a source-to-page tie. Source readiness at a later time cannot fill that missing earlier correspondence.

The executed controls demonstrate:

- A pre-source fix, including one with exactly the same receipt time as a later callback, creates no tie; the later sample asks for a first current fix. Camera-connected status alone also creates no tie.
- A pose already eligible before the explicit fix creates a current tie, including causal ordering at equal receipt timestamps. A separated second current fix produces an estimated state with uncertainty unknown.
- Walking after an early tap cannot treat estimator origin zero as the entrance. A later current fix becomes the actual first anchor, and the registration's anchor event IDs exclude the earlier pre-pose tap.
- Same-position, <0.5m movement or <10px map separation does not register. Stale samples, unknown handedness, source loss/world change, and pause/resume cannot attach or preserve an entrance anchor improperly.
- Manual correction during loss does not reserve a future tie. Asset revision invalidates the old tie, whereas another sheet's asset/browsing context does not create a fix or modify its identity. Later registration does not mutate an already observed earlier snapshot.

Concrete source references at frozen root02a50679382014c5babb792266b0e5a585109577:

- `packages/shared/src/indoor/engine.ts:224` stores the explicit manual fix; `:229` loops only currently available poses; `:235` constructs a tie from that pose. `:250` provider-pose ingress has no deferred-fix attachment. `:277` retires prior ties on loss/key change; `:325` pause clears ties. `:376` computes actual registerability; `:402` requires the current tie to match the current fix event and context.
- `packages/shared/src/indoor/registration.ts:39` requires same source/page/asset/physical level; `:46` uses actual provider displacement; `:51` enforces0.5m/10px separation.
- `apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.tsx:181` submits a manual tap and closes selection on acceptance. `:197` provides first/second fix guidance based on progress; `:231` falls back to a manual-confirmation message while the source is absent. `:233` keeps manual selection available before camera readiness.
- `apps/mobile/src/features/capture/NativeTrackingProvider.tsx:27` explains two position confirmations, but source choice/start does not itself attest current-pose readiness.

Recommended next app patch, requiring root's hotspot claim: retain the manual action and add a concise distinction after an accepted tap: “Location saved. Camera alignment is still waiting.” When actual `registrationProgress` becomes `needs-first-fix`, use “Camera motion ready. Confirm where you are now.” Only an actual current tie should enable second-fix guidance. After loss/restart, use a new-current-fix prompt. Do not gate manual corrections on camera availability, change solver admission, attach a future pose to an old tap, or use a last-fix/camera-running heuristic.

A one-tap entrance workflow would require an independently admissible same-time pose or a measured stationary interval/source-clock mapping and uncertainty covering that tap; those are not currently present. This audit proposes no unmeasured stationarity or retrospective origin mapping.

This timing limitation is independent of the saved strict/retained policy results. The four schedules were prospectively fixed at[0,50],[33,100],[33,150],[33,200]; their original0 estimates remain unchanged. Source analysis also showed no >=0.5m candidate interval (strict two-frame24.64mm chord; new policy one frame), so a readiness message alone cannot make those particular streams registerable. No taps were rescheduled to favorable outputs and no public stream was rerun.

Durable evidence: `experiments/indoor-start-anchor-audit/results/{receipt.json,authored-engine.txt,bundle.txt,executed-plan.json}` plus source/tests/runner. Scope is authored engine behavior and read-only UI source review; no rendered UI or phone behavior was executed. No app/shared/default source was changed.
