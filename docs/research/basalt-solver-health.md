# Basalt solver termination and retained state

Both sealed601runs emit mostlyconverged solverstates even after the experimental
provider has permanently lost eligibility. This is not recovery qualification.

|601frames|Warmup|Converged|Iterationbudgetexhausted|Maximumdamping|
|---|---:|---:|---:|---:|
|Native240/grid40/config15|4|583|4|10|
|Experimental480/grid40/config15|4|593|2|2|

240firstloss80 combines persistent27<30 and16attempt budgetexhaustion. Its520later
frames contain515converged/5maxdamping.480firstloss308 is maxdamping; later309–463
converge,464maxdamping,465–600converge (291postlossconverged). All1202records passed
checkedtarget/consumed/available clock, finite/revision/sourcecontract fields;
alllinearizations reportnumericallyvalid, with no increasing consecutive outer-loop
mixedcost. This weakens a clock-corruption explanation, not an accuracy guarantee.
Exactcategoryframe ranges/histograms andsourcehashes are committed in new
experiments/basalt-solver-health/results/all601-solver-metadata.json. Projection
ran1.356s/120 and5authored protocolcontrols passed; no estimator/GT rerun.

Pinnedupstream0f3b2b5 and actual659observer source agree: a rejectedstep invokes
backup/restore for frame_states/frame_poses andlandmark direction/inverse-distance.
It restores that trial, retains earlieracceptedsteps, then updates rejection/damping
counters. Maximumlambda explicitly sets nonconverged/terminated. It does not throw,
rollback the wholeframe, delete newlytriangulated landmarks orstop upstream output.
optimize_and_marg still marginalizes, andmeasure publishes lastretainedstate.
Thus maximumdamping is a real solvernonconvergence outcome; it alone does not prove
all emittedstate is nonfinite, physicallywrong or safelypublishable. Ourprovider's
strictloss remains unchanged. Currentrevision0 is emissionrevision, NOT a certified
state-restoration revision/hash. Exactscope/engine identity doesnotfillthatgap.

GraphPRE is beforetriangulation/optimization, POSTafteroptimize+marginalize;
59→115 at480loss308 includes newlandmarks andmarginalization effects, not matched
optimizer iterationinlier sets. The source's VIO filterOutliers remains aTODO;
vio_use_lm:false doesnotdisable this implementedLMloop. Mixed robustvisual/IMU/
bias/prior linearizationcost is not rawpixelhealth or observability evidence.

The upstream lambda value resets perframe; lambda_vee starts2 atestimatorcreation
and resetsonlyonacceptedsteps. That retainedrejectionhistory is a plausible adjacent
source inconsistency. However ALL12maxdamping frames here had at leastoneaccepted
step, which resetslambda_vee; no primary finaldampingcause or numericalfix is proved.
Do not patch it or reinterpretnonconvergence basedon this audit.

CurrentABI lacks rejectedstep f_diff/l_diff/step_norm/lambda and explicitrollback
witness. Concrete implementation now in trace.mjs/run_trace.py: existing659 plus
ONEdebugflag change, exactincoming601tapes restricted toprospectivefirst310prefix
forbothprofiles,620mandatorynumerical-parity emissions. Originalcompileddebug
EVAL/step logs are attached toactualpumpframe indices andcrosschecked against
actualobserverstepcounts. This catches tiny rejectedupdates/modelinvalidity versus
actualcostincrease without inventing diagnostics or rebuilding math. Logs/poses
stayexternal; roundedprintf values will not authorizephysicalhealth or recovery.
Sourcefrozen600whole/580execution,2×240case/8newcontrols,original16MiBhostlogbounds.
At this sourcecheckpoint trace controls/replays are NOTRUN. No app/policy/default/
assets, GT, threshold sweeps, numericalrewrite or sameworldrevival changes.
