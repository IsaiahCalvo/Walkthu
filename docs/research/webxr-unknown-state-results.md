# WebXR runtime quality and visibility validation

The actual viewer's optional WebXR provider previously used JavaScript truthiness for `XRPose.emulatedPosition`. A missing, zero or empty flag could therefore become conditional `tracking`. Missing or unrecognized session visibility also bypassed its hidden-session check. This change requires the runtime's declared states before accepting a fresh pose, and explicitly retires the previous pose when those states become unknown.

## Source basis and compatibility

Read the installed Next.js 16.2.10 Server and Client Components guide before editing. The provider remains a browser API leaf invoked by the existing client viewer, with no new dependency, permission request or hosting path.

The public [WebXR Device API](https://www.w3.org/TR/webxr/) was retrieved on 2026-10-16 (HTML SHA256 `9084c0f40f37edfa40ea3857c234012815d1f4ee86517e9251f139ff31be0bd8`, 1,529,653 bytes; external `/tmp/walkthu-webxr-spec.html`). Its [pose flag definition](https://www.w3.org/TR/webxr/#dom-xrpose-emulatedposition) specifies a boolean: false represents actively tracked 6DoF; true includes a computed offset. Its [visibility enum](https://www.w3.org/TR/webxr/#enumdef-xrvisibilitystate) declares `visible`, `visible-blurred` and `hidden`. The visible-blurred state affects scene focus/input and may throttle callbacks; it is not a declaration that positional tracking is emulated.

Exact `false` retains conditional tracking and exact `true` retains limited tracking. Both `visible` and `visible-blurred` remain compatible. Hidden, missing, malformed or unrecognized visibility invalidates on the visibility event and on every frame. A runtime or polyfill omitting either required field now abstains; that compatibility cost is intentional. This does not repair an external native host's incorrect transforms, calibration, quality reporting or clocks. A host that falsely reports valid flags still cannot be physically qualified by these checks.

## Loss and clock handling

Loss emits at most one invalidation for the retained pose, then clears it before notifying subscribers. Restoring visibility does not restore coordinates: a fresh valid runtime pose is required. Transitioning from tracked to explicitly emulated position also invalidates immediately before retaining the usual limited diagnostic. This prevents a repeated/backward prediction timestamp from causing that limited diagnostic to be rejected while the previous tracked position survives. Emulation is read once, validated and reused; a throwing getter follows the existing failed-frame/session cleanup path.

A loss is a current lifecycle fact. Its receipt-only envelope has unknown numeric source ordering (`clock.value: null`, mapping and error null), while its metadata retains the actual performance receipt, raw frame prediction if available, animation callback time, frame sequence and unchanged local-floor reference epoch. This avoids rejecting a loss because a runtime repeats or rolls back a predicted display timestamp, or because receipt clocks are coarsened. No timestamp, acquisition instant or world frame is invented to force ordering. Tracking poses retain their existing source-clock semantics. Loss does not make any pose eligible.

## Validation status

Source prepared in isolated worktree from `907f8ea`. After explicit parent CPU release, a serialized 90-second supervisor ran the focused provider test file and scoped provider/test ESLint. The initial source snapshot passed all 49 tests and scoped lint in 11.447 seconds. After a metadata-only refinement preserving the separately valid prediction on initially unknown/nonfinite-callback frames, the final unchanged source again passed all 49 tests (3.246 seconds wall; Vitest reported 204 ms test work) and scoped ESLint exited 0 with no output (5.829 seconds wall). Final supervisor time was 9.099 seconds. A post-exit `/proc` scan found no matching test/lint process. No test failed during this lane. Full web typechecking and integrated verification are left to the parent gate; they are not replaced by Vitest transpilation or scoped lint. Authored controls cover malformed initial flags/visibility, valid-to-unknown transitions, repeated unknown frames without stale coordinate re-emission, recovery only from a fresh pose, valid visible-blurred/emulated behavior, getter failures and actual shared-engine invalidation despite repeated/backward prediction or equal receipt clocks.

No browser, device, native host or physical accuracy qualification is claimed. Existing conditional qualification, null reported positional error, absent native build identity and unknown physical floor remain unchanged. No phone lab, QR, shared engine, viewer shell, radio, calibration, frame mapping or native source changed.


## Frozen source and evidence

- Final provider SHA256: `39d95f541d8174783a5a25a175e8a85fab5c481570f1f276d3799eb07924940c`.
- Final test SHA256: `d9e86a0b37636d23297f0784cc689641402228bf43d365b4b4cce807651ec4db`.
- Final focused test log: `/tmp/walkthu-webxr-unknown-final-check-0.log`, SHA256 `893d562d42e09894571c0a5ac058431c857e871a128aaa62b9563afe6e4b9b00`.
- Final scoped lint log: `/tmp/walkthu-webxr-unknown-final-check-1.log`, SHA256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` (empty successful output).
- Final supervisor receipt: `/tmp/walkthu-webxr-unknown-final-checks.json`, SHA256 `5d34923ac7227df2501f61a0cb9319ce042e4797d93a41d3e17f98f1db2fdaf8`.

Commands from `apps/web` used the existing cloud dependencies (no install):

```sh
node ../../node_modules/vitest/vitest.mjs run src/components/viewer/indoor-tracking/webxr-provider.test.ts --maxWorkers=1
node ../../node_modules/eslint/bin/eslint.js src/components/viewer/indoor-tracking/webxr-provider.ts src/components/viewer/indoor-tracking/webxr-provider.test.ts
```

Independent source review found the additional known-emulated transition ordering case before runtime; it was fixed within the same conservative lifecycle rule, then the final frozen source passed all focused controls. The review did not discover a physical sensor accuracy guarantee. The concrete next executable check is the parent's full integrated type/lint/test/build gate on the cherry-picked source; physical WebXR qualification remains separate and unavailable from authored mocks.


## Independent review and retained receipts

The independent source-only review checked runtime validation, actual engine admission rules and the earlier successful owner test/lint logs. It found the known-emulated transition ordering issue described above; the corrected source was reviewed before runtime. A separate final source addendum approved the metadata-only refinement. The reviewer performed no additional browser, hardware or test execution. Its pending-execution language below is historical: the matching final owner receipt that follows resolves that pending check. Full integrated typing/build remains the parent task.

Historical first-pass source/test snapshot: `bd579fd7c63f1ec361c8a35349bc6af9c04290e4341bf340c6799b25d3b79f9b` / `452bb8d5da46c22592aca3efe0182c7847296d3ce6f2d0358605ee463ae6d0e7`; first-pass receipt SHA256 `07714af5bb9ff2993de5c03cfe0d9554f3b3c8a0c8f424b5760eccecbe0ae533`. No prior failed test or compile outcome is replaced by a passing claim; this lane had no failed executions.

Independent source audit (SHA256 `e5a98f94a40ff7ad35897d612ebf7f2a3b92bbc41be1db12151069ed2274f68f`), preserved verbatim:

```json
{
  "schema": "walkthu-webxr-unknown-source-independent-audit-v1",
  "state": "pass",
  "source_sha256": "bd579fd7c63f1ec361c8a35349bc6af9c04290e4341bf340c6799b25d3b79f9b",
  "tests_sha256": "452bb8d5da46c22592aca3efe0182c7847296d3ce6f2d0358605ee463ae6d0e7",
  "method": "read-only independent source review; owner test and lint receipt/log hashes verified, no independent test/browser/device execution while parent CPU hold",
  "fixed_review_finding": "Exact emulatedPosition:true previously emitted only a predicted limited pose; repeated/backward target could reject it before retiring previous tracking. Corrected source emits null-order lifecycle loss first. Expanded actual-engine table covers absent/true \u00d7 repeated/backward predictions.",
  "source_review": {
    "boolean_exactness": "only false/true admitted; malformed/missing stays unknown",
    "visibility_exactness": "visible/visible-blurred admitted; hidden/malformed/missing invalidates on event and frame",
    "last_pose_retired_before_callbacks": true,
    "repeated_unknown_frames_do_not_reemit_retired_coordinates": true,
    "visibility_recovery_requires_fresh_valid_runtime_pose": true,
    "known_emulated_transition_invalidates_previous_tracking_before_limited_diagnostic": true,
    "loss_clock": "receipt-only with numeric ordering value null, no mapping/error; actual receipt/current frame prediction and callback/frame/reference identity retained in webXR metadata",
    "actual_engine_loss_admission": "validEnvelope accepts null numeric clock; sourceOrder bypasses unknown value; lost/nontracking invalidates prior registration/pose and queued predictions before any eligible pose can remain",
    "no_source_clock_manufacture_or_positional_qualification": true
  },
  "owner_execution_receipt": {
    "path": "/tmp/walkthu-webxr-unknown-checks.json",
    "sha256": "07714af5bb9ff2993de5c03cfe0d9554f3b3c8a0c8f424b5760eccecbe0ae533",
    "tests": 49,
    "test_exit": 0,
    "lint_exit": 0,
    "test_log_sha256": "dc6d27fc4cbc3861c47b8edb7a6b3045bf9b85ed28190575ce4cec40f0f16246",
    "lint_log_sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  },
  "primary_spec_sha256": "9084c0f40f37edfa40ea3857c234012815d1f4ee86517e9251f139ff31be0bd8",
  "blocking_findings": [],
  "limits": [
    "Source-only independent review; owner authored tests use fake XR/WebGL and actual shared engine, no physical WebXR/runtime/native accuracy proof.",
    "No global physical confidence, source acquisition timing, hidden delivery, calibration, world continuity or floor inference is qualified.",
    "Owner report still had pending-test wording when inspected and must update validation status before publication."
  ],
  "source_edits": false
}
```

Final source-only review addendum (SHA256 `dccbd3eeb27594b264469f2568a39a1f50e9a16b5236b5c3d3fed7bd84858840`), preserved verbatim:

```json
{
  "schema": "walkthu-webxr-unknown-final-source-addendum-v1",
  "state": "source-review-pass-final-execution-pending",
  "source_sha256": "39d95f541d8174783a5a25a175e8a85fab5c481570f1f276d3799eb07924940c",
  "tests_sha256": "d9e86a0b37636d23297f0784cc689641402228bf43d365b4b4cce807651ec4db",
  "historical_source_audit_sha256": "e5a98f94a40ff7ad35897d612ebf7f2a3b92bbc41be1db12151069ed2274f68f",
  "delta_review": {
    "status_uses_receipt_envelope_and_only_forwards_prediction_metadata": true,
    "initial_unknown_quality_preserves_raw_valid_prediction": true,
    "invalid_callback_time_also_preserves_separate_valid_prediction": true,
    "no_prediction_ordering_or_mapping_added_to_status": true,
    "exact_true_and_malformed_visibility_immediate_null_order_loss_unchanged": true
  },
  "execution_status": "Owner49-case test/lint receipt applies only earlier bd579fd7/452bb8d5 snapshot; final source requires matching focused rerun after parent CPU release. Reviewer executed no tests or browser.",
  "blocking_source_findings": [],
  "source_changes_by_reviewer": false
}
```

Final matching-source owner test/lint receipt (SHA256 `5d34923ac7227df2501f61a0cb9319ce042e4797d93a41d3e17f98f1db2fdaf8`), preserved verbatim:

```json
{
  "wall_cap_s": 90,
  "elapsed_s": 9.09937039099168,
  "source_sha256": {
    "apps/web/src/components/viewer/indoor-tracking/webxr-provider.ts": "39d95f541d8174783a5a25a175e8a85fab5c481570f1f276d3799eb07924940c",
    "apps/web/src/components/viewer/indoor-tracking/webxr-provider.test.ts": "d9e86a0b37636d23297f0784cc689641402228bf43d365b4b4cce807651ec4db"
  },
  "source_unchanged_after": true,
  "checks": [
    {
      "command": [
        "node",
        "/workspace/scratch/indoor-webxr-unknown-state/node_modules/vitest/vitest.mjs",
        "run",
        "src/components/viewer/indoor-tracking/webxr-provider.test.ts",
        "--maxWorkers=1"
      ],
      "cwd": "/workspace/scratch/indoor-webxr-unknown-state/apps/web",
      "exit_code": 0,
      "timed_out": false,
      "elapsed_s": 3.245595269007026,
      "log": "/tmp/walkthu-webxr-unknown-final-check-0.log",
      "sha256": "893d562d42e09894571c0a5ac058431c857e871a128aaa62b9563afe6e4b9b00"
    },
    {
      "command": [
        "node",
        "/workspace/scratch/indoor-webxr-unknown-state/node_modules/eslint/bin/eslint.js",
        "src/components/viewer/indoor-tracking/webxr-provider.ts",
        "src/components/viewer/indoor-tracking/webxr-provider.test.ts"
      ],
      "cwd": "/workspace/scratch/indoor-webxr-unknown-state/apps/web",
      "exit_code": 0,
      "timed_out": false,
      "elapsed_s": 5.8289905349956825,
      "log": "/tmp/walkthu-webxr-unknown-final-check-1.log",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    }
  ],
  "post_exit_matching_test_lint_processes": []
}
```
