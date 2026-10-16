# Experimental Basalt provider boundary

Initial source checkpoint from root 58e9778; actual focused checks are recorded
below. No compiler, estimator replay, source acquisition, device walk or customer
data was used. This original MIT leaf is not exported from the shared
barrel yet; root owns integration and the actual Worker caller.

The original app reactor07f3 exposes `graph_health:null`/`optimizer_health:null`.
Its counts, finite pose and source validity cannot establish visual support. The
already built `basalt-incremental-support` module exposes the unchanged actual
observer packet at `diagnostic_output.source_support_observer`; adopting that
artifact avoids a new estimator/ABI build. The helper consumes this exact packet
shape, not authored substitutions for missing backend fields.

Actual reusable artifacts (external, not included here):

| Artifact | SHA256 | Bytes |
| --- | --- | ---: |
| `/workspace/scratch/basalt-incremental-support-external/build/reactor.wasm` | `922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f` | 4657484 |
| `/workspace/scratch/basalt-incremental-support-external/host-f659e80b288c4f629aec472b295bc35b/host.js` | `8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223` | 83249 |

Build receipt c411d13ceb5c9a2ab48d32116cd155f9e9dbc9c3f7498a94b0ba7ed6d542b33f
and runtime freeze b2231f21c80c2e99f738e5d249e02342d021ffa3e4410cd44b643953abfa24b5
identify the existing run. Saved results contain787 queries per native/Node/
Chromium runtime and35 parity/prefix comparisons (max translation difference
3.776073080913368e-12 authored metres, no physical accuracy claim). No numerical
run or raw output rows were repeated/read in this lane. Observed empty vision
converged100/121 times; mono-recycled36 times with zero pre/post graph. Thus
convergence is explicitly insufficient. Original observer graph association
means current IDs in the actual LMDB, not geometric inliers or observability.

## API and qualification

`createBasaltProviderState(owner, declaration)` owns exactly one independently
known runtime handle/source-clock/clock-epoch/backend-frame/world/profile/restart
scope. The loader must verify actual module bytes before supplying its SHA; this
normalizer does not authenticate a caller-provided digest. No benchmark model is
loaded. The declaration is supplied only after the existing native profile's
explicit opt-in for unmeasured Camera2 prior, extrinsics, synchronization, IMU
noise/bias and interpolation assumptions. Both adapter opt-ins must be exacttrue.

`accept({diagnosticOutput,expectedCaptureId,expectedTargetNs})` takes the actual
pump diagnostic and separately known current camera target/ID. It checks the
actual observer and output scope, exact decimal source clocks, current target,
consumed IMU watermark/lookahead/gaps, emission order, complete source metadata,
revision0 and zero dropped/invalid/duplicate callbacks. It admits no altered
geometric/native qualification. Unknown or malformed fields retire continuity;
legacy graph-null module never yields a candidate. Source timestamps are never
rounded to JS numbers or mapped into acquisition/session time.

The original configured constructor uses gravity(0,0,-9.81), so positive modelZ
can be an explicitly accepted conditionalup coordinate. Candidate xM/yM/upM are
source model coordinates; physical gravity/up, scale error, physical floor,
walking heading and accuracy remainnull. This is an unmeasured experimental
model, not a physical-calibration claim. The quaternion stays raw sourceWXYZ;
phone yaw is not walking direction. No plan/page/annotation/equipment fields
enter the state; the actual viewer still needs two explicit fixes and its
unchanged registration gates to display a page estimate.

A candidate requires attempted, valid ordered solver linearizations, actual
normal convergence and a complete mature visual graph, not convergence alone.
Eight exact `(camera,LMDBid,hostSourceNs,hostCamera)` identities must occur in
both pre-triangulation and post-optimization graph and survive across three
supported transitions (at least four emitted inputs). The intersection spans
the whole qualifying window; disjoint pairwise overlaps cannot accumulate.
Host identities prevent recycled numeric IDs being mistaken for continuation.
The8/3 policy is a conservative engineering gate, not learned evidence of
physical reliability. Graph and linearization caps mirror the actual collector.
Negative linearization error is valid upstream behavior and is not reinterpreted
as a probability, reprojection residual or error bound. Actual successful
convergence often leaves `source_reason` empty; empty is valid metadata.

Initial valid warmup/insufficient graph stayswaiting. After a candidate, missing
lineage, nonconvergence, a gap, unknown/loss, revision or clock rollback retires
the entire source. There is no same-world recovery: construct a new backend
world/profile and normalizer, then collect new explicit map fixes. `lose(reason)`
is the immediate stop/background/failed-source entry point. Snapshots/candidates
are owned immutable values; state keeps only two bounded key sets and counters.

Important limit: coherent LMDB identities and convergence do NOT prove correct
visual matches. A false geometric bridge preserving those identities could pass
this conditional gate. Geometric inlier verification, observability, recovery
and physical accuracy staynull even for a candidate. A stronger claim requires
new direct geometric residual/inlier/conditioning instrumentation and independent
validation; this leaf must not fill those fields from feature counts.

## Next executable integration

JS Worker owner should add a separately pinned observed-module runtime profile,
use actual raw observer packets without projection or reconstruction, invoke
this state in the Worker after current frame/profile checks, and preserve full
raw observer/clock provenance locally. It may forward only eligible conditional
pose data with exact source sidecars; use receipt-only envelope with unknown
source mapping. Any lost/unknown callback must immediately invalidate the web
source with no invented prediction/acquisition ordering, and fresh backendworld
must require fresh map registration. Keep old07f3 artifacts/results immutable.
This is not yet app wiring or a qualification of hardware.

Bounded focused checks should run only the new authored test and sharedtypes,
then the existing public ES2017 emit check if root schedules it. Authored cases
cover coherent positive lineage, empty convergence, post-only landmarks, hostID
reuse, pairwise falsebridge, opt-in, causal prefix, snapshot ownership, legacy
ABI, malformed/unknown/epoch/revision/gap/consumption/solver/loss/reset negatives.
No claim of a real-world false-positive rate follows from authored packets.

## Source evidence

These exact local primary implementation/result inputs were read without imports:

| Source | SHA256 |
| --- | --- |
| `experiments/basalt-vio-reactor/reactor.cpp` | `6bb294bbac073965753ce8ff2220fe7c13d63045a9547d81f3b807e662b6f2f9` |
| `experiments/basalt-incremental-support/prepare.py` | `68acb51895868acfa8933f6f2c0fc1d9020cf563d6d85406ef925fb012a76202` |
| `experiments/basalt-incremental-support/diagnostics.h` | `05bdf9eda7f57bfcb2e772ccac91cd9ca3031494743c902ded2e560f7430e431` |
| `experiments/basalt-support-observer/collector.h` | `4131dd1755d19db9d81d02492a1383289d32078d10ed6e286d26486ae75c840d` |
| `experiments/basalt-support-observer/graph_observer.inc` | `7f40478213d9909dd2d473d56ebf503a03f81fd898ee119f251a24f3e7fc0494` |
| `experiments/basalt-support-observer/observer_abi.h` | `b6600e443d7abfee2dbe8ce76b1739b7decdf3d171befa6a3d6b48ed340ed748` |
| `experiments/basalt-incremental-support/results/build-summary.json` | `04acb245dbe2ed6f706f64fc381174e67be3b27caf7dc619d60c0da098a68236` |
| `experiments/basalt-incremental-support/results/runtime-summary.json` | `bb7d465cf7a0b88c6d038c9a54984b1fcf81fd9a12606bd2d64832939b761aaf` |
| `experiments/basalt-incremental-support/results/comparison.json` | `d755eeb7fc45a57da4fcb1d452a7dd18df6232ddde411789d5f9f2400b266420` |
| `experiments/native-worker-vio/pipeline.mjs` | `085eb5b0c787991cfc1f5a81a7ca41e7e5d17995412f17b5dbc3c506470cbf14` |
| `experiments/native-worker-vio/adapter.mjs` | `913f36a9f7242be7cd53d4701d5b760d93deaef8524309c18a52babc33d4dfb2` |
| `experiments/native-worker-vio/profile.mjs` | `dd928ab3b99565861bc01fb2d7588207e482a7a82c012e74f9808e3637ab985d` |

## Stereo identity refinement

The first source196551b passed39 authored tests, shared types and the public
ES2017 check in32.407398s/120 with no remaining owned process. Its actual receipt
1186f12ed556d6ae736959a3fd80d5f47b3869b26f98f2c1fc0d56651fcf8d90
remains external at basalt-provider-state-focused/8ba18bb8-30f0-4712-8eb8-ec74b6f8ee7d.
A subsequent source review identified a stereo counting gap: camera-specific
observation keys could count one LMDB ID twice toward the eight-landmark policy.
The new source requires eight distinct LMDB-ID+host identities while still
requiring camera-specific lineage, and rejects inconsistent hosts for a shared
ID. This does not establish unique physical landmarks. A new authored two-camera/
four-ID negative exercises that distinction. Final matching40-test/types checks
are pending; the original39 pass is not borrowed by the refined source.

## Actual final checks

The refined source3ac95c8 passed **40/40 authored controls**, full shared types
and the complete public-barrel-plus-new-leaf ES2017 check. The final receipt is
`basalt-provider-state-results/final40/receipt.json`, SHA256
`a08e26db297e30aa204e63e505ea813983878dbeda99f3b01349bb1993f13eec`.
Tests took2.531057s, shared types4.915645s and public/leaf ES2017 types8.565108s.
Execution16.099083s, cleanup0.142998s, whole16.352926s all satisfy the declared
110+10/120s limits. All66 input/artifact hashes and4 tools match before/after,
including the actual existing observed module and host. Both original and final
owned-process sets were empty. Root Gradle configuration could overlap by explicit
authorization; no isolated timing/performance inference is made.

The first39-pass snapshot is separately preserved under `initial39`; its source
was subsequently tightened for stereo identity counting. No failed actual test
was observed in this lane. The final positive/negative packet controls establish
software policy behavior only. They do not execute Basalt, provide a real-world
false-positive rate, verify hardware bridge/device behavior or establish physical
calibration, gravity, scale, floor, heading or accuracy. No synthetic packet is
substituted for a missing runtime observer in production.

Root owns the barrel export; JS Worker owns the actual current-observer caller;
the native session/real viewer own consent/receipt event and explicit physical map
fixes. Those app integrations and their meaningful changed tests remain separate.
The saved raw JSON Vitest reports remain external with aggregate hashes; committed
logs contain only test names and static compiler output, not sensor traces.
