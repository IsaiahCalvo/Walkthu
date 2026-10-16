# Historical provenance, not supported entry points

These source snapshots preserve the exact executed preparation/build versions
and patches, verified against the hashes recorded in prior attempt metadata.
Attempt1 build/preparation and its original patch were reconstructed by reversing
only the later mechanical edits, then required to match the previously frozen
SHA-256 exactly. No reconstructed source is passed off as a new execution.

`replay-before-review.py.source` was never executed on estimator data; it records
the reviewed coverage/host-clock guard defects before source-only corrections.
Use the current top-level scripts for new authorized stages. Do not run archived
versions to evade the persisted original budget or fail-closed guards.
