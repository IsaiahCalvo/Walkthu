# Generic model-context source implementation

Implemented in `experiments/basalt-generic-context/`; runtime readiness is false.
No app, current continuity source/prepared inputs, cached object, artifact pin or
queued05cd plan changed. No generic module has been compiled or instantiated.

The owned Worker loader now copies and hashes exact calibration/config UTF-8
strings before its WASI instance is created; it also verifies actual module and
host bytes against a private bootstrap registry. Reviewed processing identities
and implementation hashes come from that registry, not an incoming digest.
Fresh opaque module/owner bindings, loader generation and scope are retained
across creation/emissions. Creation must fulfill with a matching complete fresh
source-owned registration before any frame method becomes available. Old
callbacks/registrations cannot retarget a later owner. Missing, stale, partial,
failed and backpressured states are explicit failures, never a qualified pose.

The source-derived C++ wrapper loads a bounded third readonly WASI file before
loading calibration/config, binds it per engine, and uses that same model in
actual registration and residual diagnostics. The new host is necessary: the
current pinned host intentionally accepts exactly two files, so a manifest-only
caller change would be rejected. The derived host changes only that allowlist,
exact file count, and8KiB manifest bound. Whole wrapper/residual/host reversible
replacement proofs are saved, with original estimator/collector source hashes.
No numerical equation or original convergence/support/eligibility gate changes.

The explicit remaining trust boundary is privileged Worker bootstrap and its
registry/evaluator. The backend validates the manifest but does not independently
hash its filesystem. Exact owned readonly host/file bytes support this scoped
claim; arbitrary third-party WASI hosts do not. This avoids adding a cryptographic
C++ library or claiming attestation that does not exist. No TUMVI model fallback,
native qualification, physical clock/calibration authority or strict-policy
recovery is supplied by context identity.

The registry is empty. Source preparation and recipe emission completed; Python
AST parsing passed. Authored JS lifecycle/ownership tests and Python exact-source
controls are prepared but were not executed while the guest owns memory. These
fake-session/source controls will remain separate from actual compiled-module
qualification. `source-freeze.json` records exact source/output hashes and states.

External prepared source:
`/tmp/walkthu-basalt-generic-context-external/source-9a714e43-0617-41c9-a930-55b4ba4bed14`.
The emitted thin-wrapper recipe is
`/tmp/walkthu-basalt-generic-context-external/compile-recipe-9a714e43.json`
(SHA256`b99448e7f28850f868c9306bb7ecebe117c08e42f2ae7e335b3b0357bd347231`).
It contains exact preflight/compile/link argv and retained source/dependency/
reuse evidence. It is a source-only recipe, not permission to bypass the bounded
owned build supervisor or its full compiler/dependency/object/resource guards.
The unchanged estimator and bridges can be reused after those guards; one new
wrapper TU and link remain necessary. Actual lifecycle negatives, matched-model
numeric parity and independent compiled-closure review are required before any
registry entry or coordinated mobile packaging change. No heavy stage ran here.
