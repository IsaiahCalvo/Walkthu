# Separately frozen offline historical-label join

This source follows the actual no-label clique evaluation at `512b6a23`: all
1,374 decisions were sealed as `69ccbd24ed1b7cfdd05ceb46761d6b2b77602150e36c9e4e615c985e27a27871`.
Thirty of the original 40 candidates retained confidence, ten withdrew, and all
1,334 original abstentions stayed abstentions. This new source does not execute
or alter either classifier or guard. Controls and reference access remain held
until separate root leases. Source parsing is not a runtime qualification.

The previous label adapter writes aggregate labels, not an archived per-query
label mask. The previous actual output inventory likewise contains aggregate
labels, predictions, exhaustive support and seals but no per-query labels.
Therefore this plan uses the **unchanged** provided-reference adapter
`cbff5580e6257ab4256bbf426702cfbb75d816c38539050dde42dde650a991ad`
and the same checksummed seven-column NCLT provided trajectory. This is a fresh
offline label read, not a claim that an archived per-query label artifact exists.
No raw reference/vector body has been opened for this source preparation.

`projection.py` adds only query ID/category capture at the exact existing label
branches. Every string replacement must match exactly once in the pinned source.
It preserves all original statements, 8m box-separation rule, 100ms full-window
availability and 30s training eligibility. The untouched original function is
also called separately, and its entire summary must equal both the mechanically
projected summary and the prior safe historical aggregate. The original 1,127
negative, 22 unknown-coverage and 37 false-candidate counts must reconcile. The
newly reconstructed per-query identities come from the same original inputs and
definition; there is no independent archived per-ID mask to compare against.

All sealed predictions/guard decisions and their actual prior receipt are checked
before reference access. A new durable pre-reference seal records their hashes;
the existing verified actual-open observer marks attempted/opened/failed access
inside the factory. It is impossible to select only the ten withdrawn candidates:
the join must account for all 1,374 queries in original order and retain all 171
training windows. Missing, foreign or reordered rows fail the whole attempt.

The safe result will separate withdrawn/retained/unknown confidence for old
provided-reference-negative candidates, and also report candidates with unknown
or unestablished negative labels. It never turns not-negative into positive truth.
Raw per-query categories/IDs remain external. Original predictions and old labels
remain unchanged. No DTW, training, candidate-ID selection, new reference rule,
policy fit, online GT, automatic fix, physical FPR or independent heldout accuracy
claim occurs. This remains development research on the same observed dataset.

The 15 authored controls cover the existing 8m boundary, below-boundary abstention,
missing full-window reference, retained/withdrawn/unknown false hypotheses, absent
training, changed reference definition, corrupted seals, missing/reordered/changed
queries, attempted revival and mismatched aggregate or per-query identities.
They use authored trajectories only. They have not yet run.

The control wrapper uses the checked v4 subreaper owner with 50+6+3+1=60 seconds,
512MiB process AS, 896MiB incremental forecast and explicit joint full-gate growth
reserve. The actual join uses 160+12+6+2=180 seconds, 2GiB process AS and the prior
conservative 3,200MiB incremental forecast, not an unmeasured smaller estimate.
Both require fresh 15GiB anon+shmem+kernel/OOM guards, temporary512MiB/source128MiB
reserves, bounded outputs and observed phase completion. The actual output exact
filesystem requires 352MiB admission and 160MiB retained reserve; raw rows live
only under `/workspace/scratch/learned-revisit-clique-offline-join-output-v1`.
The periodic guard is best effort, not an OS reservation or hard I/O-latency quota.
Provisional receipt, final terminal, actual exit0 and empty owned cleanup are all
mandatory. A same-process final timestamp cannot measure its own exit tail.

Exact commands and hashes are in `COMMANDS.json`. They are proposals for root
resource scheduling, not authorization to execute. Inactive zero reserve requires
the root's explicit current terminal/release basis. No application/source default
or old frozen plan is changed.
