# Page-link interaction and physical tracking

Source `c3567767` keeps an active native camera source alive when page-link mode
hides the location panel. The panel still cancels pending location taps and
blocks new camera/fix interactions while hidden. Disabled, readonly, owner or
walkthrough changes, unmount and explicit pause retain their authority guards.
The accepted OriginalFlow provider now uses the experimental native connected
label alongside ARCore and the older Basalt source.

The actual caller in `walkthrough-viewer.tsx` passes `pageLinks.active` as
`suspended`. Previously this caused native provider layout cleanup/recreation,
ingress refusal and an explicit stop effect. Source ownership now depends on the
current writable active viewer, independently of that interaction state. This
does not change source qualification, timing, estimator math, page topology or
physical fix semantics.

The regression composes the real `useViewerPageLinks` enter/navigate/exit flow,
real panel, actual web native-provider decoder and real shared engine/journal.
It registers through two explicit map taps, opens a pending third selection,
enters Link and browses a different linked sheet. The UI and pending picker hide,
the same native request keeps ingesting/recording, and exit restores the current
estimate on the original physical page without a new fix. Independent negative
cases retain disabled/readonly/unmount stop behavior while focused; existing
pause, loss, stale pose, asset revision and movement tests also pass.

Actual evidence, with original 5s case and 10s hook limits unchanged:

| Phase | Result | Post-receipt wall / whole allowance |
| --- | --- | --- |
| Baseline new regressions on unchanged panel | 2 failed, 3 passed, 8 skipped | 35.456401s / 120s |
| Both full focused panel files | 26/26 passed | 90.911752s / 180s |
| Two changed files, scoped ESLint | passed, exit0 | 35.111512s / 90s |

The baseline assertions observed a real native `stop` command on Link entry and
the missing OriginalFlow connected label. Those failures are retained, rather
than replaced by the final pass. Every attempt retained unchanged selected
source hashes and no remaining owned child/group at terminal observation.
Exact argv, working directory, limits, source hashes and cleanup are in the
phase JSON receipts; `.log` files retain the actual output. `results.json` adds
immutable Git blobs for the changed files and unchanged associated panel test.

The process used pinned Node22.23.3 and one Vitest worker on CPU2 while root full
verification occupied CPU1/4 and native assembly CPU0. Root reported superseding
the old full gate after focused tests; lint may overlap that transition. These
times are verification observations, not product UI latency or quiet-host
measurements. The executable byte hash was observed at publication, not captured
as a pre-run complete tool closure.

Authored native event fixtures run through actual provider ingress; they do not
prove a phone produced a candidate. No full types, combined gate, browser,
production build, native/Worker replay or hardware acquisition ran in this lane.
Root owns final combined verification after integration. Only the panel, its
native integration test and this new evidence folder were changed.
