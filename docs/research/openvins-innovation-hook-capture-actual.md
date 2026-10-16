# Actual GT-free hooked capture and saved diagnostics

All six fixed native cases exited 0 and all six diagnostic processors completed. The one capture attempt consumed170.456683868/1080 seconds inclusive of outer guards/cleanup, with all owned groups absent. The inner durable receipt is a169.989139035-second lower bound; mandatory post-write stdout reports169.99553683199338 seconds. Native batch136.891362766/600; exact603-member input reconciliation14.152418926/180. All four admission controls passed before sensor access. No retry, compiler, changed seed, threshold, GT/reference K/pose-label access or numerical-source change occurred.

The separately authorized read-only receiver ran five authored metadata controls first, then consumed only the six exact saved summary files. It passed in1.847204053/20 seconds with source/metadata pre/post identities equal and all groups absent. Its saved output is committed byte-identically as `results/hook-receiver-display.json`; it is a concrete diagnostic-display payload and never a current-location/provider input.

Every case retained601 camera contexts,469 MSCKF updates and132 warmup cameras without an updater. Warmup has269 updates across401 cameras; suffix has200 updates across200 cameras. All recorded original innovation scalars were valid (0 invalid) in this run. These are correlated selected-feature gate evaluations, not independent observations or a nominal false-positive/covariance qualification.

| Fixed prior | Warmup accepted/evaluated | Warmup saved mean NIS/dof | Suffix accepted/evaluated | Suffix saved mean NIS/dof |
|---|---:|---:|---:|---:|
| 0.25 frozen | 183/473 | 147.574 | 31/355 | 667.608 |
| 0.25 online | 683/1209 | 12.7681 | 68/546 | 381.615 |
| 0.5 frozen | 317/622 | 22.0747 | 47/411 | 252.002 |
| 0.5 online | 1228/1357 | 0.753913 | 611/690 | 1.45475 |
| 1.0 frozen | 13/131 | 35.5324 | 5/57 | 6273.69 |
| 1.0 online | 14/144 | 30.5688 | 5/72 | 409.322 |

Frozen calibration blocks have no active calibration columns, so their ranks are unavailable by design. Online local proxies contain only eight intrinsic columns; extrinsics remain fixed-prior/unexamined. In the suffix, .25 online has51 local systems, all rank0/8, and149 no-accepted-system updates. The .5 online case has145 local systems:44 rank8/8,81 rank0/8,20 intermediate;55 updates have no accepted system. The1 online case has4 local systems, all rank0/8, and196 no-accepted-system updates. Full warmup/suffix rank histograms, fixed parameter units and availability counts are preserved in the receiver payload.

These unavailable systems are the actual upstream absence of an accepted system, not a processor import/format failure. Saved zero-rank rows and nuisance-span counts are retained in the aggregate; the proxy deliberately conditions on nuisance directions without filter prior covariance. Local zero rank can therefore describe instantaneous nuisance confounding, while a transient full intrinsic rank cannot establish correct calibration, temporal observability or metric scale. No new rank calculation or SVD was performed for this explanation. No learned threshold, best seed, selection, source repair or provider promotion follows from the table.

The source/acquisition targets and first-later raw IMU brackets were matched by the original frozen processor. Target-time publication remains false; host-session mapping and physical acquisition error remain unknown. The native publication streams were hashed/size-checked but were not parsed for pose coverage or accuracy. This experiment therefore provides neither a trajectory accuracy result nor a replacement for missing physical K/extrinsics. All six original outcomes remain, including the separate historical failed native/build stages.

Capture source d030350 / freeze e6b9519d and receiver source58ca35f / freeze d26f9011 are unchanged. Exact sources/compiled artifacts, the recorded3999-input ledger and1699 raw dependency identities were reread before and after capture by the frozen guards; no new per-file capture ledger is claimed. Old native1508.860449651 seconds and the original failed hook build plus separate postchecks187.853919813/300 remain charged with their own statuses. Extra raw alias-chain history remains unknown.

Git contains only additive sanitized receipts, aggregate diagnostic counts, exact terminal observations, bindings and supervisor/control source. Raw image/IMU/pose/packet/native log streams and matrices stay external. Root accepted the actual capture and receiver terminal results; this publication does not claim another independent actual audit.
