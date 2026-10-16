# Shared clock and camera–IMU input contracts: actual results

On source7b7aa87fb51a18f6f5c0d444ec296cfe955e078b, all49 authored cases pass
(18 clock-bracket and31 camera–IMU binding). Full shared noEmit types and the
complete public barrel under ES2017 also exit0. No source edits/retries occurred.
The runner records53.489377s before its final receipt write/return, below its60s
allowance; this is a measured lower bound, not an independently measured whole
process time. All3 owned process groups are absent,12 source/tool pins and HEAD
are unchanged. Exact commands, per-stage times, source hashes and logs are retained.
Receipt SHA256:8c1f6bbf23a7bda0808a4a6baafbcfc2c12fdeac53f9a1c73524bf3b9bb51758.

Physical's source review of the clock equations found no blocker: exact BigInt
source differences plus independently outward-rounded host/delta/rate intervals
are conservative under the caller's explicit relative-rate bound. That is a
conditional source review, not device synchronization evidence. The implementation
source hash is1dee3edb09d7547a4a9f611ddefeaa4590d50b92715184d2ae20a86b94919e95.

Camera–IMU cases preserve actual reference/origin distinctions, already-device-axis
sensor vectors, exact owner scope and optional explicit priors. Missing primary-
gyro identity never becomes a full transform. These are authored metadata tests;
no native clock getter, camera/sensor placement measurement, physical acquisition
error bound, hardware qualification or walking/position inference was produced.

The full application CI checkpoint onfa24ccf predates these new shared exports.
Its success is not borrowed for current source; fresh full verification follows
integration. No raw customer recording, image or measured coordinate is in this
proof. All test values are authored.
