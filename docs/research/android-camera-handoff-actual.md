# Native camera handoff actual checks


The source checkpoint2d7534a was executed once under its declared180s stage. Pure compilation exited0 in33.257328347s; all69 authored state-machine controls printed pass and exited0. Their command's inclusive4.672304118s exceeded the declared3s cap after cleanup, so the original stage correctly remains FAILED at49.953890272s, with no owned children. API compilation and types were not executed. No numerical/control/source rule changed; the exact failure, logs, receipt and lower-bound timing are retained in `api-check/results/initial`. All18 small source leaves matched in a separate postterminal observation; the frozen full tool postverify was not reached after failure.

A separately frozen continuation reuses that actual69-control result with its failed command budget intact and completes only the missing real API/type commands. It charges49.953890272s against the same180s cumulative ceiling, leaving130.046109728s. The source remains unchanged; the continuation is prepared but not executed until a new root lease. No hardware or SDK runtime evidence follows from the completed JVM checks.

## Completed original real API/type commands

The one permitted continuation passed: actual real5-Kotlin Android36/Expo55/ARCore1.57 API compilation and narrow TypeScript checks both exited0. The full pinned source/tool pre/post checks passed, no owned children remained, and the external tool exited0. New post-write elapsed lower bound73.865498197s plus the old failed49.953890272s totals123.819388469/180s; exact process-exit tail is unmeasured. The69 authored controls were reused from their actual exit0 output and were not repeated. The original outside-command-cap failure remains FAILED. Exact receipts, logs, generated-class hashes and aggregate counts are retained under `api-check/results/continuation`.

This compiles the broker and ARCore adapter together against actual APIs; it does not execute Android/ARCore, prove Gradle/manifest/APK packaging, validate CameraX observer callbacks on hardware, or qualify indoor accuracy. The separate CameraX native callback and mobile consumer integration remain required for mounting the feature. A subsequent additive never-attempted-bind cancellation amendment is separately checked and does not inherit these compiled-source identities.
