# Canonical miss-retry integration source audit

Independent source-only review of the pending original tracker/session patch in
`/tmp/walkthu-mvp-results-20261020`, before browser derivation/promotion. No root
source was edited and no test, solver or browser ran in this review. Parent-reported
20 combined controls and four new session controls are not independent execution
claims by this reviewer.

| Reviewed body | SHA256 |
| --- | --- |
| `experiments/ordinal-monocular-streaming-tracking/tracker.mjs` | `2f9a82d9bc5342f8b933206196b738132803c96ee062ea51647be2f4f14fd49f` |
| `experiments/ordinal-monocular-plan-session/session.mjs` | `510a79ebb3d96d6ee4b2832110192b225dd516dcb1b42f040dfad631cfc2e5f0` |
| `experiments/ordinal-monocular-plan-session/miss-retry-session.test.mjs` | `cafb9f23487e1eae757b4f245537a84686a6ac6e3649ccbe882a97be1b4714ec` |

No blocking authority, budget, expiry or registration defect was found in these
bodies. The new constructors are explicit opt-ins; legacy factory wrappers select
false and the canonical default algorithm remains unchanged. The tracker is the
reviewed experimental change without browser import aliases. Existing recovery
capabilities retain their canonical module ownership; this review does not claim
new recovery-owner behavior.

- `tracker.mjs:49,101–110,128–132,173`: last-success receipt begins only at a
  genuinely accepted PnP pose. A two-view proposal cannot authorize a retry.
  Eligibility additionally requires the exact RANSAC-support failure and at
  least24 mapped observations.
- Lines117–123 check the1000ms receipt bound before another solve, then consume
  a remaining attempt. The initial miss opens2, the next miss leaves1, and the
  second additional failed attempt reaches terminal loss. A valid final attempt
  may succeed. Real success clears retry and starts a new receipt interval.
  These are original software-receipt endpoint bounds, not acquisition-time or
  wall-clock freshness claims.
- Lines112–140 preserve actual old-map PnP, its unchanged geometry/convergence
  gates and the original rotation-step rejection. Initial map-match failure,
  expired retry, malformed/rollback/lineage input and other unsupported failures
  remain terminal. Gap lines132–133 clear pending births/previousAccepted and
  return the base pose=null; neither retry state nor policy exposes setters.
- `session.mjs:66–72` withdraws latest before every accept. A retry gap returns
  confirmation=null/projection=null while historical anchors and registration
  remain private. Snapshot point is always null (line49). This status does not
  itself authorize a current projected point.
- Session line99 rejects a pre-gap ticket because latest is null; a recovered
  ticket is minted only in the actual pose branch at74–85. A recovered projection
  is recomputed using that newly solved position/current sequence and the same
  private map world identity. It cannot reuse the last position as a current pose.
- Terminal phases clear anchors/registration at71, source exceptions clear/close
  at87–91, and explicit level correction/reset/close clear at57/121/124. A level
  correction therefore cannot carry an old-level ticket into a recovered frame.

The new registered-gap test establishes an actual prior conditional projection
at line103, then requires no pose/ticket/projection during the gap and a newly
solved projection afterward. This is not a null-to-null projection assertion.
One nonblocking specificity gap was reported to the parent: at the reviewed
line113, rejecting the old registered ticket via actionStatus=unknown alone can
also pass on the existing three-fix budget. The earlier one-anchor case at34
already checks the exact stale-or-foreign-fix-ticket reason and protects the
mechanism. Tightening113 to that exact reason would make it independently clear.

Browser promotion is still a separate change and validation. Both initial and
restart map construction must select the explicit opt-in session. Runtime absence
handling must recognize retry-waiting as an existing private-map phase, while
clearing current output/tickets and retaining original ingress ID/clock checks.
Actual terminal loss must still close/reset its map and registration. Controller
receipt-age and actual current confirmation gates must remain unchanged. No browser
phase adaptation, new processing identity, hardware qualification or delivery
claim is established by this canonical-source review.
