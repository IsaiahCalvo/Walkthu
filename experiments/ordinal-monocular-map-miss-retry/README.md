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

## Separate bounded continuation

The prescription was frozen at `878a12c1`: follow the same first map for at most 30 subsequent matched same-Worker/source FRAME responses, 2000 original receipt milliseconds after the first loss, or the first terminal candidate, whichever occurs first. Every matched frame counts. Independent original ingress ownership admits all states, including feature retirement on UNKNOWN/SEEDED; postseed absence withholds numerical delivery and current output. Captured ordinals, receipt values and geometry are unchanged, while numerical ownership remains explicitly hypothetical. The existing two-frame experiment and its result remain unchanged.

The final source additionally recognizes the tracker's actual `retired` terminal phase (`575c0e54`); this does not change the observed lost outcome. Both fixed executions stop after four observed frames: one accepted PnP pose followed by three RANSAC failures, the last exhausting the two-input retry budget. Maximum consecutive accepted poses is one, with zero absence inputs. One frame falls in the 0–250 ms age bin and three in the >250–500 ms bin. No 30-frame or two-second limit is reached. Original default tracking remains terminal throughout.

The original 12 numerical inputs reproduce captured phase/reason/counts and unchanged candidate geometry before the first loss (three successful PnP frames). The final execution passes all 54 source pins and both input hashes before and after; it exits zero in 10.831 seconds on CPU 1, Node heap 512 MiB, maximum child RSS 194404 KiB. The unchanged eight retry/geometry/authority controls pass in 5.194 seconds. Safe evidence is in `results/bounded-continuation/`; safe result SHA-256: `46adb956e706f65ae22652ca7067792d010bdec219d6cd8748b30d5bf1113d0a`. An earlier identical scientific run and the pre-correction execution remain externally retained.

This window confirms only the previously observed single extra pose. It does not establish sustained tracking, registration availability, browser parity after divergence or physical accuracy. UNKNOWN/SEEDED absence handling is present but is not exercised in this actual four-frame window. The result does not justify another browser run or a product promotion on sustained-availability grounds; no additional policy variant was tried.

## Existing integer PnP diagnostics

A separate observational extraction (`d61adc57`) retains only existing nonnegative safe-integer checks; absent fields remain null. It changes no solver or tracking policy. The exact frozen continuation rerun exits zero in 4.711 seconds, maximum child RSS 192004 KiB, with the same prefix parity, four-frame denominator and terminal outcome. All five attempts score the full cohort of 76 matches with 128 RANSAC trials.

| Attempt | Initial inliers | Final inliers | Result |
| --- | ---: | ---: | --- |
| First original miss | 51 | null | Retry waiting |
| Subsequent 1 | 71 | 76 | Accepted current pose |
| Subsequent 2 | 39 | null | Retry waiting |
| Subsequent 3 | 31 | null | Retry waiting |
| Subsequent 4 | 29 | null | Terminal loss |

The first miss has 51/76 initial support (about 0.671), below the unchanged 0.7 pre-refinement ratio; each later rejection has at least 24 initial inliers but also fails that ratio. The original PnP source rejects here before refinement, so the null final-inlier fields are unavailable results, not zero support. This identifies a concrete initializer/refinement boundary for a future separately frozen experiment; it does not establish that refinement would converge or satisfy the unchanged final full-cohort ratio. No further candidate is implemented or run here. Safe evidence is `results/bounded-continuation-checks/`; safe result SHA-256: `1e80101458c318be0d8e8ed00fca2b522f5b900954114f3ae830ed2fe0794177`.
