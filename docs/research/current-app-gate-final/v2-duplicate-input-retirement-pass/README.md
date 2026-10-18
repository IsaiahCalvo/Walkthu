# Disposable duplicate inputs retired; originals and outputs retained

Actual v2 retirement passed, tool0, complete Bash174.06s, work172.955s under
220/240s. It unlinked75,980 individually validated copied regular-file targets
(1,899,445,756 logical bytes), preserving2,216 protected manifest targets. Each
original was hash-checked before and after its corresponding target unlink.
No recursive directory removal or old/original body deletion occurred.

Observed `/dev/shm` free capacity increased2,027,958,272 bytes; observed global
`memory.current` decreased2,076,168,192 bytes. These are measured global deltas,
not predicted capacity or exclusive attribution. All1,225 resource samples
held the guards; maxgap2.069s, Pythonpeak173,293,568B, OOM counters zero.

Post-retirement counts preserve843 Next output files /59,377,911 logical bytes
(matching the independently reported pre-retirement counts),136 shared dist
files, all82 exact owned alias strings and the Git worktree marker. The generated
outputs were outside the mutation closure; this is not a new independent
per-file output-byte audit. Aliases may now dangle intentionally.

The complete sealed target/original reconstruction inventory and fsynced unlink
journal remain external under `/dev/shm/walkthu-current-app-input-retirement-v2`.
Only safe counts, hashes and resource/owner evidence are committed here. The
independent terminal proof is also retained at
`/dev/shm/walkthu-current-app-input-retirement-v2-launch/independent-terminal.json`.
All four previously captured Python/timeout/timed-Bash/outer-Bash epochs and
their two groups are absent. The first observation method used an unavailable
proc children interface; successful independent proc-stat capture happened
before the decision seal existed and before mutations began.

The copied checkout is explicitly RETIRED / NOT RUNNABLE. Restore exact pinned
original input bodies before attempting any command there. Original source
b8/tree24da remained frozen throughout. Historical full npm PASS and extra
wrapper timing FAIL stay unchanged. No physical tracking, native capture or
production publication is implied.
