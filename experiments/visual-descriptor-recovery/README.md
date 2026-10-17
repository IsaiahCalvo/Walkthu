# Bounded binary descriptor candidates

This original MIT module supplies one small component for a future camera
recovery path. It does not extract descriptors, preserve retired feature IDs,
solve geometry, locate a user, or restore a lost tracker.

`matchBinaryDescriptors(left, right)` accepts ordinary arrays of at most 80
records per side. Each record has exactly two own data fields: `id`, a
nonnegative safe integer unique within its side, and `bytes`, an ordinary
array of exactly 32 integer bytes. Frozen inputs and null-prototype records
are accepted. Holes, accessors, symbols, extra fields, typed arrays and
custom array/record prototypes are rejected. Input values are copied before
matching; output objects and candidate arrays are frozen.

The fixed research policy requires two neighbors on each side, Hamming
distance at most64, a STRICT best/second ratio below .75 in both directions,
and a unique mutual nearest match. Zero second distances and tied best
distances abstain. Duplicate descriptors therefore cannot establish identity.
Outputs sort by left numeric ID and are independent of input permutation.
The policy is a candidate filter, not an accuracy qualification or confidence.

A maximum 80-by-80 accepted input computes 6400 distances of 32 bytes each.
The bounds describe accepted data and algorithmic work; this is not a sandbox
against arbitrary JavaScript Proxy reflection traps or prototype tampering.
Reflection exceptions produce `invalid-input` with no candidates.
No options can relax the exported frozen policy.

Run authored checks with Node standard-library modules only:

```sh
node --test experiments/visual-descriptor-recovery/matcher.test.mjs
```

The tests cover exact matches, both threshold boundaries, ties, duplicates,
asymmetric/ambiguous matches, permutation, invalid schemas, accessors,
input mutation, safe IDs and the 80-record bound. They do not qualify image
descriptor repeatability, geometry, camera motion, phone performance or any
real-world false-positive rate. No frontend or app defaults are changed.

## Recovery integration requirements

A separate owner may eventually retain bounded descriptors associated with
OLD internally verified landmarks. After a feature reset, current observations
must keep their newly minted IDs. Descriptor candidates may associate those
current IDs with old map identities only after independent PnP against the
unchanged OLD map passes all existing geometric checks. No descriptor match
alone grants pose, physical floor, metric scale, walking direction or plan
registration authority. Sticky tracker loss must not be bypassed implicitly.

That future owner needs current source/clock/model/processing scope joins,
immutable map-version tickets and fresh later-frame verification. It must
refuse repeated textures, stale tickets, foreign owners/models and degenerate
geometry without mutating the old map. Pure camera rotation may support
orientation against an existing nondegenerate map; it does not establish
translation, metres, steps or walking direction.

## Primary sources reviewed

- OpenCV 4.12.0 (commit 49486f61fb25722cbcf586b7f4320921d46fb38e),
  [RobustMatcher.cpp lines28–114](https://github.com/opencv/opencv/blob/49486f61fb25722cbcf586b7f4320921d46fb38e/samples/cpp/tutorial_code/calib3d/real_time_pose_estimation/src/RobustMatcher.cpp#L28-L114)
  illustrates two-nearest ratio and mutual matching. OpenCV repository license
  is Apache-2.0; some source files retain separate BSD notices. This module is
  independently authored and does not copy that implementation.
- [JSFeat ORB](https://github.com/inspirit/jsfeat/blob/4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3/src/jsfeat_orb.js#L273-L316)
  is a possible separate plain-JavaScript 32-byte descriptor source under MIT,
  with embedded OpenCV attribution. It is NOT included or executed here.
  Its caller must supply radians orientation and valid patches; orientation,
  scale pyramid, blur and border handling need their own implementation and
  qualification. The current selected vendor bundle remains unchanged.
- OpenVINS commit 69488123ed9362dd44b6f28e7f4680abbff1442b,
  [TrackDescriptor.cpp lines480–535](https://github.com/rpng/open_vins/blob/69488123ed9362dd44b6f28e7f4680abbff1442b/ov_core/src/track/TrackDescriptor.cpp#L480-L535),
  illustrates descriptor matching followed by geometric rejection.
  Its file is GPL-3.0-or-later. No GPL code is copied or imported here.

A deliberate difference from division-based examples is strict integer
cross-multiplication plus explicit positive-second and tie rejection:
zero/zero and exact ratio boundaries cannot pass through NaN comparisons.
