# Hydration-safe saved viewer state

The saved viewer transform used to be read in a lazy state initializer. On the
server `readViewerSession` returns null because session storage is unavailable.
During hydration the same initializer read the browser's saved transform, tool,
zoom mode and browsed page. The resulting first client canvas differed from the
server canvas. This affected ordinary reloads with a previously saved view.

The parent reproduced the failure in the actual viewer host browser before this
fix, on feature checkpoint `2441aa4`: the new console-error assertion failed at
`scripts/check-page-link-host-browser.cjs:102`. Its authored fixture restored an
X translation of 208 pixels while SSR rendered zero. This is viewer navigation
state, not a physical indoor position or a customer recording.

## Change

Both the server and the first client render now use the existing default view.
The browser reads the existing validated session cache in a layout effect. An
explicit walkthrough scope and readiness state lets the transform, tool and
active-page hooks apply that snapshot once per scope. The canvas remains mounted.
Readonly mode still normalizes mutation tools to Select. Changing walkthroughs
restores the new scope or resets to defaults when its cache is absent. Ordinary
rerenders and user edits do not reapply the saved snapshot.

Persistence and initial centering wait until storage has been read and the
transform snapshot has been applied. A default or previous walkthrough's view
therefore cannot overwrite the destination cache during restoration. A saved
transform retains its user-moved status; an empty cache permits normal PDF
centering when dimensions arrive later. Existing page navigation still uses the
observer after readiness. Disconnected observer callbacks are ignored.

Restoration also cancels an outstanding live-pan React-sync timer and resets the
live CSS transform. The latter is necessary when two walkthroughs have identical
saved React transforms but a recent pan has updated only the DOM: React can
correctly skip the identical style value and otherwise leave the old live pan
visible. No physical tracking pose is read, restored or inferred from these fields.

This uses normal server rendering and post-hydration effects. It does not disable
SSR, remount the viewer, suppress hydration warnings, or remove saved-view support.
The narrow `set-state-in-effect` lint exception documents the intentional second
render required to load browser-only storage; no warning is hidden at runtime.

## Guidance and scope

Worktree base: `6c74dfd`, branch `fix/viewer-session-hydration`. The parent granted
exclusive ownership of these viewer hooks, their tests, and the readiness wiring
in `walkthrough-viewer.tsx`. The page-navigation change only passes the optional
typed restoration state through to the observer. No schema, backend, manifest,
phone lab, sensor estimator, dependency or configuration changed.

The installed Next accessibility, server/client component, and hydration guides
were read before editing, as required by AGENTS.md. React's primary
[hydrateRoot reference](https://react.dev/reference/react-dom/client/hydrateRoot)
requires matching first server/client content and describes a post-hydration
second render for browser-only differences. Retrieved reference bytes: 311037;
SHA-256 `126f443010d5d01305de1e6963e81986f9cc3731f6593d38270df464ef2f8871`.
Only established APIs available in the installed React 19.2.7 are used.

## Executed validation

From `apps/web`, using already-installed dependencies, with no installs:

```sh
node /workspace/Walkthu/node_modules/vitest/vitest.mjs run \
  src/components/viewer/use-viewer-transform-session.test.tsx \
  src/components/viewer/use-viewer-tool-state.test.tsx \
  src/components/viewer/use-active-page-observer.test.tsx \
  src/components/viewer/use-viewer-page-navigation.test.tsx \
  src/components/viewer/use-viewer-initial-centering.test.tsx \
  src/components/viewer/viewer-session.test.ts --maxWorkers=1

node /workspace/Walkthu/node_modules/vitest/vitest.mjs run \
  src/components/viewer/walkthrough-viewer.smoke.test.tsx --maxWorkers=1

node /workspace/Walkthu/node_modules/eslint/bin/eslint.js \
  src/components/viewer/use-viewer-transform-session.ts \
  src/components/viewer/use-viewer-transform-session.test.tsx \
  src/components/viewer/use-viewer-tool-state.ts \
  src/components/viewer/use-active-page-observer.ts \
  src/components/viewer/use-active-page-observer.test.tsx \
  src/components/viewer/use-viewer-initial-centering.ts \
  src/components/viewer/use-viewer-initial-centering.test.tsx \
  src/components/viewer/use-viewer-page-navigation.ts \
  src/components/viewer/walkthrough-viewer.tsx

node /workspace/Walkthu/node_modules/typescript/bin/tsc --noEmit --incremental false
```

The hydration regression uses actual `renderToString` and `hydrateRoot` with the
real bootstrap, transform, tool, active-page, centering and persistence hooks. It
checks identical first server/client fields, retention of the exact server canvas
DOM node, exact restored fields, no hydration console/recoverable error and no
default cache writes. Additional controls cover once-only restoration, user edits,
empty/new scopes, readonly normalization, old pan timers, equal-transform live DOM
pan, late old observer callbacks, and delayed PDF measurement/centering.

An initial seven-suite concurrent run passed 31 tests but one existing host test
hit its unchanged five-second timeout. The isolated host rerun passed all four
tests (18.45 seconds total, 4.65 seconds of test execution). No timeout was raised.
Initial lint found a too-broad test-harness object inferred as a ref and the
intentional storage effect; the harness now passes the explicit refs/state and
the one effect has the documented narrow rule exception.

Final frozen-source hook/parser run: **six files, 29 tests passed**, 33.18 seconds
total, 1.78 seconds of test execution. Final isolated host smoke: **one file, four
tests passed**. Focused lint exited zero with an empty diagnostic log.
The final full strict web typecheck also exited zero with an empty diagnostic log;
it used `--incremental false` on the frozen source. `git diff --check` passed.
The parent owns the broader repository verification/build to avoid duplicate
parallel full-gate runs.

No browser was rerun by this subagent, and no fresh phone/native behavior is
qualified here. The parent owns the actual host desktop/mobile browser green
rerun with console-error assertions and the full repository build gate. The next
task is that real-host reload verification on the integrated commit; preserve the
red baseline and the saved view, rather than accepting silence caused by removing
restoration.

## Evidence identities

Final hook log SHA-256:
`a4f296423a278db9b8987c2060a482c807198d76cbb08c3312f98dad158ff119`.
Final isolated host smoke log SHA-256:
`d6c4a7e007925acf3f29149f26c7b6fa78c8f7748098b20c56eb006325aa7755`.
Empty lint diagnostic SHA-256:
`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`.
The final strict typecheck diagnostic log has the same empty-file hash.

Frozen source hashes (paths relative to `apps/web/src/components/viewer/`):

| File | SHA-256 |
| --- | --- |
| `use-viewer-transform-session.ts` | `eb851e476ff3195606439f650bd9b820c7d07669ada1d7ed833e37c7020239e2` |
| `use-viewer-transform-session.test.tsx` | `8752bdfbe91b93c93f9fb1fcfbce36929d2a1007d6ce792753dd34b6c93d446a` |
| `use-active-page-observer.ts` | `bc0206759a83c3da5a96926144c1c5ec80027b6d7726696156079be8833c0a67` |
| `use-active-page-observer.test.tsx` | `cf0078ad98c2b923fe4e9d231c90dd4de60d39407e51cd35c3316f1873d8d076` |
| `use-viewer-initial-centering.ts` | `17038f7b790fcfc9d8bb2a9dabf43fe4adbe53b845d4a900c49f825a2162d6ae` |
| `use-viewer-initial-centering.test.tsx` | `3d39069db2f46be881686a3671f4cf87643da9478925fddaa5decf948bbf5b10` |
| `use-viewer-tool-state.ts` | `86e809a03570038ace25a1c9824bdb55b203162804c95fda98e60894e1061a35` |
| `use-viewer-page-navigation.ts` | `da106e32be8e794ff6a65bf33d6aedea6be44a5c761206c6d4933b730dc94e1f` |
| `walkthrough-viewer.tsx` | `164722e5b1253c37b3c53ad12c8cede36771e5cc59884c83b427bcc9386a2747` |

Pre-fix parent browser log SHA-256:
`5b83b9ddaa9c4e14a1c76d8a9c28f77278c5ce737156a3c2b08b8e9f9cb00318`.
Pre-fix parent console errors SHA-256:
`7fe0d331a8b1cc81bb724b7ccb606f255c571211d69a6d1264f29757ed918634`.

The logs are local aggregates at
`/tmp/walkthu-final-integration/page-link-hydration-red.log` and
`/tmp/walkthu-page-link-hydration-red-browser/console-errors.log`; no raw camera
journal, image or private recording was read or added to Git for this task.
