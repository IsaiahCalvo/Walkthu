# Optional local physical levels in the actual viewer

Source implementation from root `9165430f1ddfe6229d3fb7e74c887052498b5206`, isolated
in `indoor-physical-levels`. This is a bounded product integration; source-state
checks and tests are prepared, but **no tests, typecheck, lint, browser or build
have run for this slice** while root's exclusive full gate holds CPU.

The actual viewer shares one optional catalog between Link focus and the explicit
“I am here” picker. A level has a generated physical identity and user label;
storage FloorRecord IDs, page numbers, plan titles and adjacency never supply it.
Unassigned plans remain linkable with existing pending-floor semantics. No wall
extraction, AI or upfront classification is required.

Link focus can select an existing level, create and bind a named level atomically,
or unassign the current sheet. The thumbnail picker shows level names alongside
existing neighbors. Known cross-level connections, including contradictions through unassigned
intermediate sheets, remain visible and explicitly flagged for
review/unlink; they are never silently deleted by a binding change. Graph storage
continues to validate an asset-only, physically unassigned topology. Its persisted
status stays pending-floor; the UI derives current same-level confirmation without
reloading or rewriting the graph on catalog changes. Binding does not register
sheets in metric space.

“I am here” can select any saved physical level, including returning to a prior
level. Selecting, naming, binding, browsing, annotation and Link navigation emit
no tracking event. Only the subsequent explicit valid map tap sends the selected
physical identity to the unchanged engine. The previous confirmed level is the
initial choice; the browsed sheet is never the physical-state default. An unnamed
session level remains available without saving a catalog. A known sheet/selected
level mismatch requires review rather than silently confirming another floor.
No provider, registration mathematics, floor/clock admission or audio behavior is
changed. There is no new sensor, positioning accuracy or hardware qualification.

## Local persistence contract

`physical-levels/use-physical-levels.ts` returns levels, current asset-bound sheet
bindings, status, writable, createLevel(label, optionalSheetKey), bindSheet,
reload and explicit resetStale. Catalog creation with a sheet key is one CAS
transaction, avoiding a stale-render second write. Selection for a physical fix
is not a catalog write.

A separate IndexedDB database `walkthu.physical-levels.v1`, store `scopes`, uses
an owner/walkthrough key. Schema1 stores version, levels and explicit sheet key,
document/page, asset revision and level ID. The local owner key is a bucket
boundary, not authentication. Readonly/public/disabled viewers never load or
write a bucket. Missing PDF metadata prevents incomplete loading. Scope/generation
checks retire late async results; cross-connection read/check/write uses one
IndexedDB readwrite transaction. CAS conflict, blocked, denied, quota, aborted,
unavailable and invalid-record states remain explicit; failed writes are not
reported as saved.

The catalog is bounded to 200 levels and 10,000 sheet bindings; identifiers are
1–256 trimmed characters, labels 1–80, page indices and versions safe integers.
Exact supported field sets are copied, duplicate identities/keys and missing
level references rejected. Validation and binding lookup use bounded maps/sets.
Returned data is copied. Native customer images/coordinates are not stored here.

A replaced/removed sheet yields stale-assets. Its old binding is not applied;
level identities and other current bindings remain available. Writes stay blocked
until the user explicitly discards only outdated bindings using CAS. No automatic
migration or old binding reuse across an asset revision occurs. Saved level IDs
can still be selected for explicit physical confirmations when new catalog writes
are unavailable. Device-only storage is not server sync or durable backup.

## Prepared validation and remaining execution

The store tests use a serialized transaction double; they do not emulate or
validate the actual IndexedDB adapter. Prepared authored regressions cover reload/copying, owner/walkthrough isolation,
readonly zero-access, serialized CAS, asset replacement and reviewed reset,
malformed/bounded inputs, storage failures, late old-scope loads, atomic named
creation/binding, graph preservation on known conflicts, and actual panel explicit
Ground→Upper→Ground confirmations. The panel tests assert selection/cancel/link
suspension/binding changes do not call confirm-location; a known sheet conflict
is preserved until explicit selection matches. These are source-authored tests,
not execution evidence or browser IndexedDB/hardware validation.

Next after root CPU release: run the focused physical-level, panel and page-link
suites, scoped lint and web types; preserve failures. Then run actual viewer
browser coverage for IndexedDB reload/CAS, sheet assignment and selection-only
no-fix behavior before claiming product verification. Root owns the subsequent
fresh combined full application gate. No app/lab publication, QR change, backend,
RLS, inbox or native build is part of this slice.

## Independent source checkpoint

Frozen implementation commit `db55a13ab28d07a2ac992bf05aac615619b35f6c` received
an independent read-only source ACK: 23 source/hash assertions, exact 19-file
working/commit identities and clean tree, plus `git diff --check`, all passed.
A concrete review finding—known level conflicts hidden through an unassigned
intermediate page—was fixed before this freeze with component-wide warnings and
prepared regressions. No remaining concrete source blocker was reported.

Proof `/tmp/walkthu-physical-level-independent-audit.json`, SHA256
`f09a898358c06c10a52926741ecf049c1772f4aded326762ed6bfe4f7999cc84`.
The owner's source inventory `/tmp/walkthu-physical-levels-source-freeze.json`
has SHA256 `246ca8a94268cb1f8235a2945ddf49958fe8a3e5827c4c2d3cb170a1ef46bfb9`.
This additive note does not alter the frozen source. The ACK is not a runtime,
release or actual IndexedDB validation: focused execution and the combined gate
remain pending the parent's CPU release.
