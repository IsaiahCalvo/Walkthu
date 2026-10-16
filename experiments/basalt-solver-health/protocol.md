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

# Prospective existing659 logging-only causal test

Separate source-frozen test: replay first310 nominal cameras from EACH exact sealed
601incoming ABI tape (620emissions). Includes480firstmaxlambda308 andnext309 plus
240earlierfailures. No new images,frontend,GT orC++compile. Change only exact
config.vio_debug false→true, preserve all other bytes/K/config15/grid40. Replay exact
orderedactual packets, no reconstituted source_valid/IMU/scope; then actual new
finish after310 with only actualscope/returnedhandle. Tape records all newcalls
including that prefixfinish; original601tapes staysealed unchanged. Newfooter is
explicitly causal-prefix completion, NOT full601replay or oldconfig parity artifact.

Each emitted diagnostic must match corresponding original sealed diagnostic in
all numeric/state/graph/clock fields except4actual hostreceipt/emission names.
Logging's numerical transparency is REQUIRED actualevidence, not assumed. Capture
originalcompiled EVAL andACCEPTED/REJECTED/INVALID stderr/stdout externally; attach
actualframeindices at each completedpump and crosscheckexactstepcount/rejections
against observerfinish. Originalprintf roundedvalues remain diagnostic-only, not
fullprecision or physical convergence proof. Warmupnofinish impliesnosteps.
Nonfinite printedvalues retain explicitfailed/null plusrawtext, neverdefault0.
16MiB originalhoststdout/stderr capunchanged,64MiB/file/1MiBmetricrow,
256MiBaggregate monitored/512MiBavailable reserve, freshUUID andownedcleanup.

NEW600s whole/580execution,2cases≤240s each+8authoredsourcecontrols≤45s+guards/
cleanup. CPU3underparentcoordination; sharedmemory/cache contention declared.
On failure preservepartial/failed/unexecuted/unknown andoriginal601proof; no silent
rerun or source/gate/solverparameterchange. No convergence reclassification,
lambda_vee reset, newartifactbuild, autorecovery or app/default/assets changes.
