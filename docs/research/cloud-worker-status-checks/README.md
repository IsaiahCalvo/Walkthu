# Native cloud Worker and channel ACK diagnostics

The optional Basalt diagnostic callback publishes the primitive, accessible `WALKTHU_WORKER_STATUS ` JSON marker using `walkthu-cloud-worker-status/v2`. It retains no images, vectors, coordinates, timestamps, backend output or candidates. The self-test remains behind its existing double build gate; normal entry/configuration and authentication routes are unchanged.

`kernelReadyObserved` follows the actual processor initialization fulfillment. `completedFrames` follows fulfilled Worker frame processing plus the existing consumed-IMU corroboration. `lastConsumedDerivedGridRecords` is the bounded size of the last completed frame's actual committed grid, not a count of IMU ABI submissions. Exact IMU command counts remain null. Waiting for an unavailable camera model is valid unknown; rendering/mounting cannot produce success.

Capture successes are controller-instance lifetime counters. Frame, IMU and auxiliary counters increase only after their corresponding native ACK promise resolves exactly true while the originating generation and exact transport are still current. They are independent of accepted frame count and Worker completion. Rejected/truthy nonboolean ACKs fail; pending and stale promises cannot become successes. The capture UI retains its total line and adds `Frame ACK successes N · IMU ACK successes N · failures N`. A positive IMU ACK cannot stand in for a frame ACK.

The v2 marker has 19 fixed primitive fields. Its three channel counts accompany the original total/failure counts and capture generation; absent observations remain null. The pure projection validates safe integer counts and exact channel sum, ignores old generations, fails on current counter rollback and retires old callbacks. Retirement withdraws ACK observations because a failing native ACK may retire the component before its final summary effect. It never creates metric/native authority: `nativeQualified:false`, `metricPose:null`.

Basalt mutable lifetime data now belongs to a genuine React ref. Software epoch and receipt origin are initialized on commit; latest callbacks update on commit. Updating a presentation observer does not restart the active source. Candidate/source validation, source clocks, provider math and admission gates are unchanged.

## Actual checks and retained failures

- `initial/`: four focused files, 106/107 passed. The new authored fake Worker result omitted required explicit `graphHealth:null` and `continuityQualified:null`; production admission correctly rejected it. The 40-second lint subprocess timed out with exit -15. Both owned groups were absent afterward.
- `fixture-corrected/`: only the authored fake response changed. The helper's 15 tests passed; scoped lint finished with 14 real React lifetime/purity errors in Basalt. These were fixed through ref ownership and committed initialization, without disabling rules or changing test timeouts.
- `react-lifetime-corrected/`: final changed Basalt component passed 22/22 (actual subprocess 45.970563 seconds). Nine-file lint timed out at 60.388451 seconds, exit -15, with an empty log; no final lint pass is claimed. Whole attempt 106.633823/120 seconds, both groups absent, source unchanged. Earlier passing unchanged scopes were not rerun. This is not a fresh whole-mobile or full-typecheck pass.

The three measured check attempts total 233.682455 seconds. The final 120-second focused stage was separately authorized after the initial ordinary checks, with shared-host contention explicitly retained. No failure or timeout is relabeled.

All executions used official Node 22.23.3, one Vitest worker and existing default case timeouts. Receipts preserve exact argv, source hashes, wall durations, termination and owned-group scans. They ran with concurrent full verification/native APK/other source checks; they provide functional evidence and no latency, Android hardware, camera calibration or numerical estimator proof. No guest/self-test APK execution is claimed here. The collector can require actual completed work and frame plus IMU ACK successes, but an authored-input fixture must remain separately labeled and cannot qualify acquired camera inputs.

No dependency installation, module/native change, image capture, upload, customer data, phone test or lab/QR publication occurred. Broad mobile types and integrated checks remain the parent gate's responsibility.
