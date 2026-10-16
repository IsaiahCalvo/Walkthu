# Native capture output profile focused results

Actual source `33f588d8e7956c30005f3a834f77b303f4aff5da` (see receipt for the authoritative full commit) passed all eight commands in **131.683331 / 300 seconds**, with no timeout or failed command. The exact owned twelve TS/TSX/Kotlin inputs match before and after. The receipt, executed command source and original command logs are retained in `native-capture-output-profile-results/`; generated JVM classes remain external.

- Shared: **132/132** tests in the new profile, existing metadata qualification and existing video calibration files; 2.10 seconds reported by Vitest.
- Mobile: **63/63** tests in the new controller/profile lifecycle files plus existing controller/metadata files; 29.17 seconds reported by Vitest. Original case/hook limits were retained.
- Shared and full mobile type checks: exit0 (13.561488 and37.868319 seconds).
- Scoped eight-file lint: exit0, with the existing Next pages-directory configuration notice retained in its log.
- Actual Kotlin2.1.20 compilation of the changed platform-independent contracts, existing control main and new profile control main: exit0 (31.166316 seconds). Both JVM mains exit0: existing81 controls; new19 control assertions plus every one of the76,800 full-raster byte comparisons. The large per-pixel count is a sampler comparison, not independent hardware evidence.

All substantive check children were pinned to CPU0 before exec. The lightweight supervisor initially inherited CPUs0–4 for metadata/launch bookkeeping and was pinned to CPU0 during the mobile test phase. No check commands ran concurrently in this lane. Root reported Tracking onCPU1, Score/JS onCPU2 and Activity onCPU3. All eight groups have no remaining process, including zombies, in the separate post-terminal scan. The original receipt retains its measured walls, original child caps and cleanup scans unchanged.

This verifies optional processing-budget plumbing and authored lifecycle/parser behavior. Default160×120 remains unchanged;320×240 has no automatic consumer or Basalt promotion. Session prop changes retire/reset and need a new explicit Start; legacy native builds cannot silently satisfy a larger selection. Source clocks/calibration/physical accuracy are not fabricated. There was no Gradle/Android API/native camera/WebView/device/public numerical replay or whole-application verification in this check. A qualified later input profile and explicit user-visible selection remain delivery work.
