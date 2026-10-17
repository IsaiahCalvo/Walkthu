// SPDX-License-Identifier: MIT
// Declared processing profile, not runtime or hardware attestation.
export const ORB_EXTRACTOR_PROFILE_SHA256 = "1fc38e2c6ea20205f9e6e3f42bec0fb06db2a00ac75fbea542777812acb67713";
export const ORB_EXTRACTOR_PROFILE = Object.freeze({
  "authority": "descriptor-candidates-only-no-pose-calibration-or-physical-position",
  "blur": "none",
  "conservativeBorder": 24,
  "coordinates": "float-pixel-centres-x-right-y-down",
  "descriptorBytes": 32,
  "descriptorSupport": "upstream-rotated32x32-bilinear-patch",
  "imageFormat": "packed-gray8",
  "maximumHeight": 480,
  "maximumPoints": 80,
  "maximumWidth": 640,
  "orbRevision": "4c7b336bbeeb26e6cd4cdf3c7d414abe273846f3",
  "orbSourceSha256": "191c31fb6a305b441e0afa95aa371b43110807468187a020c4b562bd8a4aabc8",
  "orientationCenter": "floor-coordinate-plus-half",
  "orientationRadius": 15,
  "orientationSupport": "integer-disk-x2-plus-y2-lte225",
  "orientationUnits": "radians-atan2-m01-m10",
  "pixelSnapshot": "owned-copy-ordinary-Uint8Array-nonshared",
  "protocol": "walkthu-jsfeat-orb-extractor/v1",
  "scale": "single-scale-1-no-invariance-claim",
  "selectedCvSha256": "a98e8a339fe7b9557efd9ba29a3998ba8c99ca0c24333fc190f0935951ecbb97",
  "zeroMomentPolicy": "abstain-no-fabricated-angle"
});
