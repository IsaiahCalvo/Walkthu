# Separate hooked build and GT-free capture

This is a new executable continuation of the reviewed observer method 79b0fc4,
freeze 91df41de58be997e9204becd091addf3a6b2ff6488e650c913c3bd2b00b14202.
Its 21 Python controls and separate authored C++ owner control actually passed;
that proves neither the full Eigen observer build nor a native capture. The old
source freeze and its historical unexecuted statements remain unchanged. See
the additive controls publication at cebd48a.

The original public six-case source 52bc3f81, all six actual outcomes, and original
driver admission failure remain immutable. Original native cumulative charged
wall remains 1508.8604496509797s. This continuation has no actual native attempt
yet. New build/capture wall is separately charged and never resets that history.

## Fixed policy and scope

Run all six original `.25/.5/1 × frozen/refine` priors in their original order.
There is no selected seed, best-seed return, accuracy threshold, or promotion.
Keep 601 exact first camera 0 queries, 401 warmup and 200 suffix; suffix adaptation
remains on in the same online cases. The new observer does not change original
equations, options, gates, units, rank tolerances or the known calibration prior.
Extrinsics/time offset stay fixed by the original configuration. A fixed
extrinsic block has unknown conditional information, not a rank certificate.
Missing arbitrary physical calibration remains unresolved.

The program never calls the reference/true-K/GT/pose scorer. It reads only pinned
source/build/control metadata, six guessed-prior configuration sets, the existing causal
camera/IMU stage and precisely the 603 selected original TAR bodies. Existing
legacy helpers import stdlib scoring definitions but no scorer/reference API is
called. Native pose/model streams remain external, are hashed, and are never
parsed by this GT-free processor. Raw Jacobians and native logs also stay outside
Git. Conditional local information and original feature NIS/gate counts are
diagnostics, not an observability certificate or a qualified metric provider.

Every camera/update/end packet must match the exact staged query target and the
first strictly later raw IMU row, computed with `bisect_right` on the staged
prefix only. A derived target-time interpolation does not establish target-time
publication. Session/acquisition-to-host mapping stays unknown. No future camera
or reference is supplied to the estimator or processor.

## Build command and admission

With a separately reviewed, explicitly released binding and a fresh CPU lease:

```
PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 BLAS_NUM_THREADS=1 \
/usr/bin/timeout --signal=TERM --kill-after=2s 305s \
/workspace/scratch/rgbd-odometry-venv/bin/python \
experiments/openvins-innovation-diagnostics/continuation/bootstrap.py --phase hook-build \
--freeze-sha256 EXACT_METHOD_FREEZE_SHA256 \
--binding /workspace/scratch/openvins-innovation-external/hook-build-release.json \
--binding-sha256 EXACT_RELEASE_BYTES_SHA256 --execute
```

The declared inclusive inner cap is 300s: 60s preflight, 180s exactly five actions,
60s actual dependency/loader/parser/postledger checks. Phase deadlines also
reserve the later phases inside the whole cap. The outer TERM guard is 305s with
2s KILL; it is cleanup supervision, never an extra successful inner allowance.
All source imports/startup, external supervision and final cleanup must be
measured by the independent outer receipt too. Success requires both the durable
receipt lower-bound wall and mandatory final postwrite stdout within 300s.

The five actions are three new TUs (patched UpdaterMSCKF, observer, driver), a
fresh shared-library link using 34 unchanged cached objects plus the two new
library objects, and a fresh executable link. Preserve donor flags and SONAME;
prepend the separate overlay include root and replace executable RPATH's old
cache with the new output directory. No CMake, Ninja query, generation, cache
target, old object/library/executable or configuration is written.

Before the first compiler spawn, hash a dedicated current raw-path/alias/size
input ledger against the original 3628-file closure, already-frozen 205 canonical
runtime namespace, accepted current 161 aliases, tools, cache artifacts and
metadata, and six guessed-prior configuration sets. Hashes of original objects in input-pins
are copied from saved actual artifacts; source preparation did not rehash those
objects. The six small current cache descriptors were hashed in this source
lane. The future executable must actually rehash every admitted input before
and after its attempt. No historical raw-alias claim is introduced.

Audit emitted GCC and GNUld Make dependency records from all five actions.
Unknown/unlisted inputs fail; extra runtime ELF namespace applies only to link
records, never compilation headers. Actual loader output must resolve the new
library exactly once. Run six existing no-sensor option smokes and eight actual
malformed-input rejections. Each malformed sensor case gets a fresh diagnostic
path, must create only its observer header, and may publish no pose; this avoids
mistaking a reused-path O_EXCL failure for parser qualification. No indexed image
exists in those controls. A terminal independent actual build audit is required
before the capture binding can be released. A successful build alone cannot
authorize public input or position qualification.

## Capture command and bounds

Only after independent actual build/closure/loader/parser audit and a new root
CPU lease, use the separate exact binding:

```
PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 BLAS_NUM_THREADS=1 \
/usr/bin/timeout --signal=TERM --kill-after=2s 1085s \
/workspace/scratch/rgbd-odometry-venv/bin/python \
experiments/openvins-innovation-diagnostics/continuation/bootstrap.py --phase hook-capture \
--freeze-sha256 EXACT_METHOD_FREEZE_SHA256 \
--binding /workspace/scratch/openvins-innovation-external/hook-capture-release.json \
--binding-sha256 EXACT_RELEASE_BYTES_SHA256 --execute
```

Inclusive 1080s: 90 preflight, 180 existing-stage/TAR reconciliation, 600 six native
commands with 100 each including cleanup, 120 processor with 18 each, 90 final
identity checks/receipts. The actual input phase is anchored before archive and
stage verification, includes its reconciliation receipt write, and has one 180s
deadline. There is no extra staging allowance. The old stage is reused readonly;
its camera paths/order, IMU prefix bytes, 601 image hashes and selected member
identity are verified against the original archive. The pinned old TAR helper
seeks over unselected bodies, including GT/K. There is no extraction or next-row
camera access.

Each native case has a fresh exclusive diagnostic path. Original pose/log caps
are 128MiB each; the observer enforces 64MiB stream/512KiB line/128×128 matrix and
2048 updates. Reserve all three potential files before spawn against the 1GiB
combined derivative cap and available disk. Process only after all six native
processes have terminal no-child receipts. Keep partial/failing candidate state
and unavailable diagnostics. `completed-diagnostics` means this fixed experiment
completed, never that all native commands succeeded or all diagnostics exist.
A failed native candidate cannot recover through successful packet processing.

Both phases are one-shot: any existing attempt directory, including an orphan
without a receipt, blocks entry. No retry/fix after inputs. All process wrappers
use fresh groups and bounded cleanup; the outer independent supervisor must
track descendant groups while the leader lives, preserve stdout and verify/kill
any remaining owned group even after a wrapper crash. It must not rely only on
GNUtimeout to terminate separately created sessions. A missing terminal stdout,
unknown cleanup, cap violation or partial source/input check is failure/unknown,
never success. Old method failure is never rewritten.

## Authored controls, still unexecuted

18 stdlib controls cover exact five-action/34-object plan, original flag guard,
duplicate database output, dependency record shape, strict context/brackets,
unreleased binding, orphan attempt, terminal cap and absence of scorer calls.
Run once under a separate 20s lease:

```
PYTHONDONTWRITEBYTECODE=1 /usr/bin/timeout --signal=TERM --kill-after=2s 18s \
/workspace/scratch/rgbd-odometry-venv/bin/python \
experiments/openvins-innovation-diagnostics/continuation/bootstrap.py --phase controls \
--freeze-sha256 EXACT_METHOD_FREEZE_SHA256 \
--binding /workspace/scratch/openvins-innovation-external/continuation-controls-release.json \
--binding-sha256 EXACT_RELEASE_BYTES_SHA256 --execute
```

Freeze exact source, get independent source ACK, then actual controls and their
review before any native build. The three phase release examples are deliberately
unreleased. Populate a fresh external binding only from exact reviewed receipts;
the example never grants admission. The capture binding additionally needs the
actual new build receipt, mandatory terminal and independent actual review.

## Source-review amendment before any continuation execution

Initial c3cee3c/freeze 542aea source and its three concrete findings are retained
in history/initial-freeze.json and history/initial-independent-source-findings.json
(SHA 628502648cf273a591eac0392ceb7c711e321fb8fd27a5c728f7ed193716f5b1).
The new freeze corrects these before any compiler, controls or data execution:

- Preserve original quoted sibling-header lookup by adding the exact original
  ov_msckf/src/update include directory after the overlay root. Original header
  bytes remain under the admitted pre/post input ledger; no numerical body changes.
- Start a stdlib-only bootstrap clock before experiment imports. Require the
  externally expected freeze and released binding hash, verify the exact source
  review and imported closure, and serve all project imports from checked cached
  bytes. Parse/hash identical metadata bytes. Direct entrypoints refuse before
  any project import; the early clock carries into their phase/whole deadlines.
  The independent outer supervisor must pin bootstrap.py before invocation and
  measure actual startup plus terminal cleanup inside the declared whole cap.
- If a candidate helper unexpectedly raises after its durable launch callback,
  preserve its actual started/PID evidence but explicitly mark terminal outcome
  and cleanup unknown. Such a case cannot become not-executed or completed.

The 18 controls include 13 plan/protocol controls (including sibling-header
lookup) plus five bootstrap/cache/launch-exception regressions; all remain unrun. Completion of
the experiment still does not imply success of every native or diagnostic case.

The controls phase uses the same verified-source bootstrap and a fresh controls
binding, but requires only its expected freeze and exact source ACK: there is
no circular requirement for a prior controls result. Raw test entry/discovery
refuses before project imports. It runs the 18 controls in
an actual __main__ module so unittest discovers their class, then durably records
its exit and mandatory postwrite wall. The independent outer log review must
also observe exactly 18 executed checks. Build/capture subsequently require the
separate actual controls review before any compiler/loader/parser/data process.

The bootstrap creates the one-shot phase marker before admission checks. Failed
binding/source admission is durably failed; a crash/orphan is unknown and blocks
retry. Successful bootstrap passes its exact root/early start to the entry; the
entry may continue that marker only, not create a second attempt. All imported
project bytes come from the verified cache, even if an on-disk helper changes
later; final source checks still reject any persistent drift.
