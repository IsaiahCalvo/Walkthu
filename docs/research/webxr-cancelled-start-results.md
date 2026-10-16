# WebXR cancelled-start ownership and restart

Cancelling an actual viewer WebXR start previously left its caller waiting for an unresolved platform permission, XR-compatible graphics or reference-space promise. The shared `starting` boolean also prevented a new attempt until the old continuation finished. This provider change settles the cancelled caller promptly and gives each start its own admission token.

## Implementation and scope

Prepared in an isolated checkout of `504746fd061a0f27fadb37f53abc7e4668280f0c`, after reading AGENTS.md, parallel ownership rules and the installed Next.js 16.2.10 Server and Client Components guide. Only the existing provider/test and this additive report changed. The earlier unknown-state/loss handling is preserved.

A start calls native `requestSession` synchronously inside the user gesture, then races initialization against its own caller-cancellation promise. `stop()` advances the generation, clears the pending token and resolves that caller false before any asynchronous native cleanup. The native permission UI or promise is not cancelled by this operation. When a cancelled request eventually yields a session, the provider requests that session's end once and attaches no frame callbacks. When graphics or reference initialization settles late, disposed/active identity checks prevent it from scheduling or updating the new session. Old failures emit no new status, and an old finally block can release only its own token.

Disposing an acquired session also settles its pending start. This covers browser session end or context loss during initialization. Listener/RAF/GL disposal remains immediate and idempotent; it cannot dispose a newer active record. A native `session.end()` promise can itself remain pending: in that case `stop()` cleanup may remain pending, while the old start caller is already settled and a new attempt is admitted. The provider does not claim native session termination succeeded merely because its end was requested.

No permission requirement, capability support, source clock, frame epoch, calibration, coordinate transformation or pose qualification was invented or relaxed. No panel, shared engine, phone lab, QR, inbox or production change is included. The separate panel/registration integration belongs to its own owner.

## Actual focused checks

After parent verified the interrupted broad gate had no live worker, a serialized 120-second supervisor ran the focused provider tests and scoped ESLint with existing dependencies. All 57 authored tests passed (3.818 seconds wall; Vitest test work 615 ms), and scoped lint exited 0 with empty output (8.475 seconds wall). Supervisor elapsed time was 12.298 seconds. A subsequent `/proc` scan found no matching Vitest/ESLint processes. No failed test or compile attempt occurred in this lane.

The original 49 quality/lifecycle/actual shared-engine controls remain. Eight added controls exercise:

- Unresolved permission, graphics and reference stages: stop settles the old caller before native rejection; a newer successful start stays active when that old rejection finally arrives.
- Each of those three stages resolving late while the newer start remains pending: the old session is ended once, old callbacks stay empty, and old finally cannot release the new admission token. The new attempt succeeds only when its own request resolves.
- Browser session end while graphics stays unresolved: the start settles false and GL is disposed without requesting a redundant native session end.
- Unresolved native end cleanup: the cancelled start still settles false, another session starts, and eventual old cleanup cannot end it.

These are authored deferred promises and fake XR/WebGL implementations executed through the actual provider. They do not establish native prompt cancellation, browser/device compatibility, physical sensor accuracy or hardware timing. No browser replay, full web typecheck or production build ran in this lane; those remain the parent's integrated gate.

## Frozen evidence

Final provider SHA256: `2c19209de26cbe51a92a8cfba46c6cd2b123439a7c7cecaa7391dde592c3f576`.

Final test SHA256: `d3c729a2f40ebc4e94cc3cd47e065159d913e2bd8c40f2805e9424f91845ee3f`.

Focused test log `/tmp/walkthu-webxr-cancel-tests-1.log`, SHA256 `ba44bf8afb7f5f2c866c908ae1d23939885ef89c4ee1b696484a0ed3c298d8bf`.

Scoped lint log `/tmp/walkthu-webxr-cancel-lint-1.log`, SHA256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`.

Exact owner check receipt `/tmp/walkthu-webxr-cancel-checks-1.json`, SHA256 `f28ba30b90dc19db342da213465a94e1420752123407da29293cdf3ae5b8ed28`, preserved below. Source-only independent review is being coordinated separately by the parent; this report does not substitute the owner execution for an independent review. The next integrated check is the parent panel/progress consumer test and full gate on the cherry-picked source.

```json
{
  "wall_cap_s": 120,
  "elapsed_s": 12.298177197997575,
  "checks": [
    {
      "command": [
        "node",
        "/workspace/scratch/indoor-webxr-start-cancel/node_modules/vitest/vitest.mjs",
        "run",
        "src/components/viewer/indoor-tracking/webxr-provider.test.ts",
        "--maxWorkers=1"
      ],
      "exit_code": 0,
      "timed_out": false,
      "elapsed_s": 3.817631045007147,
      "log": "/tmp/walkthu-webxr-cancel-tests-1.log",
      "sha256": "ba44bf8afb7f5f2c866c908ae1d23939885ef89c4ee1b696484a0ed3c298d8bf"
    },
    {
      "command": [
        "node",
        "/workspace/scratch/indoor-webxr-start-cancel/node_modules/eslint/bin/eslint.js",
        "src/components/viewer/indoor-tracking/webxr-provider.ts",
        "src/components/viewer/indoor-tracking/webxr-provider.test.ts"
      ],
      "exit_code": 0,
      "timed_out": false,
      "elapsed_s": 8.47531115199672,
      "log": "/tmp/walkthu-webxr-cancel-lint-1.log",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
    }
  ],
  "post_exit_matching_processes": [],
  "source_sha256": {
    "apps/web/src/components/viewer/indoor-tracking/webxr-provider.ts": "2c19209de26cbe51a92a8cfba46c6cd2b123439a7c7cecaa7391dde592c3f576",
    "apps/web/src/components/viewer/indoor-tracking/webxr-provider.test.ts": "d3c729a2f40ebc4e94cc3cd47e065159d913e2bd8c40f2805e9424f91845ee3f"
  }
}
```
