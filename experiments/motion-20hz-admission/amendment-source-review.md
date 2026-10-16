# Pre-data source-review amendment

Initial source checkpoint572e880/freeze5cec53c5 remains preserved in Git and
results/history/source-572e880. No candidate/tests/data import, sensor/label rows,
new20Hz metrics or dataset hashes were executed/read before this amendment.
Independent initial source audit f27978ac identifies two gaps: compact output did
not preserve exact window and used-source lineage, and a purported lateral turn
rotated zero lateral components. The suspected execution-helper import issue was
explicitly retracted after following its existing pre-import transitive pin.

Preserve query scope, candidate segment, exact [window_start,window_end), first
and last used raw index/time/scope. Compact scope0 means an exact copy of that
row's query scope, not an unspecified source. Validate four-second length, query
end, actual source ordering, scope consistency and callback availability. Actual
primary50/20window pairing compares raw clock/frame/raw epoch/clock kind, CSV
continuity segment and exact window/query; selected indices and adapter epochs
remain method-specific. Startup/no-window/full-window-mismatch/one-sided counts
are explicit. Original50Hz reference keeps unknown nominal window bounds instead
of fabricating a four-second captured interval.

Define a separate100ms evaluation schedule from actually observed source-clock
callbacks and raw continuity segments, independent of classifier admission.
Missing/reset/capacity-sealed/not-yet-available actual cues are explicit evaluation
UNKNOWNs in per-label support. These are not measured-window cues: no invented
sample/bin/source-use, no feature padding and no fresh candidate after sealing.
Pair actual complete windows only. Full source-row counts and reset-only cues
remain diagnostic counts, not silently dropped. Class boundary guards remain1s;
startup unknowns stay in supported positive denominators. An actual cue may match
a slot only if same target/raw scope/segment, callback index no later than the
slot and its actual source-domain availability is <= the originally observed
slot availability. Later arrivals cannot backfill earlier UNKNOWNs; retain such
actual cues separately. No stale-window substitution is performed.

Raw watermark scope is clock/frame/raw epoch/clock kind (max8). Active window
scope additionally includes derived adapter epoch. An adapter epoch resets the
window but cannot rewind its raw-source watermark or allocate a fresh raw-clock
entry. Ninth distinct RAW scope seals unknown without eviction/reinstantiation.
Independent evaluation UNKNOWN coverage remains if sealing occurs. This tightens
source continuity, without selecting thresholds from historical gap counts.

The turn probe now uses nonzero lateral components (.3,.4), rotated to(-.4,.3)
partway through the authored stream; magnitude/cue state remains invariant while
heading/position stay null. The existing byte-identical hand/walk ambiguity
control remains separate. Added authored serialization, scope/window mismatch,
capacity coverage and delayed-cue prefix controls are unrun until CPU release.
No classifier threshold, source rate, gap tolerance, window length, data split,
public/private physical qualification or acquisition-clock interpretation changes.
