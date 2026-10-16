# Viewer smoke timeout: source seam and bounded product repair

The concrete seam is **initial portal availability**. `PortalToPageWrapper`
starts with `target=null` (line17), waits for the first real animation frame to
query the page (line36), and renders nothing until then (line44). The PNG wrapper
already exists in the committed canvas (`asset-canvas.tsx`107–116); image load
and page dimensions do not gate rendering the pin (`pin-overlay.tsx`855–884).
The notes smoke starts a broad accessible-role poll immediately at408–412, with
an inner5000ms timeout equal to the entire Vitest case budget. The full-v3
page-link failure is explicitly its same first pin lookup at470 (default1000ms).

This establishes an unnecessary frame-dependent availability window. It does
**not** establish where the first notes case exhausted its time: the retained
failure has no render/pin/popup/editor phase timestamps. Cold role-query work
and frame scheduling are a plausible combination, not a measured root cause or
a deterministic deadlock. The source change resolves an already committed target
immediately in the existing effect, while keeping one subsequent RAF chain for
late pages, removal and PDF replacement. No smoke assertions or time limits change.

Other observed seams do not currently explain the failure. The relative
annotation fetch error is caught and appears in the passing later workflow too.
The notes750ms timer saves after updating content and dispatching the optimistic
notes event; this smoke does not await that save. Zero jsdom layout does not
suppress pin rendering. Both workflows share the same RAF-dependent portal, so
there is no proof that the scheduler itself is absent.

A source investigation initially overinterpreted lost CLI flags: the nested
`npm run test:web` drops displayed `--maxWorkers=1 --no-file-parallelism` before
the leaf Vitest command (`package.json`23). However, the supervisor explicitly
sets `VITEST_MAX_WORKERS=1`, and the actual installed resolver applies that value
at `coverage.DM_a_rWm.js`380. The parent also observed one worker. The categorical
claim that this invalidated serial execution was retracted; the dropped CLI
flags still warrant correct direct invocation for the next check.

Six focused tests are prepared and **UNRUN**: committed target mounts without a
frame, late append uses the real frame scheduler, removal clears detached
content, replacement reanchors without duplication, floor/page changes select
only the exact target, and unmount cancels the actual outstanding frame. They
keep real RAF behavior; the only browser shim is jsdom’s missing `CSS.escape`.
No product imports/tests/lint/types were run while the parent’s source-frozen
focused command owns the CPU.

The JSON binds exact observed source hashes and direct Vitest/ESLint commands.
After CPU release, run the six focused tests and unchanged four-case viewer smoke
at original limits, then scoped lint. A pass will demonstrate the repaired seam
and current workflow; it will not retrospectively prove the first timeout cause.
If smoke still fails, record actual phase boundaries before changing another
behavior or budget. This lane changes only the portal leaf, one new test and
these research files in its isolated checkout.
