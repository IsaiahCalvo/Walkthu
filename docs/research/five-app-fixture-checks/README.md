# Five full-v5 timeout fixtures: focused check and act correction

All **41 cases in the five unchanged suites pass at their original deadlines** on isolated source 4644375. No product defect or sole timeout cause was established. The complete web and shared Git trees at that baseline equal full-v5 source eb7f93d; all five original test blobs also match. Full v5 remains failed: 2,173 web cases passed, six failed, 572 shared passed. Its immutable receipt/log identities are retained in full-v5-history.json. The sixth deferred-viewer rAF fixture belongs to Activity and is outside this patch.

| Actual check | Outcome | Command wall | Whole-attempt wall / bound |
| --- | --- | ---: | ---: |
| Five unchanged suites, Node22, one worker |41/41 pass|54.778s|56.594s /300s|
| Two fixtures after RTL act import correction |7/7 pass|17.493s|36.783s /120s, including lint/cleanup|
| Lint on the two changed test files |exit0|16.776s|included above|

The unchanged cases that timed out in full v5 complete here in 20.223s for the 180,000-record archive fixture(original45s limit), 2.213s page-link reciprocal connection, 1.757s PDF native-Square edit, 0.916s home load-more and 0.527s optimistic category rename(each original5s). This establishes focused functional completion under these conditions, not product UI latency or a quiet-host benchmark. CPU4 was assigned to this lane while root types CPU1, native guest CPU0, JS CPU2 and Mono CPU3 were active or queued; shared host resources remained contended. No blanket case/hook timeout, global configuration or assertion changed.

The unchanged run exposed a concrete fixture warning in home-index.test.tsx hydration and use-template-editor-actions.test.tsx deferred saves: direct React `act` did not set Testing Library's React act environment while awaiting those operations. The only source change, b6cdeb0, imports the same `act` operation through `@testing-library/react`'s environment wrapper. The seven changed-suite cases retain all assertions, including server/client hydration equality, optimistic create/rename state and failed-save rollback. Their final log has no “not configured to support act” warning. This correction does **not** establish the cause of the earlier first-case timeouts or claim to solve host contention.

The other three test files and every product module remain unchanged. The archive retains its complete declared30min100Hz/180,000-record count, tiny-ring eviction and durable-prefix checks; the PDF test still uses the real PDF.js appearance/operator-list path. No sampled-down archive, mocked PDF renderer, broadened timeout or weakened accessible/behavior assertion was introduced. No full application gate was duplicated. Root owns the remaining build/client audit and eventual complete verification; focused passes do not replace full verify.

Separate commits preserve review boundaries: 1e32650 is the unchanged41 proof, b6cdeb0 is the two-import fixture correction, and this publication records final7 plus lint. Each results directory contains the exact actual command, Node22.23.3 executable identity, source SHA256/Git blobs, original log, process-group observations and wall limits. Both attempts have exit0, no timeout, source hashes unchanged during commands and no group members/owned children remaining. No device, browser, hardware or live tracking qualification follows.

The initial dependency-setup shell command was rejected before execution because it contained an rm-style cache-clear command. Setup was completed with cleanup scoped to this new worktree's own cache; no test ran in that rejected invocation. Dependencies use an isolated directory/workspace-link tree with immutable package-file hardlinks and a separate Vite cache; root/native trees were not edited.

The installed Next.js Vitest guide was read before the test edits. No app configuration, package/dependency version, production source, auth/RLS, customer data, phone lab/QR or inbox changes occurred. Initial receipt SHA256 `33ec588cad713e758223a251f178b7ebe41def6233b524ef9e20812ea79557dd`; final receipt `df26adf30f6a3c03d6fa97ec1f630d4f71d37fde5e7ee821fe2d7b7d3b065b1a`.
