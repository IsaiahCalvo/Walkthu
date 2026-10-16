# Actual-viewer camera observations and causal odometry evidence

The actual viewer now has a free, opt-in browser camera path on devices without
WebXR: **video → Canvas pixels → genuine pinned FAST/Lucas–Kanade features →
bounded local observation journal**. It does not estimate position or walking
heading. Camera image/feature availability is a separate `camera` signal; it
never makes the metric `vio` provider available. Existing present-location fixes,
audio, annotations and page linking retain their separate meanings.

The existing Camera motion action still attempts WebXR. An unsupported result
offers a separate **Check camera observations** action; it never automatically
opens another camera or prompts during ordinary page viewing. Pause, readonly,
inactive viewer and unmount release observation capture. The expanded location
card and position picker now sit above the floating tool dock; contextual text
replaces a repeated generic camera paragraph. No lab, stable QR, deployment,
backend, schema, access/capacity or production behavior was published in this
browser checkpoint. A later [compatible optional phone update](phone-camera-release.md)
is now live through the same lab URL and QR; it does not deploy the parent viewer.

## Implementation and provenance

`browser-camera-frames.ts` uses real `getUserMedia` with `audio: false`, bounded
640×480/15 FPS negotiation, inline muted video, video-frame callbacks and Canvas
readback. The fallback uses a separately labeled, weaker animation-frame/media
timeline. Output pixels have one exact uniform resize/padding transform. Camera
calibration, sensor-to-presented rotation and native capture frame IDs stay
unknown. Output RGBA arrays are owned snapshots; they are never journaled or
uploaded. Source and output geometry, callback IDs, frame epochs and clocks are
retained separately. See its adjacent `camera-frame-source.md` for the contract.

`camera-observations.ts` connects that boundary to the actual portable
`experiments/visual-features/tracker.js`. The pinned upstream subset is genuine
JSfeat, with its MIT, historical BSD/Intel and embedded notices retained. It
tracks at most 80 points, keeps one previous image/pyramid and returns unknown
on lost texture, repeated pixels with unknown native capture identity, gaps,
clock rollback or source changes. No pixel flow is converted to metres or phone
yaw. The local journal retains bounded pixel correspondences, quality counts,
raw metadata, source-clock/frame provenance and decisions, without images or
device settings/identifiers. Its existing 8 MiB/event limits and explicit gaps
apply; this is not a promise to retain a complete 30-minute trace.

Receipt, callback, media, presentation, predicted display and optional capture
timestamps are separate. Same-clock subtraction does not establish acquisition
latency or an error bound. The engine envelope remains receipt-only with null
mapping/error, even when the raw boundary can subtract its explicit performance
origin. The source's optional reported capture time stays unqualified. A JS
callback ordinal and the browser composition counter are not native frame IDs.

Independent integration review found and fixed four defects before final checks:

- A changing image callback ID was being used as a stable coordinate-frame ID,
  which would reseed every frame. The two identities are now separate.
- Recycled upstream FAST scratch could alter feature seeds after unrelated
  calls. Fresh bounded scratch allocation preserves vendor bytes and causal
  prefixes; allocation cost still needs phone qualification.
- Null optional clocks or malformed pixel buffers could erase/avoid advancing
  numeric watermarks. Fixed-slot watermarks now reject the later rollback.
- An old consumer rejection could overwrite a newer capture epoch, and raw-frame
  availability could overwrite feature-unknown status. Both now preserve loss.
  Restart fails closed while an old consumer promise remains pending.

Original capture/consumer code is covered by the adjacent MIT license; the
browser check has `scripts/INDOOR-CAMERA-LICENSE`. Dependency/data rights stay
separate. No customer imagery, private trace or new phone recording was read.

## Actual verification

The reviewable validation manifest and logs are in `camera-observation/`.
Current focused results are 179 shared tests, 141 web viewer/page-link tests,
20 genuine-upstream frontend tests, source-byte verification and 16 independently
rerun RGB-D tests. Strict frontend declaration checking also passed. Final
shared/web/mobile types, shared build and lint pass. Required full verify ran
with two workers and a 300-second limit: 179 shared tests pass; seven failures
were observed in three unchanged PostgreSQL suites before timeout124. The web
suite did not complete, so no full failure-stack diagnosis, downstream mobile
tests/bundle/production build or full-app pass is claimed. A prior default-worker
verify started automatically after the successful lint stage and was stopped
at web startup before this bounded repeat. Exact outcomes are in the manifest.

The new browser check runs the actual viewer, PDF renderer, video element,
Canvas readback, video-frame callbacks, JSfeat, engine and local journal in
Chromium 147 at 1504×1046 and 390×844. Its camera is an authored animated Canvas
stream supplied at the native media boundary. Both cases pass; controls fit and
are unobscured, capture requests no audio, Pause stops the track exactly once,
and camera observations never create a provider pose or location marker. Every
capture timestamp is absent/unknown in these fixtures. This is executable browser
integration evidence, not a physical iPhone permission, camera or accuracy test.

The existing three actual-viewer XR/manual scenarios also pass again, with
simulated XR hardware and zero page errors. Saved camera journals reproduce
**24/24 desktop and 28/28 mobile** decisions plus final snapshots exactly through
the actual shared engine; strict mode also remains without a page estimate.
These synthetic journals stay outside Git. Only aggregate results/hashes and
synthetic UI screenshots are retained.

The parent staged diff check reports upstream CRLF/trailing whitespace in the
byte-exact vendor subset and final blank lines in verbatim command logs. Those
bytes were deliberately retained for source verification. The committed diff
check excluding only `experiments/visual-features/vendor/**` and the captured
`camera-observation/*.log` files passes; no source-code formatting error was
ignored. Earlier agent `git diff --check` results preceded staging new files and
therefore did not check those untracked vendor/log files.

Two local server setup attempts failed on missing public Supabase configuration;
no credential was requested. The successful server used a loopback Supabase URL
and a deliberately nonfunctional synthetic public key, with no session cookies.
The actual dev fixture is local synthetic content, not a customer upload. A
temporary Turbopack root adjustment for externally symlinked installed packages
was restored byte-for-byte after browser execution. No production configuration
change is included.

## Real estimator results and next implementation

The separate [RGB-D estimator](rgbd-odometry-results.md) actually derives metric
camera motion from past depth/KLT/PnP on two checksummed CC BY 4.0 TUM recordings.
Its short first desk segment has 0.0805 m RMSE over 179 queries, but repeated
reinitialization prevents a continuous-route claim. Frozen RGB falsely remains
available on 594/613 desk queries with 1.3976 m first-origin RMSE. Planar first-
origin error is unknown because no eligible past ground-truth anchor exists.
These failures are preserved; this estimator is not promoted into the live app.

A separately versioned RGB-D follow-up is implementing conservative frame
freshness and stable-origin continuity, with an untouched public sequence.
An independent RGB-only essential/triangulation/PnP lane is also running; its
early actual results and rotation-only controls show substantial false motion
and drift, so it likewise cannot become a qualified provider merely by emitting
many poses. Full reports, final hashes and failed controls must remain durable.

The free stock-Go source route is concrete: CameraView → GL camera texture →
bounded readPixels → this JS frontend, alongside native IMU. An optional/default-
off lab implementation is underway in an isolated lane; it is not published and
does not change the existing QR. Its API lacks native camera acquisition time,
native frame ID and calibration, so texture creation or readback success cannot
qualify VIO. Read [the exact Expo source investigation](expo-camera-motion-next.md)
and [the browser/VIO investigation](free-browser-vio-next.md).

The reliable cross-device tracking Goal remains open. Next executable work is
to finish/audit those causal estimator and native capture lanes, retain their
negative evidence, and qualify a defensible visual-frame/gravity/scale adapter
before any unknown-scale output is sent to the metric `xM` provider contract.
Neither page adjacency, raw yaw, image-flow availability nor an unavailable new
owner walk supplies the missing qualification. The paused hourly automation
remains paused; this work is Goal-driven.
