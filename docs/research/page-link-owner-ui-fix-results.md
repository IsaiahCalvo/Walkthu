# Page-link level-control obstruction: saved actual results

Product source is `6c57e14b7d9fb2e6b40975cb344d2d565fb9c311`, integrated in root
`d6391607e3afbb6870544a1a7add4495c21e3a16`. The four selected product/test
Git blobs match between those commits. Exact blobs, SHA256s, commands, exit
codes and log identities are in [the JSON receipt](page-link-owner-ui-fix-results.json).
The original 87-line [source audit](page-link-owner-ui-audit.md) remains unchanged.

The level control now travels through an optional context-controls slot to the
actual focus section. While a picker is open its wrapper is hidden, inert and
`display:none`; the form remains mounted. The readonly/missing-page branches
render no context controls. No graph topology, location-fix behavior or mandatory
level classification was added.

The already-executed checks passed:

- **16 tests across two files**, including 3 new actual-overlay regressions and
  13 existing focus/toolbar/link checks. The new controls verify the hidden
  positioned subtree, retained unsaved input node/value, Escape restoration,
  readonly/lost states, and absence of create/bind/link/fix side effects.
- **Scoped ESLint on the four changed files**, exit0 with no diagnostics.

The test runner reports **17.19s**. Whole-process wall time was not recorded
for either command and is explicitly null in the receipt; GNU timeout limits
were 90s for tests and 45s for lint, each with TERM followed by KILL after 2s.
Both tool sessions were observed terminal. The later isolated-worktree
cwd/executable scan found no Node/timeout process; it is not a process-group
or complete descendant-lineage proof.

The unchanged saved [test log](page-link-owner-ui-fix-logs/focused.log) and
[empty lint log](page-link-owner-ui-fix-logs/lint.log) are committed. This
publication reran nothing and created no new verification harness. The tests
use authored 600×900 DOM dimensions and a preview seam. No browser paint or
hit-testing, screenshots, full web types/build/verify or physical-device pass
is claimed. Root owns the final combined application gate.
