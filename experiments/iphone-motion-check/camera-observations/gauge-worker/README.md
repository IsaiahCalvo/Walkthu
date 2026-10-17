# Isolated optional camera geometry

The recorder's React Native JS context runs only the existing bounded camera
frontend and this host bridge. `NativeCameraGaugePanel` imports neither the real
consumer nor the old synchronous controller. The real consumer and one actual
tracker live inside the separately bundled local WebView JavaScript program.
Promises on the recorder thread are not used as a replacement for isolation.

SDK57's documented stock-Go WebView contract is13.16.1. The exact matching JS
package is declared/locked with its verified registry SRI. Isolated exports can
select its already verified extracted package using `WALKTHU_GAUGE_WEBVIEW_PATH`;
old installed dependencies are untouched. Native resolution is guarded after
camera opt-in: some Android Go experiences do not expose the enforcing native
module. Missing host, load/error/process death, timeout and unsupported state
withdraw geometry while ordinary motion/camera summaries continue. A JavaScript
ready handshake establishes only this loaded JS context, not camera calibration
or native acquisition. Physical Go execution remains unqualified.

The local HTML has a closed CSP, no network or camera/image API, and accepts only
bounded plain DTO messages. Main captures an immutable producer scope before
reads and sends one read at a time, with a32-read total FIFO. Every raw ordinal,
source frame, pixel transform and original receipt is retained; no skipping or
rebasing. Overflow or8s acknowledgment timeout withdraws. The worker owns a
**bridge clone** of the held producer declaration, explicitly labelled as such;
this is not cross-realm object identity or a native runtime attestation.

The worker constructs `createLiveGaugeConsumer` itself. No caller pose, seed,
registration or opaque fix ticket crosses the bridge. Main independently checks
its actual estimator source/owner/request sequence/model/processing hash and
original receipt, plus finite internally consistent relative camera transform.
Only a current result within1s may appear. Backlog/late results are explicit
lagging with no current gauge; a displayed result expires after1s or immediately
when another read arrives. Worker processing time uses its own clock and never
replaces source acquisition/receipt provenance. Metres, up, floor, walking
heading and native capture/frame identity remain unknown.

Stop/background/source cleanup withdraw host authority synchronously before
camera disposal, clears the queue/timers and rejects later old-context results.
A synchronous worker solver cannot be interrupted by a queued close message;
unmount destroys the managed view and old results have no authority meanwhile.
No immediate native CPU-preemption or native-process lifetime claim is made.
At most64 source generations belong to one host lifetime. A replacement begins
with a new immutable local owner and no old fix/pose authority.

`build-worker.mjs` uses the existing pinned esbuild0.28.1 to produce a browser
IIFE, embeds all camera/JSFeat/OpenCV/LK/ORB/WebView MIT notices, and records exact
source hashes in `worker-source.json`. The generated program contains source
code only, never captured sensor/position/frame data. Old synchronous160/320
proofs and the unpublished v0.5 artifact remain preserved, **held for deployment**
because a real causal benchmark found2.5s recorder-thread geometry blocking.

Actual first build+19 authored strict controls pass (Bash5.87s,127 inputs held,
sampled combined110.8MB below512MiB, OOM0), including genuine internal
bootstrap/PnP, independent source checks, malformed/foreign/reflected/misframed
results, FIFO, expiry, timeout, source replacement, shutdown and guarded native
initialization. These Node controls do not prove physical offload; an actual
isolated-thread causal replay and current Metro export remain required. First
build warnings (missing unused mobile tsconfig base and Node typeless generated
ESM.js) are preserved with the actual result, not suppressed after the fact.
