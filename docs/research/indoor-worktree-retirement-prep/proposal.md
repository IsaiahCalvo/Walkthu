# Completed source-worktree retirement proposal

Read-only metadata review on 2026-10-17. No worktree, cache, dataset, SDK, APK, quarantine or alias was removed or moved. Root integration snapshot: `4c459c20ab97ccf9e71d0dc891e213f3ca83a380`. Exact evidence is in `proposal.json`.

| Candidate under `/workspace/scratch/` | Retained branch | Exact HEAD | Allocated tracked bytes |
| --- | --- | --- | ---: |
| viewer-session-hydration | fix/viewer-session-hydration | 3d8ed91182b53d61dc47372e9c699c4f833c8415 | 27,697,152 |
| page-link-accessible-descriptions | feature/page-link-accessible-descriptions | 8d0185e3510615598e737298a4469bf20090dee9 | 27,439,104 |
| indoor-device-api | research/device-api-contract | 70199545b4947bd8fbeebef6223e6e4fa3acce68 | 19,939,328 |

Total: **75,075,584 bytes (71.6 MiB)** of materialized tracked allocation. This is `lstat.st_blocks * 512`, not a guaranteed overlay reclaim figure. All tracked inode link counts are one. Future removal must record actual filesystem free-space change.

All three are clean with no untracked source. Original branch refs retain their exact heads. Every commit unique versus root has a root cherry-pick with identical `diff-tree` paths, modes and before/after Git blobs: one hydration commit, one accessibility commit and two device-contract commits. The original heads are not ancestors of root because they were cherry-picked; no false ancestry claim is made.

The two UI trees contain ignored dependency link farms: 738 top-level outbound symlinks, a real `@walkthrough` directory holding three internal workspace symlinks, and one outbound web dependency symlink. No regular ignored cache files or extra dependency directories were found. `indoor-device-api` has no ignored entries. Removing links would not delete their external targets. All source and historical evidence remain in Git; removal would require normal `git worktree remove` without force and an immediate hold if Git refuses.

No matching readable process cwd/exe/FD/maps references were observed. UID0 processes 221 and 274 were unreadable and remain **unknown**; 1,743 other denied FD listings belonged to zombies. The bounded alias check covered known dependency alias locations across registered worktrees, without descending actual caches or dependencies; no inbound candidate alias matched. Literal absolute-path searches of root tracked scripts, experiments, apps and packages (excluding saved results/logs/JSONL) also found no match. This does not establish global absence of every possible manifest or process reference. Owner confirmations are recorded separately in the JSON.

Other inspected candidates remain on hold: translation-direction, registration-progress, viewer-smoke-timeout and focus-helpers retain real `.vite`/`.vite-temp`/typebuild caches. Four old research-only trees had no exact current root document/subject match, so were not promoted to removal candidates. Active producers, native APK, root, current agents and compiled/source reference trees are excluded.

Before any later authorized retirement, refresh clean/untracked/ignored status, retained refs, owner/plan pins, readable process references and known inbound aliases. Preserve unknown infrastructure scope honestly. Do not force, prune caches or delete data. Latest recorded overlay free space was 140,804,096 bytes and `/tmp` 867,545,088 bytes; both vary with other lanes.
