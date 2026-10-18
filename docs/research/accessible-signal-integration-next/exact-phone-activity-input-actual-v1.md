# Exact phone activity input: executed adapter integration

The actual adapter-to-candidate integration passed all twelve authored tests.
`PhoneLabAdapter.activityTimeBinInput` now exposes the existing conditional native
seconds and original g vector directly to the unchanged time-bin candidate,
without reconstructing them from rounded milliseconds or SI values. The legacy
activity interface, raw clock/frame identity and unknown movement authority are
preserved. This is checked shared software behavior, not mobile hardware,
walking, position, floor, carry or native timing qualification.

The old literal phone adapter was first loaded through the pinned explicit test
transform. Its RED run actually executed twelve tests (two passed, ten failed)
and exited 1. The required assertion, “exposes original native seconds and g bits
while keeping the legacy milliseconds unchanged,” failed with:

```text
TypeError: Cannot read properties of undefined (reading 'source_time')
```

That demonstrates the missing exact input, rather than a setup/type/count or
transform failure. The current-source GREEN then passed twelve tests, zero
failed/skipped, with exit 0. Source/config/test bytes were not changed between
the two phases. The original disabled plan and the actual RED failure are kept.

The tests pass authored variable 20 Hz acceleration from the real PhoneLabAdapter
into the unchanged candidate, keep 20 and 50 Hz profiles distinct, check the exact
native `.3` bin edge and original Double/g bits, preserve receipt separation and
mutation isolation, retain explicit unknown/null branches, reject clock/unit/
platform/rollback conflicts, and preserve past-prefix decisions. The mixed-sensor
case proves a valid gyro between every acceleration leaves the entire cue
sequence unchanged; a relevant acceleration failure explicitly withdraws the old
window. An unrelated null must not be fed to the candidate as an acceleration
reset. Neither provisional low variation nor periodic magnitude creates engine
pose, page estimate, physical floor, registration or walking direction.

## Frozen inputs and actual execution

Source HEAD was `bd63f4dc`; the audit's canonical reference is
`82a8ddf78ce39f9e24dacb43cd9d4426d7d53abc`. Exact plan:
`6e3e0c4a578ed185ec92ca5234229e0de71f6bbcb0d927f6896d11538a0160a6`.
Exact source freeze:
`dfe1120b52f942b2b7d5edc9051abee77f2069ed3c5eff34324b0055b9ce77ef`.
All 736 selected source/tool/package body pins and the dependency alias held
before, after and at final guard. The 46 installed runtime packages include the
actual Node/Vite/Vitest/esbuild bodies used. No new dependencies were installed,
copied or hardlinked; the worktree uses a zero-block symlink to the existing
install. Unselected peers and OS/stdlib/DSO closure are not attested.

From `/tmp/indoor-partial-policy`, the timed command was:

```sh
time -p timeout -k 2s 60s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B experiments/accessible-signal-integration-next/run.py experiments/accessible-signal-integration-next/focused-runtime-plan-v1.json 6e3e0c4a578ed185ec92ca5234229e0de71f6bbcb0d927f6896d11538a0160a6
```

Whole Bash was 7.41 s, supervisor 7.313415 s. RED/ GREEN child phases were
2.696786 / 2.224077 s. Combined owned peak RSS was 217,444,352 B, below 384 MiB;
the work used CPU 0, one fork, no file parallelism, 128 MiB Node heaps and a
50 s work / 60 s whole bound. Node virtual address reservation is not a physical
memory allowance. OOM deltas were zero. The new output/cache bodies occupied
113,937 B at postcheck, below the 8 MiB reservation. These were isolated new
external directories; no old source, private trace, lab, QR or inbox was changed.

The supervisor retained conservative anon + shmem + kernel + dirty + writeback +
unevictable accounting, raw memory.current and full memory.stat. Its fresh
admission included own RSS, output/cache, concurrent growth 512 MiB and inside
reserve 1 GiB under strict 15 GiB, without assuming cache reclamation. An
independent live observer saw the owner/timeout/Bash process epochs. After return,
all seven recorded epochs and four groups were independently absent. The Python
interpreter body also held before and after; those independent checks cost
0.178314 / 0.042162 s separately from the timed command. No same-process final
return/exit tail beyond the recorded observations is claimed measured.

- Actual receipt: `8c48851c48749033c3055e5730dfc8f5b97f0abcbf15046bf12a240ef7fd8589`
- Terminal: `0ed55e59ad779b2f530af860b0da99023a902e75f59602a1b0b744f5e8861ca0`
- Safe publication: `61c3d46d244818dbcd15f19776adaba2b5ee3c85a7df36c92a0e999e70f5d2dd`

Safe authored reports, controlled logs, resource/guard receipts, live/terminal
observations and interpreter checks are committed in
`experiments/accessible-signal-integration-next/results/focused-v1/`. No private
recording was read, reloaded, uploaded or requested. Vitest transforms TypeScript;
this focused run does not claim a full typecheck or shared build.

## Next integration gate

Root should integrate this commit, then run the full existing shared tests,
shared typecheck/build and final application gate against the combined current
source. The new adapter field is ready for that gate; it does not imply a live
viewer activity consumer or qualified pedestrian displacement. A future actual
capture consumer must preserve the tested relevant-failure/unrelated-callback
distinction and its original native clocks/frames, and qualify its own observed
cadence. Camera, carry/heading, metric scale, pressure clock mapping and magnetic
reference truth remain separate gates.
