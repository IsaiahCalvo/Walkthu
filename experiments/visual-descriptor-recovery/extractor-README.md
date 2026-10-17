# Single-scale ORB extraction candidate

`createBinaryDescriptorExtractor().extract(image, points)` executes genuine
pinned JSFeat ORB on an owned grayscale snapshot. It accepts
`{width,height,data}` with a packed ordinary nonshared Uint8Array, dimensions
1–640 by 1–480, and at most 80 ordinary `{id,x,y}` records. IDs must be unique
nonnegative safe integers; coordinates must be finite image pixel centres.
Frozen records are accepted. Accessors, extra fields, symbols, sparse arrays,
custom prototypes, shared buffers and coerced values are rejected.

The extractor supplies descriptors for the caller's provided points only.
It has no detector, implicit IDs, map, camera model, acquisition clock, native
frame claim, pose, physical position, floor or walking-direction authority.
Returned `{id,bytes}` records can feed the candidate-only matcher directly.
Image pixels are copied and not included in the result.

## Declared processing profile

Profile SHA-256:
`1fc38e2c6ea20205f9e6e3f42bec0fb06db2a00ac75fbea542777812acb67713`.

This hash identifies the checked-in profile declaration; it is not device
attestation. The source verifier also checks the exact JSON-to-module
derivation and source hashes.

- Gray8, no blur, one image scale. No scale-invariance claim.
- Orientation uses original intensity-centroid moments over the integer disk
  dx²+dy²≤225. Its centre is floor(x+.5),floor(y+.5); its result is atan2(m01,m10)
  in radians. A zero moment vector abstains. A nonzero horizontal moment may
  correctly produce zero radians.
- ORB samples the provided floating point centre using upstream's rotated
  32-by-32 bilinear warped patch. A conservative 24-pixel border excludes every
  incomplete rotated patch and orientation disk. The upstream fill value 128
  is therefore not used as synthetic descriptor support.
- Provided IDs and descriptor ordering are preserved deterministically by
  numeric ID. Duplicate image patches are allowed to reach the matcher,
  which must still reject ambiguous associations.

These choices are explicit implementation assumptions, not calibrated
confidence. The centroid orientation can be unstable on noisy or nearly
symmetric texture; only the exactly zero vector is presently rejected.
The extractor is not claimed byte-compatible with OpenCV ORB, which uses
different default sampling and preprocessing.

## Upstream and namespace isolation

`vendor-orb/jsfeat_orb.js.txt` is exact upstream
inspirit/jsfeat commit 4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3,
Git blob 4b091860631da7d4bc680359f9c817a5cfd75632,
SHA-256 191c31fb6a305b441e0afa95aa371b43110807468187a020c4b562bd8a4aabc8.

The separately derived wrapper is exactly prefix+upstream+suffix, recorded
in `vendor-orb/sources.json`. Each extractor receives a shallow clone of
the sealed existing cv namespace and an isolated imgproc method table.
Attaching ORB changes that clone only; the existing selected vendor bundle
and its exports remain unchanged. Every extractor owns upstream's mutable
warp/patch scratch. Same-instance reentrant validation refuses both calls.

The upstream MIT license, OpenCV attribution and retained BSD ORB notice
are included in `vendor-orb`. The wrapper, centroid logic, schema checking,
profile and tests are original MIT code. No GPL implementation is copied.
The OpenCV ORB notice source is recorded independently of the JSFeat source.

## Checks and evidence limits

```sh
node experiments/visual-descriptor-recovery/extractor-verify-sources.mjs
node --test experiments/visual-descriptor-recovery/extractor.test.mjs
```

The authored checks exercise real descriptor extraction, integer translation
at fractional centres, quarter-turn rotation, border rejection, zero moments,
reentrancy, schema failures, namespace isolation and the maximal bounds.
The predeclared quarter-turn descriptor Hamming tolerance is 8 bits for the
authored texture, accounting for upstream bilinear rounding. It is not a
field accuracy limit. Tests also compose extracted records with the matcher.

No real images or customer documents are used. These checks cannot qualify
viewpoint/scale robustness, revisit false positives, geometric recovery,
phone throughput, calibration or indoor positioning. Current frontend IDs,
sticky-loss behavior, image processing defaults and phone lab stay unchanged.
