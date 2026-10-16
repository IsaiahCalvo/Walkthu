# Never-attempted native bind cancellation

This additive source stage fixes a real asynchronous-provider liveness issue. A reservation created before CameraX binding can be canceled natively if no bind was ever attempted. The core records `beginCaptureBind(ticket)` before any actual bind call, and `confirmCaptureNeverBound` refuses attempted/partial/bound/retired tickets. A late async callback cannot begin with an old ticket. Prior native proof/history is restored without clearing newer foreign-camera marks; no CLOSED or camera-absence proof is invented.

The original69 test setup now explicitly marks its actual synthetic bind attempt; assertions/thresholds are unchanged. Twenty new authored assertions cover never-attempted release, partial-attempt exclusion, late callbacks, foreign marks and restoration of earlier actual close evidence. This new contract is checked under a separate finite180s source-amendment stage: compile the actual core plus both authored mains, run69+20 controls with8s per-command inclusive caps, and compile the same five actual production Kotlin files against unchanged existing real APIs. No TS change exists in this amendment, so the earlier completed narrow TS proof is not rerun or extended to changed APIs. No downloads/shared-cache writes/SDK runtime/CameraX acquisition/Gradle/APK/hardware claim.

The previous broker check retains its FAILED49.953890s attempt and successful73.865498s continuation (123.819388/180). This is a new source task, not a retry/reset of that experiment. Exact old freeze4520 is saved in source-history. Before/after source/tool guards and Linux cleanup use the existing bounded runner; all caps/receipt limitations remain explicit. Execution is queued after root's current JS/Dense/CameraX checks.

```
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python apps/mobile/modules/walkthu-camera-handoff/api-check/prebind.py --expected-plan-sha256 <exact-prebind-plan-sha256>
```
