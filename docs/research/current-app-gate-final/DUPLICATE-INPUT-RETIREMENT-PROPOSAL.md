# Post-terminal duplicate-input retirement proposal — NOT EXECUTED

The current full gate is still running. No input, cache, output, alias or worktree
has been removed. This proposal applies only after its complete outer command
has terminated, its owned epochs/groups are absent, and all terminal source and
dependency guards and receipts have been preserved. A failed/unknown guard does
not authorize retirement of the affected bodies.

The only candidate closure is the exact `target` regular-file rows already
recorded by the successful independent copy:

* `/dev/shm/walkthu-current-app-full-prep-v1/source-materialization.json`, SHA256
  `f3f509433f1db67dfd343d5205b8089fbb1423ac165a7df7790515ceca5400e6`:
  13,370 copied source bodies, 389,497,985 logical bytes.
* `/dev/shm/walkthu-current-app-full-prep-v1/dependencies.json`, SHA256
  `d8d1ce9d6d6dfc77e69349d99870985c05673e5b97ad52a78cb4105c5d8aa0ad`:
  64,826 copied installed bodies, 1,537,783,532 logical bytes.

Their combined measured page-rounded body forecast was 2,141,433,856 bytes.
Actual recovered capacity must be measured afterward; directory metadata,
receipts, generated outputs and open-file references can change the result.
This is not a claim of whole-worktree size or a guaranteed reclaim amount.

For each selected row, a future bounded retirement helper must validate its
manifest hash and lexical target prefix, reject symlinks/nonregular files,
revalidate both the original `source` and copied `target` SHA256, size and
independent device/inode identities, and ensure no running owned process can
still hold the target. Originals must remain present and unchanged. A changed,
missing, replaced or unverifiable original means SKIP that row, never broaden
the deletion. Source originals are currently the held main checkout at b8;
subsequent main integration can make some rows ineligible. Git objects alone
are not a substitute for this original-body-presence requirement.

The helper may unlink only an individually validated manifest target. It must
not recursively remove a directory, traverse for extra candidates, rename an
old artifact or call `git worktree remove`. Keep the registered worktree's
`.git` marker/index, existing directories and all aliases, and explicitly mark
it RETIRED INPUTS / NOT RUNNABLE. Retained aliases may consequently dangle; this
is an intentional disposable-copy state, not a source/dependency resolution
pass. Restoration requires recopying the pinned original bodies before reuse.

Every path absent from these two exact regular-file target lists is excluded.
In particular preserve all `.next`, generated shared `dist`, tsbuildinfo,
Vitest/Vite caches, npm caches, logs, final source/dependency manifests, receipts,
outer epoch/cleanup evidence and any unique failed artifacts. This applies even
when these generated paths are below a copied dependency/source directory.
No older `/tmp` qualifier, original dependency installation, private/raw trace,
SDK, AVD, customer material or old build/cache path is a candidate.

Before actual unlinking, seal a per-target validation/decision inventory plus
the final gate receipts into a separate small evidence directory. Record each
unlink result and any skipped rows, then verify originals again and record
actual filesystem/cgroup deltas. Preserve a reconstruction manifest with the
original-source path, hash, size, copied-target path and original alias table.
The full gate's historical successful or failed result remains immutable; this
later disposal event must have its own receipt, command/time and evidence limits.

No cleanup command or helper execution is authorized by this document itself.
The parent should review the terminal result and this exact narrow closure
before coordinating a bounded disposal stage. No new scan or removal was
performed while writing this proposal.
