# Current public profile cannot establish map registration

The sealed packaged **grid40 / provided DS240square / config7** source has only
two conditional candidate queries, indices123–124. Their horizontal provider
chord is **0.0246438477m**, below the actual engine's unchanged **0.5m** minimum.
Their source-time span is50,002,000ns. No pair in any eligible interval can meet
the registration distance requirement, independently of a tap schedule. This is
an availability failure; finite backend emissions are not position eligibility.

The actual `IndoorTrackingEngine` produced **0/201 estimated states for every one
of four prospectively fixed synthetic tap schedules**: `[0,50]`, `[33,100]`,
`[33,150]`, `[33,200]`. The101-query prefix had0 candidates and0/101 estimates for
all four. Its taps at150/200 remain unexecuted. Nominal provider states were
123waiting,2conditional,76lost; prefix states were101waiting. The engine exposes
no-fix/awaiting-provider/awaiting-registration states in these cases, rather
than inventing a map estimate or translating the provider's loss state into a
new physical observation.

| Fixed indices | Nominal estimates | Queries strictly after second tap | Prefix estimates | Prefix second tap |
|---|---:|---:|---:|---|
|0,50|0/201|150|0/101|executed|
|33,100|0/201|100|0/101|executed|
|33,150|0/201|50|0/101|unexecuted|
|33,200|0/201|0|0/101|unexecuted|

The two fixed taps are arbitrary synthetic sheet positions450,500 and500,500
on a1000px-square sheet. They exercise registration availability, not surveyed
user confirmations or map accuracy. No tap was moved to an eligible output, and
no engine input used reference positions/orientations, fitted coordinates,
browsing, annotations or a synthetic startup pose. The separate causal
separation calculation never feeds a selected opportunity back as an engine fix.
All waiting/lost/ineligible rows remain in the denominators.

One actual invocation completed in **5.621169305s/180s** onCPU1:31/31 authored
controls passed;302/302 saved provider results exactly matched an independent
replay of the existing pinned rolling provider; all404/404 engine-prefix records
matched. Tests exercise startup/early fix, current tie/separation, late fix,
0.5m/10px thresholds, nonsquare pages, stale context, loss, pause, floor/revision,
unsupported browse/annotation/binding inputs, and prefix immutability. Source and
input hashes remained unchanged; all four owned child groups were absent and
original/final residue lists empty. This elapsed time measures a saved-output
analysis, **not** estimator throughput or phone latency. Full types/lint and a
new estimator/browser/native run were outside this lane.

Source chain: `5e99b0f7` preparation, `d009df5e` prospective correction to execute
the installed ELF compiler directly and enforce the allocated resource checks.
The actual freeze is
`b18b35eb7459aa86ff6a413a62310d22e89a17c344b6ed903d8aad2affdec9fb`;
planSHA256 is
`b8b86d8c42091c252e47010c0bb0580227d8b50c371b348c8e8472a93addcbd4`.
The31-control stdout, aggregate, receipt and external-output identities are
preserved in [current-grid40](current-grid40). No raw poses, sensor rows,
trajectories, page projection coordinates or reference data were copied to Git.

The decoded source target/consumed ns and backend emission/receipt ns are retained
as exact strings in memory and the pinned external source. The engine envelope
uses a separately labeled **authored receipt-only replay** schedule made from
source-ns differences. There is no measured source-to-host mapping or acquisition
freshness. Configured gravity XY/Z remains conditional public-rig authority,
with unknown physical up, native qualification, error and walking direction.

The original packaged source whole run remains **failed**, with its prefix UI
failure, incomplete empty transaction and unexecuted frozen case unchanged.
Analysis completion does not repair that failure. The older601-query oracle
fixture's401 estimates belong to a different explicitly fixed two-position
experiment; they do not supply this source's missing interval. A future grid32
source requires its own sealed artifact/profile/output selection and frozen plan;
this result does not choose a grid or alter any eligibility/registration gate.

The shared cgroup was monitored without an OS reservation: peak conservative
anon+shmem+kernel+dirty+writeback was13,698,240,512B, OOM/kill deltas0, max-pressure
event delta0; minimum tmp/overlay free were2,073,575,424B/299,089,920B. Node's384MiB
old-space limit is not a total RSS quota. No latency or isolated-load claim.
