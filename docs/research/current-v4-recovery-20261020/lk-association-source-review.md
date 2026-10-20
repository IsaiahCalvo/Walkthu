# A short-dropout LK association experiment is not already the descriptor replay

This is a source-only proposal, not an implementation or executed test. Current
ORB-only adversarial cases are complete; implementation still awaits the parent's
causal confirmation-handoff review and decision. It proposes one candidate policy
rather than a parameter search.

The targeted source search found no existing archived-map-to-current-new-ID LK
reassociation owner in the checked recovery/visual-feature namespaces. It did
find related implementations that must not be presented as this experiment:

| Existing source | What already exists | Difference from this proposal |
| --- | --- | --- |
| `experiments/visual-features/tracker.js:120` and partial/profile80 copies | Actual adjacent-image JSFeat forward/backward LK, with the existing numerical settings and FB gate | No retained map-keyframe image or private-landmark-to-current-new-ID reassociation |
| `experiments/gyro-seeded-flow/` | A separately declared optional LK initial guess from calibrated causal rotation; its source documents the original API overwriting caller guesses | Motion initialization, not archive matching; do not require new gyro calibration or claim this candidate already ran |
| `experiments/rgbd-odometry/odometry.py:173` and v2 `optical_delta` | Adjacent-image OpenCV KLT feeding depth-associated PnP | Requires depth-backed 3D points and uses different numerical code/profile |
| `experiments/rgbd-odometry-v2/candidate.py:88` | Old-keyframe ORB/depth relocalization with two-keyframe geometric agreement | Its relocalizer is descriptor-based, not LK association of the current ordinal owner's private map |
| `experiments/basalt-continuity/recovery.py` | An authored evidence-contract checker over supplied graph IDs and health | Explicitly not an image observer or position provider |
| `docs/research/sustained-tracking-next/README.md` | The original normalized-patch SE2 frontend substitution actually ran and gave one brief pose; separate support12 ablation also ran | Replaces the frontend, with different feature lifetimes; does not test this existing old-map recovery seam |

This is a bounded search over the named checked sources and call sites, not a
proof that no differently named experiment exists anywhere. The already executed
descriptor/pooling negatives remain applicable to their own treatments.

The prospective helper would use the exact licensed JSFeat LK API already
called by the original tracker. Keep pyramid3/window15/iterations30/epsilon.01/
minimum-eigen.0001, both real status outputs, finite/in-image/border checks,
FB<=1px and the existing min8/.5 flow-retention conditions. Do not substitute
an initial guess for an observed flow point or monkey-patch vendor globals.

Store a bounded grayscale copy and the original image points for **the same
existing privately checkpointed landmark IDs**, at most80 per keyframe and two
keyframes. Do not enlarge the landmark pool, generate world points, or pool
duplicate views into apparent additional support. A current source/frame/model/
clock/transform mismatch or unknown age abstains. A proposed1s maximum age uses
the existing miss-retry software-receipt time constant; this is a new explicit
archive-search boundary, not inherited retry eligibility or acquisition timing.
Both endpoints and their clock/epoch remain original. The adjacent frontend's
250ms continuity limit does not establish a useful archive-matching bound.
Neither1s nor250ms is demonstrated to cover the actual browser receipt-gap loss.
Large motion, scene change, occlusion and bad patches may still make LK abstain.

After genuine forward/backward LK, associate each retained predicted image point
to an **existing actual current feature**, using a predeclared mutual unique
nearest-neighbor gate<=1px with ties/conflicts abstaining. The1px association
radius is an unqualified experimental policy, not a physical accuracy bound.
Current feature coordinates are not replaced with flow predictions. Keep old
private landmark keys separate from current feature tokens; retired current
IDs are never resurrected or renamed. Candidate pairs alone have no pose authority.

For each archive, use the original descriptor cohort if it reaches24; otherwise
consider one LK cohort. Choose before solving. Do not try LK again after that
archive's descriptor-based PnP fails. At most one set per archive plus the
existing bound-ID attempt preserves maximum3 recovery PnP calls/read. All original
PnP24/full-cohort ratio, convergence, spread, depth, finite, rotation and ambiguous
multi-keyframe agreement checks remain. Only successful current private-capability
PnP may bind new IDs; never reopen the retired tracker or fill the lost interval.
Landmark birth and verification chronology remain unchanged.

Freeze the first301 nominal inputs before executing. Preserve their exact cached
pixels, headers, complete feature inputs and provided-model research scope.
Compare the original current-source ORB owner with this one fallback and run a
separate shorter causal prefix. Count archive age/eligibility, LK status/FB/spread,
unique pairs, veto reasons, actual solver calls and accepted current poses. Keep
all absent and failed queries; do not move the start or select a favorable loss.

Negative semantics matter: shuffled ORB bytes with genuine current pixels can
still permit a legitimate independent LK recovery. It is a descriptor-channel
ablation, not a valid zero-total-recovery assertion for the future fallback.
Keep the present ORB-only cases' original expectation, and separately challenge
LK with wrong images, intentionally shuffled old image-point/private-landmark
association, ambiguous/repeated texture, blank/occluded pixels, and wrong source/
clock/model/age. Such corruptions must be labelled research controls and must not
leak into ordinary inputs or public APIs. Authored known translation/rotation and
held-out synthetic correspondence truth are needed before a public replay.

Even correct FB and PnP can accept coherent repeated constellations; the existing
adverse geometry evidence is not erased. First301 and these development controls
cannot estimate a physical revisit false-positive rate. No code, browser pixel
protocol, threshold promotion, test execution or physical reliability is claimed
by this proposal.
