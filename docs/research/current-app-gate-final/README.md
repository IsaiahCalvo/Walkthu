# Current application gate preparation

SOURCE ONLY. No current-head types/lint/full verification has run in this lane.
The previous full PASS at application925a146b is historical and does not cover
new browser Worker code. Current source ownership and active browser runtime
were inspected before preparation; the browser's heavy lease must finish first.

`prepare-types.py` freezes current main tracked non-documentation sources,
actual inherited generated web types, tool bodies and shared-package alias.
It rejects dirty application source. `run-types.py` then runs:

1. Unchanged shared workspace lint.
2. Full web TypeScript with noEmit and incremental disabled.
3. Full mobile TypeScript with noEmit and incremental disabled.
4. ESLint without cache on web TS/TSX/MTS/JS/MJS/CJS files changed since925a146b,
   including newly embedded kernel/vendor code inspected by full web lint.

The exact stage arguments are saved in the released plan and actual receipt.
Each Node child has2048MiB heap; sampled ownership cap3GiB, other growth1GiB and
separate reserve1GiB, strict15GiB conservative cgroup/OOM0/tmp512MiB/workspace128MiB
floors. Execution300s, complete360s, with bounded cleanup and source postcheck.
Outputs are fresh external files. Existing dist/.next/tsbuildinfo and installed
runtime packages are not intentionally written. No gate configuration changes,
assertion removals, installs, dependency upgrades or reduced coverage are used.

Inherited generated route declarations are pinned as inputs; these checks do not
regenerate or qualify production routes. Installed tools are pinned, but this
small sequence does not claim a full installed dependency rehash. Neither
source parsing nor a component result counts as full `npm run verify:lint`.

A full unchanged gate can fit without duplicating the browser's1.538GB installed
package bodies if root accepts shared immutable dependency inodes: a new current
source checkout, internal ordinary-file hardlinks from the NEW browser-owned
copy, new internal workspace aliases and owned fresh cache directories. This
keeps Next's unchanged Turbopack root resolution valid. Browser evidence/source/
.next are retained; no browser route is injected into production gate source.
Hardlink creation changes source inode ctime/linkcount, which must be recorded
explicitly AFTER browser postchecks, without rewriting its historical manifest.
Both original and linked installed file bodies must hold before/after the gate;
any dependency write is a real guard failure. This is a proposal, not an executed
materialization or a claim that source inventories are independent inodes.
