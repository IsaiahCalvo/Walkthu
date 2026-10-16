# Shared cue web compatibility

The full verify workflow on36bcce2 failed. Its API annotations report ten BigInt literal errors under the web consumer’s ES2017 target; the exact run and annotations are retained. Full job-log retrieval returned no bytes, so no per-stage CI test counts are inferred.

The shared cue now uses28 exactly equivalent BigInt(string) constructor expressions. The web target, dependencies and numerical algorithm are unchanged. Independent source review mechanically verifies the entire transformed file, including hexadecimal and underscore-separated constants.

Actual checks on the new b2c4fd24 source:19 existing cue tests, full shared typecheck and full web typecheck all pass,90.095s total under120s. Source/config/package pins stay unchanged and all three owned process groups are absent. This addresses the reported cross-package compiler failure; it is not a new full verify run, phone qualification or accuracy evidence. The separate private replay remains bound to the earlier225195d7 source, rather than borrowing this source identity.
