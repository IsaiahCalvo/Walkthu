# Solver health source and sealed metadata investigation

No new estimator execution, GT, policy reclassification or recovery in stage1.
Inspect exact upstream0f3b2b5 and compiled659 observer/ABI source. Project ALL601
nominal rows for each sealed240/480 run, not only firstloss or eligible frames.
Report exact solver classification counts/inclusive ranges, before/at/after first
providerloss, iterations/rejections, active states, mixedlinearization ordering,
actual finite/source/clock/revision flags, PRE/POSTassociationcount changes. No raw
poses/vectors/IDs/coordinates in Git; no error/heading/physical accuracy inference.
Bound120s sourceguard+metadata projection;64MiB/rawfile and1MiB/row, exact601 indices
and rawhash/receipt/headerpins. Metadata malformed/nonboolean/incomplete remains
unknown. Completefalse/false is budgetexhaustion, not converged; false/true with
actual maxlambda reason is failure, not success. Actual laterconvergence cannot
restore sticky lost provider. Sourceclock/consumption/order findings retain counts,
not acquisition authority. Cost is robustvisual+IMU+bias+prior, NOT pixel health.

Original optimize: each rejected trial restores backup state/poses/landmark parameters,
then increments rejection/damping counters. Earlier accepted increments persist.
Wholeframe changes (observations/triangulation and latermarginalization) are not
undone. optimize_and_marg marginalizes and publishes even when solvernonconverged.
PRE observer is before triangulation/optimization; POST afteroptimize+marginalize.
PRE/POSTgraph differences are not matched iteration inlier sets. This explains
why a valid finite emittedstate is distinct from verifiedsolver convergence; it
does not authorize changing provider eligibility.

Candidate source inconsistency requiring a causal test: lambda resets perframe;
lambda_vee initializes atestimatorcreation and resetsonlyafter acceptedsteps, so
rejectedbacktrackingmultipliers can carry into nextframe. This is upstreambehavior,
not yet proven estimatorbug or firstloss cause. Firstdampingfailure remainsreal.
Exact stepf_diff/l_diff/step_norm/lambda unavailable in current observer; original
compiled config.vio_debug logging can expose them without mathrebuild. A separate
prospective traceplan is needed; loggingchanges must match original numeric packets
and maintain rawoutside. No threshold/termination reinterpretation or config sweep.
