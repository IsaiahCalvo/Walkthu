# Opt-in windowed landmark births

`createWindowedCameraTracker(options)` retains at most eight genuinely accepted
PnP frames/poses, each with at most eighty observations. Seed is excluded.
Currently unmapped IDs choose their earliest surviving observation in that
bounded history, grouped by source frame. The unchanged known-pose birth solver
runs once per group; no best-geometry search or relaxed gates. At most eighty
pending candidates occupy up to eight opaque third-view tickets.

Every current pose is still solved from the old map BEFORE pruning, verifying
or inserting anything. A birth waits for another independently accepted later
pose before insertion; it cannot authorize its birth or check pose. Source/model,
clock ordering, monotonic ID minting, sticky loss and unknown physical units/up/
floor/walking direction remain unchanged. History clears on terminal states.
Canonical tracker/default files are untouched; copied source has an exact inverse
for lifecycle/history/profile edits and unchanged numerical geometry bodies.

The authored slow-motion fixture keeps adjacent parallax below the unchanged
birth gate while cumulative motion grows enough baseline. It must show genuine
bootstrap→old-map PnP→new birth→later independent check→complete map replacement;
its adjacent-only comparator must starve. Additional tests cover false births,
withheld check-pose support, history bounds, repeated/foreign/clock input and
ID resurrection. These controls are unrun until separately authorized.

Real sealed partial60 has only three independently accepted PnP poses172–174.
A wider birth at174 cannot be checked at175 because old-map PnP already fails.
No availability improvement can be inferred from this short clip. Replay uses
all exact provided inputs, fresh101 and existing negatives, with no frontend
rerun, GT, offset selection, threshold adjustment or physical accuracy claim.
