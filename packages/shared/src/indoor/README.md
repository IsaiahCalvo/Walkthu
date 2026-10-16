# Shared causal tracking core

`IndoorTrackingEngine` is pure TypeScript shared by web/mobile. It ingests an
ordered stream of explicit current-location confirmations, metric provider poses,
pressure, capability/failure states, tracking controls and actual asset revisions.
It produces immutable snapshots and decision receipts. Retain the original raw
events in the recorder; decisions are not a replacement for source observations.

Provider motion stays in its own named frame/epoch until two explicit current
location fixes on the same page and physical floor establish an assumed pixel
similarity. Fractional page X/Y are scaled by actual unrotated page dimensions.
Right-handed horizontal coordinates relative to physical up are reflected to
the page's Y-down convention. Unknown handedness, stale clocks, unknown
qualification or degenerate anchors cannot register the provider. Unmapped
clocks are excluded from the default acquisition-qualified tier.
The mapping does not imply a clean/current/undistorted plan. No wall or AI model
is required; page adjacency supplies no metric transform.

Source pose qualification is an input assertion, not proof supplied by a string.
Production adapters must have a verifiable qualification evidence ID and retain
native build/provider version or null when unknown. Conditional providers are
disabled by default and require an explicit experimental setting. The fixture
IDs in tests are authored mathematical assumptions, not physical verification.
Receipt-only, nominal-index and predicted clocks never silently become measured
acquisition clocks. Raw integer nanoseconds use exact strings. Clock uncertainty
is retained and freshness covers its entire interval.

After registration, new provider positions yield conditional page estimates.
A subsequent explicit fix corrects translation forward without rewriting earlier
snapshots. Multiple registered providers can expose disagreement; correlated or
duplicate cues never reduce reported uncertainty. Error radii remain provider
reports, not calibrated floor-plan confidence. Unknown error stays unknown.
Outside-page estimates remain outside, without clamping or automatic linked-page
registration. Browsed pages, annotations, equipment and phone yaw are not events
that can move/calibrate the person.

Provider tracking loss, source-frame/build/epoch changes, stale correction
anchors, asset replacement and pause/resume invalidate applicable bindings.
Pressure is only a relative standard-atmosphere height hint. A material vertical
change or explicit conflicting floor tag makes the physical floor unknown until
another current-location confirmation; no elevator/stair floor count is invented.
Timing uncertainty may delay eligibility, so snapshot-time checks also prevent
late-eligible vertical evidence exposing an old-floor point. A pause is not
proof of stationarity, and these controls have no audio side effects.

Defaults (1s pose freshness, 100ms clock error, 3s pressure freshness, 1.5m
vertical-warning distance, 5m provider-disagreement gate, 0.5m/10px registration
baseline) are engineering gates, not calibrated probabilities or accuracy bounds.
They do not establish a working IMU-only pedestrian-heading estimator. No raw
IMU double integration, magnetic alias correction or fake native provider is
hidden behind this API. Actual providers and the runtime UI are separate pieces.

From the monorepo root with installed dependencies:

```sh
npm run test -w @walkthrough/shared
npm run typecheck -w @walkthrough/shared
npm run build -w @walkthrough/shared
```

The tests exercise real reducer/registration logic with authored providers,
including turns/handedness, stale fixes, pressure rollback, delayed acquisition
eligibility, source/build changes, conflicting providers, pause/recovery and
malformed/extreme values. They establish software contracts, not physical
tracking accuracy. Runtime adapters must preserve these distinctions.

## Explicit experimental timing tiers

`allowPredictedProviderPoses` plus `allowConditionalProviders` accepts conditional
display-prediction poses with known same-clock mapping. At most 64 pending poses
per provider are held; a target must mature before use, within the configured
100ms lead guard. Variable mapping errors cannot block a later mature sample.
Every mature vertical excursion is checked, including an out-and-back before a
query. A newer explicit fix supersedes uncertain old targets. These predictions
retain `prediction` semantics and unknown prediction accuracy.

`allowReceiptTimedProviderPoses` plus `allowConditionalProviders` accepts only
conditional `receipt-only` poses with null source mapping/error. The one-second
guard bounds receipt age, **not acquisition age**. Snapshots declare
`localPose.timeBasis = receipt-only`; they do not fabricate sensor timestamps.
This allows the actual optional WebXR display-pose adapter to remain useful when
a browser does not expose prediction time, without qualifying its timing or
accuracy. The default core rejects this tier. Pressure never uses this exception.

`PhoneLabAdapter` preserves actual recorder observations, SI conversion,
correlation identity, raw native and receipt clocks and unknown native build.
Its activity input remains `cadence-unqualified`; the existing approximately
20Hz phone recording cannot be relabelled 50Hz for the frozen HARTH rule.
`IndoorActivityEligibility` is a port of the predeclared original causal pilot,
with source-clock/frame/epoch/g/gravity provenance and null heading/position.
Held-out cycling-standing false activation was 86.88%; it must not authorize
pedestrian displacement. See `docs/research/motion-activity-results.md`.

`IndoorActivityTimeBinCandidate` is the separate 20/50Hz causal time-bin cue.
It validates observed source cadence, keeps forty 100ms bins and limits retained
raw-source contexts to eight. Integer source nanoseconds remain strings; supplied
native seconds/milliseconds retain their binary64 bits and exact rational unit
conversion. Those fractions do not imply native timestamp precision or a mapping
to session time. Binary64 inputs require an explicit conditional API profile;
unknown clocks, gaps and scope changes remain unknown. No future samples or labels
enter a result.

The fixed public regression and authored controls expose cycling, hand-motion,
DC-step and alias false activations. Both `stationary_candidate` and
`locomotion_candidate` are diagnostic labels: walking, zero velocity, heading,
position, floor and native hardware authority remain null. Existing 50Hz
eligibility behavior is unchanged. This barrel export makes the new contract
available to consumers; live-provider wiring and the existing private recording's
cadence audit are separate checks, not implied by this export. See
`docs/research/motion-private-cadence-results.md` and
`docs/research/motion-20hz-admission-results.md`.
