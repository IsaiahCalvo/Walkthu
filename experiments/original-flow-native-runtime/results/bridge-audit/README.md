# Original Flow string bridge audit

Read-only review ofd28a332d found a concrete artificial stream-lifetime limit in `bridge-factory.mjs`. `progressCount` increments over the entire binding lifetime; the post wrapper changes `currentRequestId` but never resets that count. The WebView emits five page progress messages for each normal process RPC even without Worker progress. A valid healthy stream therefore eventually retires solely from diagnostic volume.

`progress-lifetime.mjs` executes the real exported bridge binding, factory, WebView receive loop and retirement. Its session is explicitly injected: no estimator/Worker/camera is mocked into a qualification claim. Actual result:101 of130 sequential process calls fulfilled; call102 reached the injected processor but the512-message lifetime cap closed its response. The control asserts this known failure, so its exit0 means the counterexample reproduced, not that the product passed. Original source hashes stayed identical.

Owner and parent received the finding. The minimal correction is per-active-RPC accounting reset before delivering a new request, preserving finite message limits, current context/ID admission and closed-channel behavior. No product files were edited by this reviewer. This publication records the original blocker; any subsequent corrected source and repeat control require their own explicit result.

The review also inspected actual one-flight Worker/bridge deadlines, pending-create retirement, bounded string copies, result/receipt separation, source-owner close order, view failure/unmount and closed-channel retirement witness. No additional concrete blocker was established. Repeated JSON copies and multiple cross-realm progress events have cost, but no actual measured cost or latency causality is claimed. ABI disposal confirmation remains distinct from merely requesting Worker termination, and source/host clocks are not subtracted across realms.

See `review.json` for exact command, source hashes, actual execution-tool wall scope and limits. Root/JS own corrected source and future actual native WebView execution.
