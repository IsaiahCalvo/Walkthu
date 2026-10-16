# Actual-viewer browser motion capture

The viewer's explicit camera observation check now starts independent browser
DeviceMotion capture. Camera startup does not await motion permission: camera can
still work when motion is denied, unavailable or pending. A motion-only running
check also retains a stop control if the camera cannot start. One compact motion
status line joins the existing camera check. No permission prompt runs on render,
probe or background effect.

The new source preserves acceleration with and without gravity in original m/s²,
rotationRate alpha/beta/gamma in original degrees/s, interval in milliseconds and
the raw event.timeStamp. The latter is an event timestamp with unknown origin and
unqualified acquisition semantics, never a native sample clock. Browser performance
receipt clocks are recorded separately, with null acquisition mapping/error bound.
Finite negative invalid timing values remain visible; nonfinite or absent fields
become null with explicit invalid/unavailable field names. No zeros, synchronized
IMU pair, camera extrinsics, physical axes, metre pose, walking heading or floor
are manufactured. No reading enters the reactor/backend.

Raw samples are signal-status subtypes, following the existing camera observation
pattern. The actual shared engine receives availability without a provider-pose;
the actual existing bounded local journal owns independent copies. Its default
30,000-event/8MiB limits and explicit eviction gaps remain unchanged. A source has
one listener and fixed metadata state, without an unbounded sample buffer. Images,
customer documents and private phone traces are neither uploaded nor acquired.

## Source and lifecycle

This isolated worktree starts at 54efbcc74db3af1d5aef2122c2c3bc6d1579265a. Changes
are limited to browser-motion-observations.ts, its tests, the location panel and
its focused tests, and this report. Shared types/engine/journal, tracker, reactor,
radio/native source, stable phone lab/QR and production are unchanged.

The capability and permission choice follows the existing source investigation
in [device-api-contract.md](device-api-contract.md), W1:
[W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/).
Its browser units/permission model are distinct from Expo's platform-specific
DeviceMotion values. No new API/source/data acquisition, dependency installation,
paid service or owner walk was used. Installed Next 16.2.10 client-component and
public-folder guides were read before code. Existing dependency directories were
reused read-only through local symlinks.

Permission is requested synchronously during the explicit click, before its first
await and before camera startup. Missing APIs/secure context, denied permission,
malformed permission answers and source-read failure remain separate states.
Pause, stop, readonly and unmount detach capture; visibility changes and raw event
timestamp rollback retire the logical epoch and old callbacks. An independent
review found that a shared pending boolean originally blocked restart until an
old permission settled. The corrected generation-owned pending ticket lets stop
retire admission immediately; stale completion/finally cannot attach or clear a
newer session. Both old-first and new-first resolution orders are tested.

## Actual checks

All commands ran from this worktree's apps/web directory using the existing tools
under /workspace/scratch/indoor-runtime/node_modules; no numerical estimator compile/replay or device
walk was run for this lane.

- Four focused files passed 64/64 tests in 11.06s: browser-motion-observations.test.ts,
  indoor-tracking-panel.test.tsx, camera-observations.test.ts and
  browser-camera-frames.test.ts, using Vitest --maxWorkers=1.
- Full web TypeScript checking passed: timeout 120s node typescript/bin/tsc --noEmit
  --incremental false, exit 0. Earlier local setup lacked the existing PGlite
  dependency link and exposed three source/test annotation issues; all were
  corrected before the successful final check, without installation.
- Scoped ESLint passed all four changed source/test files, exit 0. An initial test
  prefer-const finding was corrected before the final pass.
- Independent read-only review passed 19 motion controls and 3 real-panel controls;
  six unrelated panel tests were explicitly skipped in that reviewer invocation.
  The reviewer inspected raw units, clock/frame unknowns, lifecycle cancellation,
  actual engine/journal flow, camera independence and absence of backend/pose input.

A prior 62-case invocation retained 61 passes and one unchanged camera retention
fixture's default 5s timeout while full web typechecking was also running. The
fixture/timeout were not changed. The final 64-case serialized invocation passed;
this is cloud verification, not a phone performance measurement. No production
build, actual browser hardware permission flow, source cadence, phone calibration
or physical positioning accuracy is claimed. The parent owns the integrated build
and wider verification after cherry-picking.

Final reviewed source SHA256 values:

| File | SHA256 |
| --- | --- |
| browser-motion-observations.ts |4fd43290baa1bb159133f994a1a9705704f7a1faf969ca13375949b709e0e7c7 |
| browser-motion-observations.test.ts |d7345e5c26d182bf28c2f0145d789d79e086adc20e3c2012a631a57a19aa16dc |
| indoor-tracking-panel.tsx |fccc3a539aa106264461e97f05d40869a0b621feabd69022149f44d08dca9635 |
| indoor-tracking-panel.test.tsx |cad8cc158ac79a51c971cf6c1dcbe40c3d57f05ab2507820fad1483328c2edd1 |

The independent audit's exact original bytes are retained below, SHA256
95d4544e69e2bf5be30c0659554afa2e5decb0897886f801a2b0bee035f097a0.
Tests use authored DOM events and mocked camera/WebXR; the real motion source,
shared engine, bounded journal and actual panel run. This does not qualify real
Safari/iOS, Android or Surface hardware, hidden sensor delivery or acquisition
clocks. Actual live reactor admission still requires a supported calibrated camera/
IMU capture source or a separately qualified online-calibration estimator; a
benchmark calibration fallback would fabricate unavailable device information.

Next executable task: integrate this source on the feature branch, run the parent's
app verification, then connect an actual calibrated/time-qualified source to the
proven persistent backend. Until then, the viewer can collect real optional raw
motion and current camera observations while keeping position unknown and explicit
manual fixes independent.

## Original independent audit

```json
{
  "schema": "walkthu-viewer-browser-motion-independent-audit-v1",
  "state": "pass",
  "base_commit": "54efbcc74db3af1d5aef2122c2c3bc6d1579265a",
  "source_freeze": {
    "apps/web/src/components/viewer/indoor-tracking/browser-motion-observations.ts": "4fd43290baa1bb159133f994a1a9705704f7a1faf969ca13375949b709e0e7c7",
    "apps/web/src/components/viewer/indoor-tracking/browser-motion-observations.test.ts": "d7345e5c26d182bf28c2f0145d789d79e086adc20e3c2012a631a57a19aa16dc",
    "apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.tsx": "fccc3a539aa106264461e97f05d40869a0b621feabd69022149f44d08dca9635",
    "apps/web/src/components/viewer/indoor-tracking/indoor-tracking-panel.test.tsx": "cad8cc158ac79a51c971cf6c1dcbe40c3d57f05ab2507820fad1483328c2edd1"
  },
  "scope": "read-only source review and authored Node/jsdom controls; no source edit, hardware walk, camera hardware, WebXR/WKWebView/device performance qualification, deployment or reactor run",
  "findings": [
    {
      "state": "fixed-and-regression-tested",
      "description": "Shared starting boolean survived stop until old permission resolved, blocking an immediate fresh start indefinitely for an unresolved old permission.",
      "before_authored_probe": {
        "sequence": [
          "pending start",
          "stop",
          "new start"
        ],
        "new_start_returned": false,
        "permission_requests": 1,
        "listeners": 0,
        "is_running": false
      },
      "fix": "Generation-owned pending ticket; stop clears admission; old finally clears only its own generation. Both old-first and new-first permission ordering regressions pass."
    }
  ],
  "executed_checks": [
    {
      "command": "timeout 35s node /workspace/scratch/indoor-runtime/node_modules/vitest/vitest.mjs run src/components/viewer/indoor-tracking/browser-motion-observations.test.ts --maxWorkers=1",
      "cwd": "/workspace/scratch/indoor-viewer-browser-motion/apps/web",
      "pass": 19,
      "fail": 0,
      "total_s": 1.67,
      "tests_ms": 77
    },
    {
      "command": "timeout 35s node /workspace/scratch/indoor-runtime/node_modules/vitest/vitest.mjs run src/components/viewer/indoor-tracking/indoor-tracking-panel.test.tsx --maxWorkers=1 -t 'same explicit click|pending motion permission|camera startup returns unavailable'",
      "cwd": "/workspace/scratch/indoor-viewer-browser-motion/apps/web",
      "pass": 3,
      "skipped": 6,
      "fail": 0,
      "total_s": 9.4,
      "tests_s": 1.05
    }
  ],
  "source_review": {
    "explicit_user_start_only": true,
    "motion_permission_invoked_synchronously_before_first_await_and_before_camera_start": true,
    "camera_start_not_awaiting_motion_permission_result": true,
    "raw_rotation_rate_units": "deg/s",
    "raw_acceleration_units": "m/s2",
    "raw_interval_and_event_timestamp_units": "ms",
    "event_timestamp_domain": "unknown; source-event timestamp not qualified acquisition",
    "receipt_clock": "actual browser performance value, receipt-only, no mapped acquisition/error bound",
    "nullable_and_nonfinite_fields": "unknown/failed with raw finite values and explicit missing/invalid fields; no zero synthesis",
    "raw_axes_alignment": "unqualified browser-device axes",
    "no_native_capture_ID_sample_pair_or_camera_imu_mapping": true,
    "no_backend_reactor_input_or_provider_pose": true,
    "logical_epoch_changes_on_rollback_visibility_restart": true,
    "stale_listener_and_generation_suppression": true,
    "pause_stop_readonly_unmount_detach": true,
    "real_shared_engine_and_bounded_journal_path": true,
    "journal_default_max_events": 30000,
    "journal_default_max_bytes": 8388608,
    "engine_dedup_id_cache_max": 4096,
    "journal_eviction_gaps_explicit": true,
    "journal_samples_own_independent_nested_copies": true,
    "new_motion_status_UI": "one compact line; no implementation metadata in user flow"
  },
  "limits": [
    "jsdom panel controls use mocked camera/WebXR and authored DeviceMotion events; real motion source and shared engine/journal execute.",
    "No physical iOS/Safari/Android/Surface permission, hidden delivery, sensor cadence or accuracy was tested.",
    "Motion observations remain diagnostics; source acquisition time, physical axes/extrinsics, camera pairing and calibration stay unqualified.",
    "No metric pose, walking heading, physical floor or compiled backend input is manufactured.",
    "The owner runs broader scoped tests, types and lint separately; this audit does not claim those gates."
  ],
  "remaining_blocking_findings": []
}

```
