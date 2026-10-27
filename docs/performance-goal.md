# Instant page and workspace response

Isaiah's goal is for every page refresh and Notes, Media, Audio, and Summary
open/close/save/open interaction to finish in under 50 ms. This is an ongoing
performance target, not a promise that a network request finishes within 50 ms.

For each significant performance change, capture a baseline and repeat the
entire matrix under identical conditions before accepting the change. Report
p50, p95, maximum, sample count, errors, and the exact source/build measured.
Do not substitute a loading shell, empty panel, sign-in redirect, or development
save acknowledgement for usable owner content or acknowledged cloud saving.

## Repeatable matrix

Use the paired Node 22 and bundled headless Chromium, without a browser channel,
executable override, personal profile, or disabled TLS verification. Keep inherited
proxy/CA settings. Run serially at desktop 1365×900 and touch 390×844, CPU 1×,
no artificial network throttle. Separate loopback from hosted network results.
Exclude one warmup and retain all ten measured samples, including slow samples.

| Surface | Required coverage |
| --- | --- |
| Home | Guest; signed-in Index, Templates, Settings |
| Authentication | Sign-in; create-account rendering without submission |
| Walkthrough | Authorized refresh, restored sheet, cold and warmed navigation |
| Public share | Valid authorized read-only share; revoked/invalid share separately |
| Invitation | Render only; never accept an invitation as a benchmark |
| Notes | Cold native-ready open; repeat open/close; text/drawing/table/list; recovered refresh |
| Media | Empty and populated; decoded image/video; open/close; upload continuity |
| Audio | Playable recording and loaded transcript; cancellation/reopen; URL expiry |
| Summary | Loaded summary; open/close; edit/draft/save/reopen |
| Saving | Local recovery latency separately from canonical server acknowledgement |

Navigation timings start at navigation start; report TTFB, FCP, load, and first
painted usable content. Panel timings start at the captured trusted click and
finish after ready controls/content have reached a paint frame. Also record
request starts/completions to expose intentional waits. A fresh context measures
cold cache; repeated refresh/open in the same context measures warm behavior.

The current cloud driver is `/workspace/work/performance/benchmark.cjs`:

```
PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright \
  /workspace/.tools/notes-node/node_modules/node/bin/node \
  /workspace/work/performance/benchmark.cjs PHASE --populated
```

It uses the production app on port 3100 for guest route refreshes and the actual
native editor in the isolated development integration fixture on port 3000.
The populated fixture uses generated PNG images, a WebM video, an eight-second
PCM recording, transcript, summary, and a canonical native Notes document.
Readiness requires a decoded image, playable audio with transcript, and visible
summary content. Fixture media URLs and context responses use local test adapters;
they do not certify hosted authorization, uploads, or cloud acknowledgements.

The paired panel sequence contains a cold native Notes open, a repeat Notes open,
and first Media/Audio/Summary opens in each fresh context. The historical JSON
key `warm` contains those first populated panel opens too; label them accurately.
Additional warmed Media/Audio/Summary opens run after that original paired
sequence and are reported separately. Authorized page states remain unmeasured
when the cloud runtime has no authorized session. Production development fixtures
remain 404. These limited samples must never certify the whole matrix.

Do not mint owner sessions, read personal browser files, create accounts, relax
authorization, retain credentials in reports, or erase user notes/drafts to gain
benchmark coverage. Mark unavailable authorized coverage explicitly.

## Correctness and integration

Preserve source-ready gating, canonical Notes validation, read-only boundaries,
serialized saves, recovery drafts, and honest Saved acknowledgements. Hidden
media must not play in the background. Code preloading contains no private data.
Performance-only presentation/loading improvements use existing agent tool
permissions; no new tool or delegated-authentication claim is needed.

Current result evidence lives in `/workspace/work/performance/`. The 50 ms goal
remains open until every required state has current passing measurements.

## Current optimization batches

The first measured batch removes the active-viewer's intentional four-second
saved-detail wait, overlaps React/native editor loading, preloads code on Notes
intent, caches unchanged validated native snapshots, retains visited media, and
repairs audio cancellation/cleanup. Owner authorization and canonical saving
remain required.

The second measured batch compacts native ES-library whitespace before content
hashing, gives only hashed native JavaScript immutable public caching, and
avoids loading a closed media viewer. Fixed runtime entry/CSS paths revalidate;
private documents, signed URLs, and API responses receive no new cache rule.
A populated read-only fixture also exposed and corrected Summary edit controls.

All generated media and summary content are self-contained synthetic test data.
Asset identities live in `/workspace/work/performance/assets/manifest.json`;
local decoded media and actual playback are checked, not just placeholder DOM.
No user must supply a recording, transcript, summary, password, or personal
browser state for this test matrix.

The third measured batch memoizes the retained Media component with normal
prop equality. Internal upload/carousel state, viewer read-only context, active
transitions, and replacement media arrays still update. Its purpose is to avoid
reconciling unchanged hidden Media during other workspace updates; the complete
matrix must establish the benefit rather than assuming it from the code change.

The final adjacent-pair comparison is
`/workspace/work/performance/paired-benchmark.cjs`: independent Before/After
servers, balanced AB/BA order, equal excluded warmups, all ten samples retained.
Earlier sequential and pre-memo reports remain preserved, including slower
results. An isolated Audio comparison and a single instrumented native startup
profile are diagnostics, not substitutes for the complete matrix. The generated
audio is a tone; its authored transcript/summary test display, not AI accuracy.
