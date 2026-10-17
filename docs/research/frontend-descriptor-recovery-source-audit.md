# Frontend continuity and descriptor recovery

Connected GitHub source review only, 2026-10-17. No new numerical/image replay,
Node tests, native build or physical device execution. The existing real601
failure is preserved; no proposed mechanism below is qualified to repair it.

## First fix: preserve the actual failure explanation

At Walkthu25d923d9:
- experiments/visual-features/tracker.js:122-134 computes previous,
  forwardAccepted, retained and retainedRatio before UNKNOWN. The reason
  insufficient-consistent-tracks combines count and ratio failure.
- experiments/visual-features/feature-observations.js:130-133 retains inputReason
  and quality.
- experiments/ordinal-monocular-public-replay/resolution320/local-feature-port.cjs:59-62
  drops those from the DTO.
- experiments/ordinal-monocular-public-replay/streaming320/driver.mjs:41 writes
  the DTO/backend result, not the original frontend diagnostics.

A new diagnostic driver should preserve bounded frontend state/reason/readAttempt
and the existing five quality fields separately, leaving the canonical result
object and solver DTO unchanged. Replay the same first201 inputs from index0;
do not start at a favourable offset or infer missing old quality. If later
adding exclusive rejection counters, state their counting order.

## Primary sources and licenses

- JSFeat ORB: https://github.com/inspirit/jsfeat/blob/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3/src/jsfeat_orb.js
  Exact blob4b091860631da7d4bc680359f9c817a5cfd75632,365lines.
  Repository MIT LICENSE blobd3a024dbff7b8ba01a5192219fa8c675760f7985;
  preserve embedded OpenCV attribution/other existing notices.
  Pure JavaScript; no native build, GPU, AI or service.
- OpenVINS KLT: https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_core/src/track/TrackKLT.cpp#L125-L150
  Tops up on the previous valid image before LK and resets on match failure.
  GPL-3.0-or-later: study mechanism, do not silently copy into MIT code.
- OpenVINS descriptor matching:
  https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_core/src/track/TrackDescriptor.cpp#L480-L535
  Two nearest both directions, ratio, symmetry, then geometric RANSAC.
  Same GPL source; descriptor similarity alone is insufficient.
- OpenCV4.12 source:
  https://github.com/opencv/opencv/blob/49486f61fb25722cbcf586b7f4320921d46fb38e/modules/core/src/batch_distance.cpp#L301-L350
  Mutual nearest matching. Repository Apache-2.0; ORB additionally retains
  its BSD Willow Garage notice in modules/features2d/src/orb.cpp:1-32.

## Descriptor assumptions that must be explicit

JSFeat orb.describe consumes supplied keypoint angles. It does not calculate
orientation or detect/build scale levels. JSFeat keypoint_t defaults angle to
-1; passing existing FAST keypoints directly would silently use that angle.
Implement explicit intensity-centroid orientation in radians (JSFeat calls
Math.sin/cos); OpenCV ICAngles returns degrees and converts later.

Start with one declared image scale, not claimed scale invariance. Existing
border12 is insufficient for an orientation radius15 plus rotated sampling.
Reject incomplete patches; JSFeat otherwise fills out-of-image warped pixels
with128. Version blur, sampling, scale and orientation in the processing hash.
Do not equate JSFeat descriptor bytes with OpenCV ORB: the former bilinearly
warps a patch; default OpenCV rounds individual pattern sample locations.

Add any ORB source as a new checksummed bundle, preserving the sealed old vendor
bundle. Its matrix/type and imgproc.warp_affine dependencies already exist.

## Recovery must not resurrect retired feature IDs

The existing adapter correctly retires feature identity on UNKNOWN. Future-only
feature top-up may prevent some failures; it cannot retrospectively invent
continuity. Keep the old verified map and descriptor associations private in a
bounded owner-created keyframe ticket (initial proposal: two keyframes,80 each).

Match current descriptors to old landmark descriptors with two-neighbor ratio,
absolute distance, unique mutual matches and deterministic ambiguity rejection.
Tied/zero-second distances must abstain; division0/0 must not fail open.
Use old verified 3D points plus current image observations for unchanged PnP
BEFORE changing any map binding. Only an accepted independent pose may bind
the current new feature IDs to old private landmark identities for future reads.
Caller-supplied world points, poses, trusted IDs or keyframe assertions are not
authority. Candidate births/checks cannot authorize their own pose.

A separate explicit recovery manager must own recovery after sticky lost;
do not reopen the existing tracker invisibly. Camera-gauge continuity remains
conditional, with metres/up/floor/walking direction unknown. Correct old-map
recovery during rotation can be legitimate; pure rotation cannot initialize
new translational geometry or imply steps.

Initially recover on a later observed frame after reseeding. The UNKNOWN frame
itself has no canonical features; direct descriptor observations there require
a new separately specified owner, not invented observations.

## Required adversarial and real checks

Repeated/tied descriptors,0/0 distance, asymmetric matching, many-to-one matches,
permutation, scrambled 3D associations, planar/collinear geometry, foreign owner/
model/processing/pixel transform/clock epoch, rollback, stale candidate, reset,
reentry and ID resurrection. Failed candidates must not mutate bindings.

Then same-start601, fresh prefix and existing empty/frozen controls, with original
failures preserved and no GT fitting. This candidate is not yet integrated,
benchmarked or shown to improve the original failure.
