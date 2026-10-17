# Causal streaming camera map

Source under construction, UNRUN. This owner consumes the real chronological
streaming bootstrap internally, then solves each new pose against the previous
map with the unchanged qualified fixed-map PnP math. It never accepts a verified
seed setter or renumbers a prefix. There is no automatic recovery into a new
world after tracking loss. Position, scale in metres, physical up, floor,
walking direction and hardware/calibration qualification remain unknown.

After a pose is accepted using only the old map, absent monotonic feature IDs
can be pruned. Pending points born from two previous independently accepted
poses require an observation at this later accepted pose. They can enter the
map only after this pose was solved, and are available only to subsequent
poses. A point cannot help authorize its birth or check pose. Seed geometry
cannot stand in for the first independently accepted PnP keyframe.

Map maintenance is staged and committed only after all checks complete. Each
map and pending batch has at most80 points, only one past accepted frame is
retained, and the session has4096 accepted-frame/8192 call limits. Every input
and match denominator is kept before pruning or insertion. All transforms stay
in the original bootstrap's arbitrary camera gauge. This is conditional camera
geometry, not room/hallway accuracy, a calibrated pedestrian filter, a plan
registration or a live product provider. Integration and tests are pending.

MIT implementation. Existing imported numerical/vendor modules retain their
own notices. The third-view utility is owned separately; it supplies geometric
compatibility only, while this owner controls source chronology and map use.
