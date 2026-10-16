# Generic native source review

The reviewed source has no remaining positive-eligibility or ownership blocker
after the full restart-key correction82bf467a. This is a source review with small
current-byte/saved-metadata reconciliation, not hardware/model qualification or
approval of an arbitrary future asset bundle. New mobile integration changes are
outside these pinned source bytes.

Two concrete findings were sent to the writer/root:

- The originalb945 backend handed the full native Camera2 restart key to a loader
  limited to256 UTF8 bytes, while the native profile accepts up to16384 characters
  and the real shared prior serializes the model/processing into that key. The
  correction hashes the exact owned UTF8 key into a bounded manifest label,
  rechecks cancellation after the hash await and keeps the full key in the
  controller/candidate scope. See [backend](/workspace/scratch/indoor-basalt-generic-native-worker/experiments/basalt-generic-native-worker/backend.mjs:44)
  and [profile](/workspace/scratch/indoor-runtime/experiments/native-worker-vio/profile.mjs:12).
- Generic loader retirement throws on an invalid camera response before the copied
  pipeline's older `sourceRejected=true` return branch can run. This is a stricter
  failure path, not equivalent diagnostic-return behavior. The controller still
  withdraws; the actual host remains poisoned and disposal avoids ABI reentry.
  Mono documented this and added an actual failed-visual-source control rather
  than weakening invalid retirement. See [loader](/workspace/scratch/indoor-runtime/experiments/basalt-generic-context/loader.mjs:129),
  [pipeline](/workspace/scratch/indoor-runtime/experiments/basalt-generic-native-worker/pipeline.mjs:43)
  and [retirement](/workspace/scratch/indoor-runtime/experiments/public-worker-vio/retirement.mjs:5).

The native auxiliary review found a separate real restart defect: IDs were formed
from a stable web session plus a decoder-local counter that reset on every native
request. A new request in the same engine could therefore journal a real batch
with a `duplicate-event` core rejection. Root assigned the separate bounded-ID fix
and actual RED/GREEN controls; this audit does not claim it was already fixed in
the root source snapshot. The atomic batch itself retains one envelope, all indexed
actual decisions and explicitly labels the legacy first-decision slot. A core/sink
exception counts failed/unknown and cannot retire VIO; it does not claim complete
raw capture. See [decoder](/workspace/scratch/indoor-runtime/apps/web/src/components/viewer/indoor-tracking/native-auxiliary-decoder.ts:34)
  and [provider](/workspace/scratch/indoor-runtime/apps/web/src/components/viewer/indoor-tracking/native-provider.ts:119).

The source/byte checks establish:

- Current5295052B module hashes to321a2dda…; the83508B host hashes todc47a767….
  The executable static host is exactly those host bytes plus the recorded
  export-only suffix, retaining the CSP-compatible path without JS eval.
- Saved receipt594bfb09… reports601 complete numeric/context/certificate matches
  for each fixed public context plus6 separate authored emissions. Its registry
  remains unadmitted and physical accuracy/native qualification remain unknown
  orfalse. No raw rows or numerical methods were opened/replayed by this reviewer.
- The recorded mechanical reversals recover the exact old pipeline/controller,
  input/candidate/provider and type/source wrappers. This supports the unchanged
  solver/support/rolling equations claim; it does not erase the generic invalid
  response difference above. Processing-source pins match their declared digest.
- Backend reconstruction/copy precedes awaits, verified module/host/model strings
  feed the actual loader create once, and actual creation context/registration
  must match before frames. Private owner tokens and generation checks reject
  stale/cancelled work. Controller close still waits for owned work/disposal;
  synchronous WASM is not claimed preemptible. Worker termination remains the
  outer lifetime boundary.
- `createDeveloperFrameProfile` remains an explicit unmeasured logical-camera,
  orientation/zero-lever-arm, common API timebase, engineering-noise/gravity prior.
  Strict metadata qualification is unchanged. No source-measured extrinsic,
  hardware clock error, geometric inlier, floor/heading, same-world recovery or
  independent device accuracy is invented. The frontend's existing numerical
  parity failure remains labelled failed.

After the source inspection, the writer supplied actual receipt e9ff682c… for
functional53d20efe:3 source controls,61 Node controls and an authored two-resolution
four-frame original-frontend+generic-WASM smoke passed, with0 candidates and0
acquired samples. That is separate owner execution evidence, not a reviewer rerun
or a phone walk. The current reviewer executed only the stdlib metadata checker;
its first overly strict implicit-occurrence assertion was corrected because one
recorded type/value import appears twice while the manifest omits an occurrence
count. Whole-original SHA recovery still has to match exactly.

Exact selected source hashes and current module/host hashes are in
[source-evidence.json](/workspace/scratch/native-auxiliary-integration/docs/research/generic-native-independent-review/source-evidence.json). No app source was changed by this
review and no new runtime/admission gate is introduced.
