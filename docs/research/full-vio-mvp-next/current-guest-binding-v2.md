# Current APK guest admission: source implementation and actual controls

**Superseded for execution.** Root found v2's executable old resource guards did
not enforce the written inside-global1GiB margin. No v2 guest ran. The actual15
evidence is preserved; use the [v3 resource repair](current-guest-resource-margin-v3.md)
and its separately reviewed new plan for the pending guest.

The corrected current dual APK now has a newly generated, explicitly unreleased
RAM guest plan. The 15 actual controls passed, tool exit 0, complete Bash 0.852s.
They exercised the actual ten-phase build evidence and generated only small NEW
runtime source. No SDK/AVD bodies, mount, disk copy, emulator, JNI or Service ran.

The owned implementation is `experiments/full-vio-mvp-next/bind-fresh-guest.py`,
with `guest_build_evidence.py`. The historical binder, caller, guests, APK and AVD
remain unchanged. The historical exact artifact/evidence predicate is replaced
explicitly by `walkthu-current-dual-build-guest-admission-evidence/v2`; it is not
silently relaxed. This version requires the actual b2d833 APK, receipt 6bb67ba9,
inspection 6642b99f, candidate 19cdc1a6 and original builder 8dcd31f1. All ten
ordered named phase caps/exits and PID epochs are checked. The original builder
does **not** serialize `post_source_guard_returned`: this field is neither
fabricated nor used as a substitute. Complete Bash 133.535s/tool 0, independent
160-input postguard, all eleven phase/outer epoch-absence observations and OOM0
are required. Missing new independent evidence refuses as UNKNOWN.

The source derivation keeps the old binder's source factory, notice/manifest,
immutable APK and historical source checks. It then applies the existing bounded
RAM and independent forensic-stage source edits to NEW output. The exact runtime
closure is an explicit set of 20 names, including the new safe collector,
`failure_observation.py`, `forensic_destination.py`, derived quarantine helper,
`RamWatch` and `ForensicStages`. There is no old fixed-17 count. The runtime pins
its imported helpers and the plan pins the admission module too. The safe sidecar
continues to distinguish completed native-call returns from unknown entry
attempts and never grants Level 1/2 qualification from a failure.

The namespace retains its original real 6GiB tmpfs and genuinely copied warm
source. The forensic destination moves to one NEW canonical `/tmp` prefix; all
source inventory, sparse copy, per-file hashes, allocation cap and namespace
fence remain. The run/outer/caller metadata record this external destination;
the outer metadata records its `quarantine.json` manifest even on failure.
Independent SDK postguard 60s, full copy 30s and final publication/cleanup reserve
30s are preserved under the original 3990s TERM +20s KILL caller. Native APK
5s/900ms/1s limits are unchanged. Raw retention remains 120s and both
instrumentations share the original 900s phase. No production gate is enabled.

## Actual controls and frozen inputs

`experiments/full-vio-mvp-next/results/actual15-fresh-guest-binding-v2-pass/`
contains the exact controls plan, proof, separate tool/Bash observation, generated
plan/draft/binding, and hashes of all 30 generated small files. Controls plan
SHA256 is `49d3afa660e33dfbe9b92059eb69a6d647acb0d9bb050ff23992cb93b9c50c91`;
44 pins held before/after. Own declared cap 256MiB, CPU0, 45s whole/40s work;
other 4.5GiB and an unallocated 1GiB floor. Summed supervisor/child RSS high-water
61,571,072B, owned child group absent and OOM counters stayed zero. This sum is
not an all-process global peak. No full OS/stdlib/DSO attestation is claimed.

The tests reject missing independent postguard, missing complete Bash, substituted
historical proof, phase overrun, altered cap, failed/duplicate phase, unknown
cleanup, duplicate inventory, changed builder and insufficient full-copy disk
forecast. The original source-only binder tail is byte-preserved after its
explicit evidence predicate. The positive test binds the actual read-only APK
and verifies the entire generated source closure without executing that source.

## Exact next executable attempt, pending root phase admission

Generated source root:
`/tmp/walkthu-current-guest-source-controls-b9b626724f834584a346a76eb3cb0f92`

| Artifact | SHA256 |
| --- | --- |
| `plan.json` | `6794a49f34165bfebf01e0a095cc60709fedee2424d987363169e6d4b998994b` |
| `draft.json` | `595b3f83d7babc2d5f9084f10ab557341190704a867c1afebefecaa0863b6309` |
| `caller-source/run_guest.py` | `5efd78ffb42014dd4e65433bd12e773a29622773d789261b9c21570502aed261` |

The plan's NEW guest root and TMP forensic destination remain absent. It retains
the historical SDK434/tool/image/reuse expected hashes; **fresh body hashes have
not run** and remain mandatory at real admission. Exact next command after root
reviews the source/plan and grants the serialized guest phase:

```sh
PYTHONDONTWRITEBYTECODE=1 python -B \
  /tmp/walkthu-current-guest-source-controls-b9b626724f834584a346a76eb3cb0f92/caller-source/run_guest.py \
  --plan /tmp/walkthu-current-guest-source-controls-b9b626724f834584a346a76eb3cb0f92/plan.json \
  --expected-plan-sha256 6794a49f34165bfebf01e0a095cc60709fedee2424d987363169e6d4b998994b
```

The caller binds the exact reviewed plan/draft/source/APK, runs the original
bounded timeout/taskset admission on CPU0, independently observes terminal
source/plan hashes and owned epoch cleanup, and retains failures. Its original
process scope is observed descendants plus source-produced leaders, not a claim
of continuous all-descendant RSS coverage. Any unavailable `/proc` observation
remains unavailable. A failed source/API/clock/native guard remains a failure;
there is no repeated guest retry, threshold change or successful proof synthesis.

`experiments/full-vio-mvp-next/guest-root-admission.template.json` records the
exact proposed outer command, source pins, complete budget and separate L1/L2
requirements, with `root_authorized:false`. Root clarified that its approximate
4000s wording does not alter the original success bound: 3990s actual success,
3990s inner TERM +20s KILL and 4015s caller observation remain. An outer4030s TERM
+10s emergency KILL is cleanup-only and cannot extend a successful measurement.
The template is neither an execution grant nor a reason to start during browser.

## Factual capacity forecast, not permission

The saved snapshot has anon+shmem+kernel 8,692,768,768B. Full initial growth is
4,820,930,560B: warm RAM copy 660,180,992; new AVD growth 268,435,456; configured
1792MiB RAM plus unchanged 1792MiB QEMU overhead 3,758,096,384; minor 134,217,728.
Adding the 1GiB floor gives 14,587,441,152B below strict 16,106,127,360B. Adding a
concurrent browser 4GiB lease instead gives 18,882,408,448B and **does not fit**.
This guest must follow browser terminal and be freshly admitted against all
actual concurrent leases; this document does not grant execution.

TMP free was 1,768,247,296B, above full 1,532,596,224B = original full copied
allocation +256MiB growth +64MiB logs +512MiB floor. Workspace free 503,062,528B
exceeded its independent 128MiB floor. These are measured snapshots, not reserved
space. Admission, runtime, pre-forensic and per-MiB copy checks repeat the actual
floors. After the warm copy its bytes are already in the measured memory baseline
and are not charged twice. The stronger existing GNU full-VIO offline evidence
is preserved; no new Android L1, Service/Binder L2, phone calibration, live pacing
or physical position qualification follows from these controls.
