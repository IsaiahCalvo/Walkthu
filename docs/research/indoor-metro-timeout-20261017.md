# Current-source Metro timeout investigation

The current ROOT app attempt (plan1e868108, session99814) passed the two new
camera guards, module types and55-file lint. Its Metro child reached the240s
verification cap with an owned file-map but no bundle/diagnostic. The whole app
attempt is still unfinished at this source investigation; this is no bundle,
Android or native runtime pass and does not establish the timeout's cause.

Installed primary sources explain how to locate the next attempt's delay:

| Observation hook | Actual installed call order |
| --- | --- |
| Before `Metro.runBuild` | Before Metro initialization |
| `onBegin` | After awaited `runMetro(config,{watch:false})`, before graph/build |
| `onProgress` | Transformation counters; no source-acquisition meaning |
| `onComplete` | After `output.build`, before `output.save` |
| Returned promise | After `metroServer.end()` in `finally` |

`metro/src/index.flow.js:309` implements that order. Its SHA256 is recorded below.
`DeltaBundler/WorkerFarm.js` loads the transformer inline when maxWorkers=1;
an event-loop timer can therefore be delayed by synchronous work. A missing
timer sample alone does not prove a deadlock. The current test keeps one worker.

Next: add bounded host-monotonic phase/counter observations and delegate the
unchanged reporter/resolver. Record reporter event types without arbitrary
messages/module paths. Preserve the240s failure; distinguish initialization,
graph/transform, save and shutdown before choosing a remedy. Do not alter native
900ms/5s deadlines, acquisition clocks, graph admission or production resolution.
No second Metro process or bundle was run for this investigation.

Read-only primary-source identities (SHA256):

- `metro/package.json`: eb7663377cf11103edf3e01b0e008989e9332f1ee09beb3401761b029442182d
- `metro/src/index.flow.js`: c94ba99cfbde23da39eb35f8ee1edd31a4160765882dabd5e17eaf590d41f8ae
- `metro/src/DeltaBundler/WorkerFarm.js`: f393bbf5b1c1a373de5b2f7e0c329c3bf07212600c9e3073031619ab2aa7a4c5
- `metro-file-map/src/index.js`: 3e19b6f5ea5a203d520dc9e7477c3849f1d7bef9b733d68247917c7081d5b9bc

Live follow-up plan051c66e5 reaches `onBegin` at2.819s but still reports
`dep_graph_loading` and progress0/0. `runMetro` returning does not establish
dependency-graph readiness; initialization can remain asynchronous. These are
partial host observations, not a terminal result or a demonstrated cause.

Read-only manifest analysis finds122 dependency installation roots whose union
has only4 ancestry-minimal roots. Combined default watchFolders may reduce that
further; production config was not executed for this count. Installed FileMap
index.js:172 performs exact-string Set deduplication, not ancestor pruning.
Watcher passes those roots to the crawler; node crawler index.js:112 recursively
searches every root, and its native-find path also passes every root. Repeated
nested roots can therefore repeat directory walks even when the output Map
deduplicates files. This is a concrete redundant-work candidate, not proof it
caused240s. After the frozen run, test an ancestry-pruned identical visibility
union with sibling-boundary/coverage controls; preserve resolver/ignore behavior,
native deadlines and the original failed attempt.
