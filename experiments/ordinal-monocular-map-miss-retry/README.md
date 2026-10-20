# Bounded private-map miss retry

This isolated MIT experiment adds one explicit opt-in factory to a mechanically
derived tracker. Canonical app/kernel/default files are unchanged. The original
`createStreamingCameraTracker` behavior is deep-exact under the control sequence.
`derivation.json` reverses all import/control additions exactly to the original
source. Imported recovery-owner/WeakSet APIs are outside this experiment's claims;
only the default and miss-retry standalone tracker factories are exercised.

The fixed policy permits at most two additional fresh observed inputs after
`pnp-insufficient-ransac-support`, only with at least 24 mapped observations and
an original receipt age no greater than 1000 ms from the last **accepted PnP**
pose. A provisional two-view seed does not start the deadline or authorize retry.
Misses return pose=null, clear pending births/previousAccepted and retain the old
landmarks privately. All original PnP, convergence, geometry, rotation, clock,
lineage, current-source and resource gates remain. Other failures remain terminal.
The last allowed attempt may succeed; a failed second extra attempt is terminal.

Eight controls actually pass in 4.600 s on CPU1 / 512 MiB Node heap: exact source
inverse; unchanged legacy output; supported miss/no-pose then real geometric
recovery; first-ever PnP failure remaining terminal; exact retry exhaustion;
1000 ms boundary and expiry before a solve; fresh-ID map loss; and fatal clock
rollback. These are actual analytic geometry/ownership executions. No injected
solver answers, current pose, private map coordinates or trusted IDs are accepted.

## Fixed captured-input result

The final selector takes the **next two same-Worker/source frame responses**
after the first real RANSAC loss, then requires both to be observed. It does not
filter away intervening absence or missing numerical diagnostics. The earlier
positive attempt filtered observed rows first and is retained, explicitly limited,
under `results/first-attempt/`; the corrected selection is qualified separately.

Source commit `32ebc7f4` and 52 pins were frozen before the corrected run. It
passes in 4.857 s, maximum child RSS 193,140 KiB, CPU1 / 512 MiB heap, 120 s child
and 150 s outer bounds. Source and original ledger/trace hashes hold before/after.
No camera/frontend replay or new image input ran. All raw clocks, feature IDs,
coordinates, matrices and private geometry stay external/in memory; committed
results contain safe counts, branch outcomes and hashes only.

The original map's twelve numerical inputs reproduce captured phase/reason/count
results through its first real loss. Candidate geometry/checks/pose values match
the original before divergence, using an explicitly separate hypothetical owner
and request domain. Original source ordinals, receipts and feature observations
are preserved. The continuation has no claim to browser parity after divergence.

| Fixed point | Original owner | Opt-in retry owner |
| --- | --- | --- |
| First RANSAC miss after three successful tracking inputs | lost, no pose | retry-waiting, no pose |
| Next captured frame, 76 old-map matches | terminal lost, no solve/pose | unchanged PnP succeeds; one genuine current pose, total successes 3→4 |
| Next captured frame, 76 old-map matches | terminal lost, no solve/pose | unchanged RANSAC support fails; pose=null, new bounded retry window |

The experiment stops after exactly those two extra frames. It establishes **one
additional accepted PnP result**, not sustained tracking, eventual recovery from
the next miss, metric position, walking direction or phone performance. The
standalone tracker owns no confirmation tickets or registration; their integration
and withdrawal have not been tested here. Actual product API/plan/runtime changes
and their tests belong to the parent owner only after independent source audit.

The second original map loss, which followed receipt-gap reseeding and zero
old-map matches, is not repaired or claimed by this experiment. Canonical
oldest-anchor selection remains unchanged after the separate negative comparison.

Safe final evidence is in `results/corrected-next-two/`. `replay.mjs` requires an
external execution plan and its SHA256 (`--plan`, `--plan-sha256`); the plan binds
the finite source manifest and exact sealed input bodies and writes to a fresh
external output. No installation, broad harness, global timeout change or tool/OS
attestation is supplied by this experiment.
