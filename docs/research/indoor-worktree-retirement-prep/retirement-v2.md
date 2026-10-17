# Actual additional source-worktree retirement

Completed 2026-10-17T01:45:35Z in 6.794678s under root authorization. The three primary worktrees were removed using ordinary `git worktree remove`, each exit 0; no force or prune.

| Removed path | Retained branch | Retained HEAD | Observed overlay change |
| --- | --- | --- | ---: |
| /workspace/scratch/indoor-db-integration-plan | refs/heads/research/db-integration-gate-plan | c3af7a82ddbe8cd2c6c3110eb538d182f7d53b13 | 43,020,288 B |
| /workspace/scratch/indoor-v4-supervisor | refs/heads/fix/indoor-v4-supervisor | f084623e24e35fb519986b20b9a946ed24237177 | 41,922,560 B |
| /workspace/scratch/indoor-android-camera-imu-binding | refs/heads/research/android-camera-imu-binding | f2f9ea8ff414c3f4b3f57d1f0fc261ee175989d3 | 50,434,048 B |

Overlay available bytes: **169,160,704 → 304,529,408**, an observed **+135,368,704 B**. `/tmp`: 707,473,408 → 707,153,920 B. These observations include concurrent filesystem activity; the increase is not asserted to equal solely released tracked allocation.

Immediately before each removal, checks verified the frozen HEAD/branch, clean tracked/untracked state, exact ignored list, retained branch head, root integration commits, readable cwd/exe/FD/maps, known dependency aliases and root source/final-gate/APK-wrapper path references. No candidate reference was observed. The DB-plan tree held only two outbound dependency symlinks; their canonical external target device/inode/mode/size/mtime identities remained unchanged. The other two had no ignored entries.

UID0 infrastructure processes 221/274 remained unreadable at each per-tree check and are explicitly **unknown**. No global no-open-reference claim is made. Root explicitly accepted that bounded uncertainty. All five other lanes had cleared current/planned candidate pins before authorization.

Backup `/workspace/scratch/dense-motion-source-audit` remains present at `df2547e0beb5931c259024741e75ee55a58aeddc`; its branch ref is retained. All original primary branch refs remain; removed worktree paths are absent and deregistered. No external raw dataset/trace, cache, SDK, APK, quarantine, preserved native alias or phone QR was moved or deleted. Root’s proposed raw-file restoration is separate and was not performed here.

The accompanying one-shot script and receipt record exact commands, per-tree before/after space observations and target identities. No test/build/estimator execution occurred. Source materialization was retired; committed source/evidence remains recoverable from retained Git refs and root-equivalent commits.
