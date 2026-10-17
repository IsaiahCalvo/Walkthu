# Actual ORB extractor checks — 2026-10-17

The real pinned upstream JSFeat descriptor and original extractor executed in
Node 24.19.0 with the actual ESM loader and node:test runner. All 18 authored
controls passed on their first execution. No public images or customer data
were loaded. No tests, thresholds or image choices changed after execution.

[proof.json](proof.json) records 13 manifest-pinned files plus the manifest,
exact Node tool hash before/after, CPU 2, process identity, exit 0 and cleanup.
All inputs held before/after. The selected existing cv bundle and both matcher
files retain their original hashes. The current source manifest is
`b8ccce53b8dc1d1d141f2f7d01bc0b4178b37be70513dcfa666ee961976cd363`.

Full Bash time -p reported 1.43s (0.01s display precision); child wall time was
0.696642474s. The conservative supervisor-plus-maximum-child RSS high-water
sum was 115,978,240 bytes, below the 256MiB own allowance. Fresh conservative
shared admission was 12,827,815,936 bytes, below 15GiB. TMP/workspace disk floors
passed. Known child PG 5853/start ticks 80663 was absent after wait. Global OOM
counters were unchanged at zero. These are bounded cloud authored checks,
not physical-device throughput or continuous workspace profiling.

The exact [supervisor](run.py), test stdout, empty test stderr and command
stdout/stderr are preserved. [tool-receipt.json](tool-receipt.json) is an
explicitly derived record of the actual tool's Bash timing output, not an
invented original runtime file. The supervisor's absolute paths describe this
execution and are not a portable launcher.

Coverage includes actual 32-byte extraction, exact integer translation at
fractional centres, centroid radians under quarter-turn image rotation and
the predeclared 8-bit synthetic Hamming tolerance, conservative float border,
constant/symmetric moment rejection, valid zero radians, deterministic ID
ordering, matcher composition, namespace isolation, repeated-call independence,
reentry, strict schema failures and the 640-by-480 image/80-point upper bounds.

The profile's blur:none and single-scale assumptions remain explicit. Neither
OpenCV-byte compatibility, viewpoint/scale robustness nor field false-positive
rates are qualified. Descriptor matches still need old verified map associations
and geometric checks; no pose, walking heading, physical level, calibration,
plan registration, app defaults or phone lab changed. Full app verify/lint
remain the parent integration gate.

Default git diff --check reports inherited spacing in the two exact upstream
source/wrapper files. Those bytes are intentionally preserved. The same check
excluding only those two files passes for all original code and documentation.
