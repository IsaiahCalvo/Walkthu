# Conservative source-checkout capacity proposal

Proposal only at root `f0c96675b321890e82e5d19f985d6e39c2ba03fc`. **No removal or relocation occurred.** Root preferred the safe no-literal-reference subset rather than reaching 200 MiB through pinned or trace-bearing trees.

| Completed checkout under `/workspace/scratch/` | Retained branch | Exact HEAD | Allocated tracked bytes |
| --- | --- | --- | ---: |
| indoor-online-calibration | refs/heads/research/online-calibration-source | 6497a6450e0742cb59211b0fc9a8b571942a10b5 | 28,282,880 |
| ios-free-xr-hosts | refs/heads/research/ios-free-xr-hosts | ff6a6f94c9ae95d42c1c3693e2aaaa6ca74ecada | 33,767,424 |
| indoor-go-vio-capture-contract | refs/heads/research/go-vio-capture-contract | 05f77001491f003b13fa5d9fdbd3ed0ad4f231f0 | 29,900,800 |
| indoor-go-vio-runtime | refs/heads/research/go-vio-runtime | 9395ea9b751301317d051df3b85b73d766a4626d | 26,378,240 |
| indoor-basalt-vio-reactor-host | refs/heads/research/basalt-vio-reactor-host | fe1731f0e06eb560189da371ceb11004a9781f4c | 30,244,864 |

Five candidates total **148,574,208 bytes (141.69 MiB)**. These are measured tracked `st_blocks*512` allocations, not promised overlay recovery. All are clean, have no ignored/untracked data, missing materialized tracked files, raw/trace-like data filenames or tracked hardlinks. Original refs retain exact heads; every unique commit has a root cherry-pick with identical diff-tree modes/paths/before+after blobs.

Readable process cwd/exe/FD/maps and known dependency aliases across registered worktrees found no candidate match. Additional bounded metadata scans of current Basalt external port/detector roots (without following links or walking SDK/data/dependencies) found no candidate source alias. UID0 infrastructure 221/274 remains unreadable/unknown. No global no-open-reference claim is made. The root source/final-gate/APK-wrapper literal search has positive matches for held trees only; selected five have none. Owner confirmations and exact checks are in JSON.

**HOLD** `indoor-basalt-vio-incremental`: Tracking confirmed its reusable GNU build closure still opens exact source/history/common.h/shim inputs there; no rebinding exists. Also retain `indoor-basalt-wasm` and `indoor-camera-metadata-priors` because historical/root source-pin questions remain, as root directed. External canonical caches/SDKs/ELFs, root/native APK/JNI/native-quality/generic/web/replay trees are excluded. Larger completed checkouts containing materialized historical trace JSONL, real ignored caches or untracked vendor/source data were rejected rather than counted toward the goal.

No actual raw dataset/trace, cached tool/source/SDK, APK/quarantine, alias or phone QR was opened for vector analysis, moved or deleted. Selected-source filenames/metadata and Git objects were inspected only; no build/tests or large content hashing. Future root-authorized ordinary worktree removal must refresh status, refs, ignored entries, owners/current plans, aliases/process references and actual free bytes. Never force/prune or delete caches. Allocation and reference checks are snapshots, not perpetual guarantees.

Latest space observation: overlay 386,904,064 bytes; `/tmp` 624,046,080 bytes. Concurrent lanes can change both. A future actual `df` delta is required to quantify recovered space.
