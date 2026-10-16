# Actual full application v12 — FAILED

Unchanged `npm run verify:lint`, source bc03267a, Node22.23.3, one Vitest worker,
heap2048MiB per process, CPU1/4. Whole outer956.018274s; core953.198938s;
command951.730990s. No timeout or interruption. Lint,624 shared tests and2295 web
 tests/302 files PASS (web787.51s); mobile495 pass/7 fail across42 files54.60s.
All seven terminal failures explicitly identify missing ScrollView in the
NativeViewerHost React Native test mock, reached by the actual updated provider.
No assertion, SQL, source-budget or physical positioning failure is inferred.
Types, production build and client audits were NOT REACHED.

Protected source/tool postchecks match. Original and final owned lists empty;
core cleanup0.342s, outer0.196s. All OOM counters0. Actual1879 resource samples,
max gap1.114893s, conservative peak12,018,855,936B below15GiB; minimum /tmp
968,314,880B, overlay269,537,280B. These are sampled shared-host observations,
not exclusive reservations or hard quotas. Receipt retains full bounds and pins.

The failed attempt is retained. Fix only the missing renderer mock, preserve all
lifecycle assertions, run focused tests, then re-run the unchanged complete gate
on the new exact source. This attempt is not a full PASS and does not qualify
phone acquisition, carry, calibration, drift, physical recovery or accuracy.
Root observed the wrapper terminal stdout and tool exit1; its exact JSON is saved
with that observation label, not represented as a runner-written terminal file.
