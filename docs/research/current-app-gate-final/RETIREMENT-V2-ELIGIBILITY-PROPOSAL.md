# New disposal eligibility for the exact timed-postcheck attempt — UNRUN

The historical full wrapper remains FAILED, tool exit 1. The historical core
`npm run verify:lint` remains FULL PASS, exit 0. Nothing here rewrites either
result or asks to rerun the successful application command.

The existing v1 retirement CLI remains unchanged and refuses that failed wrapper.
A separately versioned v2 disposal policy may accept only this exact attempt:

* Outer receipt SHA256
  `5081b12aef52076b13406dc630c6815b7c3b153b7fee265035380ef6fd061119`.
* Its exact failure is `postcheck: AssertionError('outer postcheck30s')`;
  `actual_exit` is 0, `source_pre_post_held` is true and the completed body
  postcheck measured 51.201618115999736 seconds against its original 30s cap.
* Core receipt SHA256
  `09684853d10a4800061049828ff6284693a9a7b7bf7c219a5da58bf8e6aefbb3`,
  `passed=true`, `full_verification=true`, stage full, exit code 0. Its normal
  internal phase caps and cleanup all passed.
* Independent outer terminal SHA256
  `8b37693f61495e3b6635871fb16f30469496cce5eb76599ecee51362c4651d3e`,
  actual tool exit 1, whole Bash 1577.24s, captured outer owner epochs/groups
  absent. Recheck all 336 known inner epochs and both groups plus the exact
  independently captured outer chain before any new job or mutation.
* Plan SHA256
  `9fa1b91a8ec4ae0ff55b1610af068ab323b1526033f8cfe6e0c5892de4162b6b`.
  Frozen main and isolated source stay local b8fc9a7d, exact tree
  24da5c38216325cce57eabc0c95e41fb09117284 throughout fresh audit and disposal.

No generic failed status, unknown source guard, interrupted command, nonzero npm
exit, new failure string, different receipt, unknown owner or body mismatch may
use this exception. The default application gate itself has no waived stage.

Before v2 disposal, run a separately frozen **read-only exact-body audit** with
a newly reviewed complete 90s budget, 512MiB Python bound, other 128MiB, inside
1GiB margin, strict global 15GiB/OOM/filesystem guards. The observed completed
51.20s original postcheck justifies this prospective cap. It does not enlarge
the old cap. Use finite outer timeout/cleanup and independent complete Bash
time; sample resources between bounded groups of rows to avoid the original
52.29s observation gap. No application tests/builds or dependency install run.

The fresh audit must pin all original receipts/manifests/tools, confirm Git
HEAD/tree/allowed-generated status, then hash every original and copied source
and installed regular body and check copied identity/stat and every alias.
Validate the exact independent root directory identity. Preserve a new receipt
with actual bounds, samples/gaps, counts, hashes and owner absence; any mismatch,
deadline, resource violation or unknown terminal state blocks disposal. This is
a new audit result, never a retroactive whole-wrapper PASS.

After that PASS and the actual authored function controls/syntax pass, freeze
an exact v2 disposal plan pinning both new results. Retain every v1 narrow scope,
protected-path exclusion, independent-target/original identity+hash check,
complete pre-mutation reconstruction/decision seal, full journal forecast,
per-target fsynced intent, original post-unlink hash, output cap and fresh
resource admission. Keep the original source checkout frozen until disposal
terminates. Only individually eligible duplicate inputs may be unlinked; all
old/original bodies and all generated outputs/caches remain.

Proposed stages are serialized: authored function controls (512MiB, 30s), fresh
exact-body audit (512MiB, 90s), then reviewed v2 disposal (512MiB, 120s). Each
needs a fresh source/plan freeze and root resource GO. No execution or disposal
is authorized by this proposal. No fresh audit, function controls or unlink has
run yet.
