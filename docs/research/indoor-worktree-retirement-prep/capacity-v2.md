# Additional capacity proposal — no removal

Read-only review at root snapshot `62dcbd985726b7ed0d1ba986fb566c26a78f96d4`. Three primary completed source trees provide **130,691,072 allocated tracked bytes (124.6 MiB)**. A fourth backup provides 22,777,856 bytes (21.7 MiB). The JSON records exact refs, integration commits, metadata and reference-check limits.

| Path under `/workspace/scratch/` | Retained ref | Exact HEAD | Allocated tracked bytes |
| --- | --- | --- | ---: |
| indoor-db-integration-plan | research/db-integration-gate-plan | c3af7a82ddbe8cd2c6c3110eb538d182f7d53b13 | 41,529,344 |
| indoor-v4-supervisor | fix/indoor-v4-supervisor | f084623e24e35fb519986b20b9a946ed24237177 | 40,460,288 |
| indoor-android-camera-imu-binding | research/android-camera-imu-binding | f2f9ea8ff414c3f4b3f57d1f0fc261ee175989d3 | 48,701,440 |
| dense-motion-source-audit — backup | research/dense-motion-source-audit | df2547e0beb5931c259024741e75ee55a58aeddc | 22,777,856 |

All four are clean, materialized tracked files have link count one, and exact branch refs retain the original heads. All unique commits map to root cherry-picks with identical `diff-tree` paths/modes/before+after blobs (5/4/2/1 respectively). This establishes content integration without claiming original heads are root ancestors. The DB plan tree has two outbound dependency symlinks into current root; the others have no ignored entries. No real ignored cache/data is proposed for removal.

Readable process cwd/exe/FD/maps and known dependency aliases across registered worktrees had no candidate reference. UID0 infrastructure PIDs 221/274 remain unreadable/unknown; no global no-open-reference claim is made. Root tracked source paths plus final-gate/APK wrapper directories had no literal candidate path match (excluding saved results/logs/JSONL). Mono, JS, Activity, Dense and Tracking each confirmed no current or planned candidate dependency; their exact scope is recorded in JSON. This remains a proposal requiring fresh checks and root approval before any later action.

This is a capacity proposal, with **no files removed, moved or pruned and no test/build execution**. The tracked allocation sum is not a guaranteed overlay recovery estimate. Future normal `git worktree remove` would require fresh clean/ignored/ref/owner/alias/process checks and root authorization, preserve every external target and branch ref, record actual free bytes, and stop if Git refuses. Never force or manually delete caches/data. Native APK/root/active producer/current scientific/reference trees are excluded. Latest observed free space: overlay 172,331,008 bytes; `/tmp` 708,100,096 bytes.
