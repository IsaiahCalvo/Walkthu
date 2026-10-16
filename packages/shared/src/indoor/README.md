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
the page's Y-down convention. Unknown handedness, stale/unmapped clocks,
unknown qualification or degenerate anchors cannot register the provider.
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
