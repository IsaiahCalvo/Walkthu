# Separate current runtime metadata attestation proposal

This is SOURCE ONLY and unexecuted. It does not revise the original driver-only
method or its terminal failed receipt. Independent source review and an explicit
parent CPU lease are required before the new metadata entry may run. The root's
full application gate currently owns the sole heavy CPU slot. No test, compiler,
loader, smoke, parser, runtime library or sensor input may run under this proposal
until separately released; public data remains outside even the proposed stage.

## Immutable actual evidence and the exact defect

Original source `d482769`, driver method freeze `38bd8e6a...`, and native attempt
`21f1d1b0-bd96-44e3-a2e7-55ff6c799d21` remain immutable. The actual receipt has
SHA256 `abb8cb086266ecb7d3e791c153d9664d967f2394bee8b96562b6ef0a23a2ce16`.
It records a genuine two-action driver build, six no-sensor manager/initializer
smokes, eight safe authored rejects and an overall **failed** consumed-input gate.
The whole 120.37756206099584 seconds remain charged; cumulative native-stage wall
remains 1508.8604496509797 seconds. No unused native budget transfers here.

The independent actual audit passed 1,126 source/metadata/object/log controls,
SHA256 `0b9b6505f6d0bdc768920f72deb870654d2d7ba88555794e33df0555ab66ef3c`.
It confirms both actual actions, unchanged 35 cached objects/library, parser
checks, actual receipt limits and zero live owned workers. It independently
classifies all 161 rejected raw executable-link paths as current aliases of
160 canonical ELF files in the existing 205-file runtime manifest. It did not
repeat the full 3,628-input/17,344-prefix/runtime rehash or run any native process.
The actual stage remains failed.

The frozen original `verify_profile` calls `validate_frozen_inputs`, which checks
every canonical runtime digest against `dependency-audit.json` SHA256
`3a414f6d820f3f852a0f4df85691ddba1a5a921e8344afc908defd5143f48021`.
The successful starting-cache record follows its pre-build call. The successful
saved `post-deps` query follows its final call, before the exact consumed-input
exception. This frozen source/control-flow evidence supports execution of the
original pre/post canonical comparisons. A dedicated per-file original runtime
ledger does **not** exist. No new code may label current hashes as such a ledger.
The raw aliases/component chains were not selected pre-stage identities, and
their historical bytes or chains cannot be retroactively attested.

## Narrow additive admission

The original 121 owned files, `driver_completion_contract.py`, native receipts,
and original freeze stay unchanged. New `posthoc_runtime_contract.py` reproduces
the original selected-closure, original-source, original-prefix and separately
registered new-driver-object admissions without weakening their mismatch checks.
Only after those branches fail can an additional input pass when all are true:

1. Its dependency output is the executable `walkthu_calibration_driver`, not a
   compile record or cached library link.
2. Its **current** resolved path is exactly a canonical entry in the already
   frozen 205-file runtime manifest, and current bytes match that original digest.
3. Its actual current header is ELF64, little-endian, ET_DYN, x86-64.
4. The immutable original receipt, original method hashes and exact completed
   process sequence establish the original pre/post control-flow basis above.

Compile/header/non-ELF inputs, unlisted canonical paths, mismatching contents,
changed selected inputs and an invented pre/post ledger remain rejected. A
different unlisted canonical file with identical bytes also remains rejected.
The resulting alias record explicitly says historical raw-alias-chain attestation
is false and that a separate per-file original pre/post ledger is absent.

## Proposed bounded metadata entry

After independent source review and a new explicit lease, the proposed command is:

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/openvins-calibration/attest_driver_metadata.py --external /workspace/scratch/openvins-calibration-external --execute
```

The existing interpreter is Python 3.12.14; no package install is needed. The
proposed metadata stage has a separate cumulative **120-second** inclusive cap
over its execution, including failed preflight, receipt writes, reads/hashes
and final checks. It reserves 20 seconds for its final current-identity round.
The stage is one-shot: **any** existing metadata attempt blocks automatic repeat,
including a failed preflight. Pending/malformed wall, an orphan attempt directory,
a nonregular/symlink receipt or an uncommitted pending receipt fails closed.
This stronger rule prevents a later retry being charged from a persisted timing
lower bound. Each attempt receives
a fresh durable external receipt under `driver-metadata-attestations/`.
The entry has no child-process invocation and never writes the cache, native
receipt, source, alias targets, configurations or publication history.

The entry binds the exact original receipt and all 121 original owned pins,
all eight earlier receipts and the single actual driver-attempt set, all 18
actual log hashes, original descriptor bytes/cached actions, both new completed
actions, cached objects, actual driver object/executable and unchanged library.
It parses only the immutable saved 36-compile/two-link dependency text. It checks
all 3,628 selected current identity records, the 205 canonical runtime digests,
and any additional actually consumed original source/prefix pins. It records new
current alias identities and checks every observed input again before completion.
Current canonical bytes are also reconciled with the saved actual loader entries.
The full 17,344-file prefix is not rehashed or newly attested by this narrower
method; relevant original prefix inputs retain their original pin requirement.

All metadata text reads are capped at 8 MiB. File hashing checks the monotonic
deadline between 64 KiB reads. The exact method-freeze bytes are checked again
at the end. Final publication reobserves time **after** the durable receipt write;
an over-cap publication forces a durable failed correction, followed by another
time observation. The final machine-readable stdout observation includes every
terminal durable write and decides the process exit and budget outcome. It must
be retained by the caller alongside the receipt; the persisted receipt explicitly
labels its own timestamp as a lower bound and requires that terminal observation.
A timestamp persisted inside a write is never claimed to include its own write's
completion. There is at most one failed correction, no unbounded finalization
loop, and any overrun remains a failure with the post-publication observed wall.
No extra outer watchdog is claimed. The method performs current observations
and validates immutable receipts; it cannot reconstruct unrecorded historical
alias chains. The original failed native status stays `failed` even if this new
metadata result passes. `public_stage_admitted=false` and native qualification
zero remain explicit.

## Authored controls and next gate

New `test_posthoc_runtime.py` is authored but **unexecuted** during the root CPU
lease. It covers approved current canonical aliases, absence of historical claims,
compile/library/header/non-ELF rejects, unlisted canonical paths, changed contents,
forged observations, missing original pre/post basis, changed selected inputs,
deadline failure, orphan/nonregular/symlink/pending receipt rejection, one-shot
history rejection and slow terminal fsync crossing the cap. Once separately
released, its bounded focused command is:

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/openvins-calibration -p 'test_posthoc_runtime.py' -v
```

Independent source review comes before either command. The focused authored
controls are not actual compiled/parser execution. A later passed metadata stage
would still need independent result audit and a separate runtime-binding review
before any public sensor/image/IMU/reference rows; this proposal grants none.

## Historical publication mapping

Failure checkpoint `7081c24` publishes a separate report rather than overwriting
the prior 85/105/116/127-leaf snapshots. Its six-leaf manifest SHA256 is
`f4e4b1acb2a36895d446e8b4662e21549c74284ed33761b15ef3f921b411ace2`.
This proposal adds a new method freeze and independent actual-audit copy. It does
not change that failure checkpoint, original source freezes or existing report
leaf mappings. New current alias observations must never be copied into the old
selected pre-stage closure or used to flip its original failed gate.

The initial unexecuted proposal `f11c7ff`, method freeze `a7825758...`, is retained
as `results/posthoc-runtime-freeze-before-lifecycle-review.json`. Independent
source finding proof `1ea56ed8...` found missing-receipt history and final-fsync
accounting gaps, plus recommended end-of-stage freeze binding. The source-only
amendment closes those gaps with the explicit timing semantics above; neither
version has executed controls or the metadata entry during the application CPU
lease. This is a new method snapshot, never an amended original native receipt.
