"""Original MIT. Solver termination metadata classification, NEVER position/candidate admission."""
import math
MAX_DAMPING='Solver did not converge and reached maximum damping lambda'
PROTOCOL='walkthu-basalt-optimizer-termination/v1'
FAULTS=['source_emission_revision','duplicate_events','dropped_events','linearization_order_failures','callback_faults_before_emit','invalid_raw_clock_events','dropped_frames']

def classify(diagnostic, config_max_iterations):
    if type(config_max_iterations)is not int or not 0<=config_max_iterations<=127:
        raise ValueError('explicit-inclusive-config-budget-required')
    output={'protocol':PROTOCOL,'category':'unknown-or-malformed','configuredMaximumIndex':config_max_iterations,
            'maximumAttempts':config_max_iterations+1,'attempts':None,'rejectedAttempts':None,'acceptedAttempts':None,
            'rawConverged':None,'rawTerminated':None,'linearizationCostsFinite':None,
            'allTrialCostsFinite':None,'restorationEqualityVerified':None,'finalRetainedCost':None,
            'advisoryAcceptedBudgetClass':False,'candidate':None,'physicalAccuracy':None,'reason':'incomplete-metadata'}
    def result(category,reason):
        output.update(category=category,reason=reason)
        return output
    if not isinstance(diagnostic,dict):return result('unknown-or-malformed','diagnostic-object-missing')
    if diagnostic.get('finite')is not True:return result('nonfinite-or-unreported-state','finite-state-not-reported')
    o=diagnostic.get('source_support_observer')
    if not isinstance(o,dict)or o.get('available')is not True or o.get('metadata_complete')is not True:
        return result('unknown-or-malformed','complete-observer-required')
    if o.get('invalid_event')is not False or any(type(o.get(k))is not int or o[k]!=0 for k in FAULTS):
        return result('observer-fault','fault-free-current-observer-required')
    begin=o.get('optimizer_begin');finish=o.get('optimizer_finish');linear=o.get('linearizations')
    if not isinstance(begin,dict)or type(begin.get('attempted'))is not bool or not isinstance(linear,list)or len(linear)>128:
        return result('unknown-or-malformed','begin-or-linearizations-shape')
    if begin['attempted']is False:
        return result('warmup','not-an-attempted-solve')if finish is None and linear==[]else result('unknown-or-malformed','contradictory-warmup')
    if type(begin.get('active_states'))is not int or begin['active_states']<1 or not isinstance(finish,dict)or not linear:
        return result('unknown-or-malformed','attempted-solve-protocol-missing')
    c=finish.get('converged');t=finish.get('terminated');it=finish.get('iterations');rejected=finish.get('rejected_iterations')
    output.update(rawConverged=c,rawTerminated=t)
    if type(c)is not bool or type(t)is not bool or type(it)is not int or type(rejected)is not int or not 1<=it<=config_max_iterations+1 or not 0<=rejected<=it:
        return result('unknown-or-malformed','finish-flags-or-counter-budget')
    output.update(attempts=it,rejectedAttempts=rejected,acceptedAttempts=it-rejected)
    reason=finish.get('source_reason')
    if not isinstance(reason,str)or len(reason.encode())>512 or type(finish.get('reason_bytes'))is not int or finish['reason_bytes']!=len(reason.encode())or finish.get('reason_truncated')is not False:
        return result('unknown-or-malformed','source-reason-incomplete')
    previous=-1
    for row in linear:
        if not isinstance(row,dict)or type(row.get('iteration'))is not int or not previous<row['iteration']<it or previous==-1 and row['iteration']!=0:
            return result('unknown-or-malformed','linearization-order')
        value=row.get('linearization_error')
        if row.get('numerically_valid')is not True or type(value)not in[int,float]or not math.isfinite(value):
            output['linearizationCostsFinite']=False
            return result('invalid-linearization','upstream-asserts-numerical-validity')
        previous=row['iteration']
    output['linearizationCostsFinite']=True
    if c:
        return result('converged','accepted-step-tolerance-met')if t and it>rejected and reason==''else result('unknown-or-malformed','contradictory-convergence')
    if t:
        return result('maximum-damping','source-explicit-failed-LM-termination')if reason==MAX_DAMPING else result('other-termination','source-termination-not-budget-exhaustion')
    if reason!=''or it!=config_max_iterations+1:
        return result('unknown-or-malformed','not-an-exact-budget-exhaustion')
    if rejected==it:
        return result('budget-exhausted-no-accepted-step','finite-retained-state-not-evidence-of-an-accepted-update')
    output['advisoryAcceptedBudgetClass']=True
    return result('budget-exhausted-with-accepted-step','finite-retained-accepted-iterate-with-tolerance-not-met')
