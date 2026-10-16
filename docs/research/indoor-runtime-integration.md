# Actual viewer tracking and saved page links

Implemented October 15, 2026 America/New_York / October 16 UTC. Source checkpoint
`ce40de8` follows `4d8d367`, shared core `166a708`, actual viewer host `8a061b3`
(cherry-pick of `19cae6b`), and the separately frozen HARTH replay. This is actual
viewer/runtime code, not only a report or development mock. **The reliable
cross-device tracking Goal remains unfinished.**

## Delivered behavior

The actual `WalkthroughViewer` has Link immediately after Pin. Link mode captures
and restores the mounted PDF/image view, transform, zoom, scroll chain and
annotation selection. A selected page fits with four 28px visible / 44px hit
controls, real thumbnails, directional neighbor captions and a temporary scroll
hint. Pending physical floors, replacement, unlinking, loops, readonly and asset
revisions remain explicit. The standalone development route is retained; a
separate host fixture uses the **actual viewer, PDF renderer and image renderer**
with only authored public assets.

Links now persist locally in IndexedDB, scoped to owner/walkthrough. This is a
browser-local bucket, not authentication or server/shared storage. Save checks
versions in a single readwrite transaction. Conflict, unavailable/quota storage,
invalid graphs and replaced assets are visible. Public/readonly views never
access local buckets. Current-asset PDF metadata must finish before load/reset;
a temporary one-page enumeration cannot authorize deleting valid later-page
links. Cosmetic/node-count/signed-URL refreshes do not erase unsaved session
links. Discarding a valid stale graph requires an explicit button. Async save
requests do not announce completed connections before their outcome.

The actual viewer also has a compact Location control, explicit “I am here”,
independent pause/resume and an optional camera-motion provider. Selection moves
to a compact bottom card; the control is contained in the actual viewport,
including its reserved notes/sidebar rail. Annotation listeners relinquish
ownership while selecting physical position. Browsing/linking/annotating a page
never emits a present-location fix.

`IndoorTrackingEngine` consumes metric provider translation and explicit fixes;
it does not integrate phone yaw or a toy IMU estimator. Two current fixes on the
same page/asset and physical level determine an assumed pixel-space similarity.
Unrotated source dimensions and handedness are preserved; later fixes correct
translation forward. Unknown error stays unknown. Loss, stale sources, build /
frame / clock changes, vertical excursions, revision replacement and conflicting
providers can remove the estimate. Relative pressure is not floor-count truth.
No page adjacency is used as metric registration or true north.

The optional **real WebXR lifecycle adapter** requests user-consented immersive
AR, local-floor and a usable DOM overlay, creates an XR-compatible layer, emits
metric local translation, and owns reset/loss/stop/GL cleanup. Availability is
runtime-gated; absence does not create a marker. The current primary WebXR spec
separates rAF callback time, optional predicted display time and actual receipt;
the adapter preserves all three and their frame/session identity. Prediction
poses wait until their target matures. An explicit experimental receipt-only
tier can use conditional display poses when source time is absent; its freshness
guard bounds **receipt age, not acquisition age**. Default core settings reject
both experimental timing tiers. Native build and provider error remain unknown.
See the provider README for primary URLs, served revisions and checksums.

A bounded raw journal retains original events, extra WebXR clock metadata and
engine decisions. Its optional **Save local session** downloads locally; it
uploads nothing. The 30,000-event / 8MiB record budget has explicit eviction,
serialization-failure and gap accounting. This does not guarantee complete
30-minute raw history or background capture. A new local runner replays retained
events through the actual core and compares every decision/final snapshot,
refusing to call incomplete history an exact replay.

Original code in the new shared indoor, viewer indoor-tracking/page-links and
activity/runtime experiment directories carries MIT notices. The original page
link model has an MIT SPDX notice pointing to its included license. Existing
application code, dependencies and dataset rights are not relicensed.

## Actual validation

- **178 shared tests pass**, including 35 engine, 15 activity, 34 phone-boundary
  and 12 journal checks alongside 82 existing tests. Shared build passes.
- **116 focused web tests pass** across 11 files. A final 16-test hook rerun and
  scoped/full ESLint pass after explicitly listing stable React setters in
  callback dependencies. Shared/web/mobile typechecks pass.
- All **13 aggregate gates pass: 233 Python + 21 Node = 254 focused checks**,
  existing authored fixtures, the unchanged 420-case matrix and 500 toy fusion
  runs. This aggregate invocation did not rerun the unchanged full IPIN logs.
- Chromium **147.0.7727.15** / installed Playwright: desktop 1504×1046 and mobile
  390×844 exercise actual viewer/PDF/provider/core using **fake XR hardware**.
  Two explicit fixes produce the expected subsequent projection; timing/error
  stay unknown; linking/navigating another sheet preserves the physical fix;
  hidden/lost pose removes the estimate and Pause ends/disposes exactly once.
  A separate XR-absent mobile scenario records a manual fix without inventing
  a marker. Cards/selection fit the viewport and chosen points remain uncovered.
  All three final scenarios pass with zero page errors.
- A separate actual-browser page-link run proves IndexedDB commit and reload in
  both viewport sizes, mounted-node/transform restoration, readonly and revision
  exit. Unit tests exercise concurrent version conflicts and failed commits;
  this does not claim a physical two-device shared-storage test.
- Actual-viewer synthetic journals replay **161/161 desktop** and **159/159
  mobile** decisions exactly with identical final snapshots. Strict defaults
  have no page estimate. Three negative controls—missing history, changed
  decision and changed final pose—each fail as intended. Raw synthetic journals
  stay outside Git; only aggregate results and authored screenshots are saved.
- Required full gate:
  `VITEST_MAX_WORKERS=2 timeout --signal=TERM 300s npm run verify` passes all
  178 shared tests, observes four failures in unchanged
  `annotation-mutation-postgres.test.ts` and three in unchanged
  `audio-rollout-postgres.test.ts`, then reaches the 300-second limit (**124**)
  before the web suite finishes. Failure summaries include timeouts; no complete
  failure-stack diagnosis or full-app pass is claimed. Mobile tests, bundle
  audit, full-gate typechecks/build and production build/bundle gates were not
  reached. Independently run typechecks/lint/shared build above did pass.

Exact logs, current source hashes and aggregate artifacts are in
[`indoor-runtime/validation.json`](indoor-runtime/validation.json). Browser source
was unchanged in behavior afterward; only explicit stable React setter
memoization dependencies, license comments and the independent replay runner
were added after the final browser capture. Hook tests and full lint were rerun.
The temporary local Next root override used for symlinked dependencies was
restored byte-for-byte before commit. Corrupt generated dev route types were
moved outside the checkout, then `next typegen` regenerated clean route types
before typechecking. No production config workaround is committed.

## Real evidence and failures retained

The separate fixed HARTH replay actually evaluated **756,019 samples** from four
checksummed author-v1.2 subjects, with disjoint declared train/held-out IDs and
unchanged thresholds. Held-out walking activation is **89.31%**, but
cycling-standing false activation is **86.88%**. That cue cannot authorize
walking, signed heading or displacement. The TypeScript port matched the frozen
Python across 11 authored differential cases / 5,900 samples / 1,182 emissions;
JavaScript explicitly rejects unsafe integer sample indices. This is software
parity, not transfer from back-mounted HARTH to arbitrary handheld carry.
See [actual activity methods/results](motion-activity-results.md).

The HAPT website-only CC BY4 conclusion is superseded. Downloaded README v2.1
says “Any commercial use is prohibited”; sensor evaluation was stopped rather
than treating that conflict as cleared. No HAPT performance metric is claimed.
See [the rights finding](hapt-activity-results.md).

The already supplied private phone recording was read locally, not re-requested:
**6,567 raw events; 6,555 sensor candidates and 12 ignored non-sensor records**.
The new phone adapter preserves native/receipt clocks, raw units/frame identity,
SI conversion, correlated channels and unknown native binary. No native
observation acquired a fabricated session mapping. All 1,613 accelerometer
activity inputs stay cadence-unqualified; the approximately 20Hz recorder was
not relabelled 50Hz. No location or pose truth was invented. Only counts,
source/input hashes and qualification states are committed; raw values,
coordinates, trace identifiers and customer plans remain private.

## Limits and next executable task

This delivers a usable **conditional software path** and actual-viewer links,
not qualified room/hallway/floor accuracy across iPhone, Android and Surface.
The existing Expo Go phone lab/QR remains the v0.3 recorder and was not republished.
No inbox access/capacity, database/RLS, billing, production or customer documents
changed. Camera capture is optional; no new owner walk is required for continued
cloud implementation or replay.

The critical unsolved piece is a defensible automatic motion source across the
owner's free iPhone/Expo Go workflow and arbitrary carry. Current inertial axes
retain two signs; periodic movement can be stationary handling/cycling; magnetic
revisits remain aliased or sparse-label unscorable. Stock Expo Go cannot gain a
custom ARKit native module from a JavaScript update. Absence of browser WebXR
is not proof no other free camera path exists. Continue the parallel primary
source investigation of free browser/Expo camera-frame + licensed OSS VIO
engines and dense public pose evidence, then implement the smallest executable
permitted estimator/replay slice. Keep unavailable/unknown states until that
source is justified. Investigating a missing implementation is work to do,
not automatically a reason to declare the Goal blocked.
