# Executable shared-memory floor repair

The pending command below was subsequently attempted and correctly refused
before Android because the original SDK434 was absent. See the [actual failure
and current restore blocker](actual-guest-admission-and-restore-blocker.md).
The source controls remain valid for their declared scope; they did not establish
SDK/warm-source availability or Android qualification.

The v3 current-APK guest source now enforces the 1GiB floor **inside** the strict
15GiB shared limit. Actual20 controls passed, tool0, complete Bash0.641s, all51
pins held, OOM0 and owned child group absent. No guest, SDK/AVD bodies, copy or
native code ran. Source and actual15 proof for v2 remain at commit2249da70.

Root's source audit found a real mismatch in v2: its written fresh forecast
included1GiB, but the executable inherited caller/admission/runtime guards only
required measured+growth<15GiB. That plan never ran a guest and is superseded.
The successful15 controls prove their narrower evidence/binding predicates;
they do not establish the missing executable margin. This finding is preserved.

`resource_margin.py` now requires:

```
measured anon+shmem+kernel + additional forecast + concurrent growth0
  + unallocated floor1GiB < strict15GiB
```

The concurrent-growth source constant is explicitly0, matching the frozen plan's
root policy. This is a serialized guest phase; a later concurrent lease requires
a separately reviewed source/plan, not an unpinned argument. The guest's existing
134,217,728B minor-work forecast remains included. Neither this forecast nor the
floor is a physical reservation. Measured bytes are reported unchanged.

`bind-margin-guest.py` derives NEW source from the preserved v2 generator. The
helper is pinned in both caller and runtime closures and is called by:

- Caller initial forecast and sampled runtime guard.
- `verify_plan.py` initial reuse forecast and per-MiB source/SDK admission.
- `run.py` initial full-growth forecast, postcopy forecast, runtime and post-source.
- `RamWatch` sampled memory checks.
- `ForensicStages` independent SDK postguard/copy checks.
- The quarantine helper's per-MiB full-copy checks.

Original15GiB/OOM/resource/source/namespace/time checks remain additional checks.
The postcopy forecast uses only QEMU+growth+minor: 4,160,749,568B. The original
660,180,992B warm copy is already in measured memory at this point. It is **not**
charged twice. The new source contains21 exact runtime members and3 caller
members, rather than omitting the new helper from an old fixed-size closure.

The20 actual controls preserve all prior evidence rejection controls and add
initial-fit-but-floor-refuses, runtime-before-ceiling refusal, postcopy no-double
charge, explicit policy fields and malformed resource values. The source-only
positive executes actual generated admission and forensic guard math on authored
boundary values; it also checks each real consumer imports/calls the helper and
all generated pins. This is not execution of Android, a claim of continuous
sampling, or native qualification. Summed supervisor+child RSS high-water was
87,810,048B, not a global peak. The exact controls plan was
`744b9030f5df0e909db2eff34eb7027bfc34edb7951361401eab2bea1d0eb1eb`.

## Frozen pending command

NEW generated source root:
`/tmp/walkthu-current-margin-guest-source-1d27f8a987764766af0988eaa0c01391`

| Artifact | SHA256 |
| --- | --- |
| `plan.json` | `c09f4304ab7ebbb1ed519727fc918891d327b476464313cf82c3c9b7d2581431` |
| `draft.json` | `2bb00dc65688d16c912b60e7d40f6487c02bb8c60f26ac84ede71c0cb19f0670` |
| `caller-source/run_guest.py` | `6e3439a72212a03e42c47382a4fe721718af5fc4bb4915099800180d3eb6b3c1` |
| `caller-source/resource_margin.py` | `4acf3cf9ecef6cd4e6d72d05b9d8b7bf4b6d4ac1804b0c72193619bd97eb0111` |

`guest-root-admission-v3.template.json` binds the exact proposed command and all
source, timing, memory, disk and L1/L2 requirements, with root authorizationfalse.
Its SHA256 is `f88944cdf984b58894a05c003c92fad420188e8fc94d8ae7da91d27045c5fec0`.
After actual browser terminal, root must review fresh capacity/competing leases
and grant the serialized guest. The exact proposed command is:

```sh
TIMEFORMAT='full_bash_seconds=%R'
time timeout --signal=TERM --kill-after=10s 4030s taskset -c 0 \
  /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B \
  /tmp/walkthu-current-margin-guest-source-1d27f8a987764766af0988eaa0c01391/caller-source/run_guest.py \
  --plan /tmp/walkthu-current-margin-guest-source-1d27f8a987764766af0988eaa0c01391/plan.json \
  --expected-plan-sha256 c09f4304ab7ebbb1ed519727fc918891d327b476464313cf82c3c9b7d2581431
```

The original actual-success≤3990s, inner3990s TERM/+20s KILL and caller4015s
observation remain. Outer4030s/+10s emergency cleanup does not extend success.
Independent SDK postguard60s, full forensic copy30s, final reserve30s, raw
retention120s and shared instrumentation900s remain. The exact b2d833 APK and its
5s/900ms/1s native limits remain. No provider/registry/native gate is forced.

Full initial growth is4,820,930,560B plus inside-global1GiB floor. TMP must have
the full1,532,596,224B copy+growth+logs+512MiB floor; workspace retains128MiB.
After browser, measure both filesystems and actual anon+shmem+kernel again. The
SDK434/image/reuse fresh hashes are still mandatory at the real120s admission;
none was substituted by source metadata. The new guest root and TMP destination
are not created by these controls. Any source, capacity, native or clock failure
remains failed/UNKNOWN, with actual cleanup/forensic observations retained.
