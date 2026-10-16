"""Original MIT. Authored solver protocol counterexamples; no estimator or pose data."""
import copy,math,unittest
from classify import classify,MAX_DAMPING,FAULTS

def packet(converged=False,terminated=False,attempts=8,rejected=1,reason=''):
    o={'available':True,'metadata_complete':True,'invalid_event':False,**dict.fromkeys(FAULTS,0),
       'optimizer_begin':{'attempted':True,'active_states':3},
       'linearizations':[{'iteration':0,'numerically_valid':True,'linearization_error':10.0},{'iteration':2,'numerically_valid':True,'linearization_error':9.0}],
       'optimizer_finish':{'converged':converged,'terminated':terminated,'iterations':attempts,'rejected_iterations':rejected,'source_reason':reason,'reason_bytes':len(reason.encode()),'reason_truncated':False}}
    return {'finite':True,'source_support_observer':o}

class TerminationContract(unittest.TestCase):
    def test_finite_budget_is_not_convergence_or_fatal(self):
        r=classify(packet(),7);self.assertEqual(r['category'],'budget-exhausted-with-accepted-step');self.assertEqual(r['acceptedAttempts'],7);self.assertFalse(r['rawConverged']);self.assertFalse(r['rawTerminated'])
    def test_config7_means_eight_inclusive_attempts(self):self.assertEqual(classify(packet(),7)['maximumAttempts'],8)
    def test_config15_uses_16_not_17(self):self.assertEqual(classify(packet(attempts=16,rejected=3),15)['category'],'budget-exhausted-with-accepted-step')
    def test_all_rejected_budget_is_valid_but_not_accepted_iterate(self):
        r=classify(packet(rejected=8),7);self.assertEqual(r['category'],'budget-exhausted-no-accepted-step');self.assertFalse(r['advisoryAcceptedBudgetClass'])
    def test_maximum_damping_is_not_ordinary_budget(self):
        r=classify(packet(terminated=True,attempts=9,rejected=7,reason=MAX_DAMPING),15);self.assertEqual(r['category'],'maximum-damping');self.assertFalse(r['advisoryAcceptedBudgetClass'])
    def test_unknown_early_termination_is_not_budget(self):self.assertEqual(classify(packet(terminated=True,reason='other'),7)['category'],'other-termination')
    def test_successful_last_budget_attempt_can_converge(self):self.assertEqual(classify(packet(converged=True,terminated=True),7)['category'],'converged')
    def test_converged_without_termination_is_contradictory(self):self.assertEqual(classify(packet(converged=True),7)['category'],'unknown-or-malformed')
    def test_converged_without_accepted_attempt_is_contradictory(self):self.assertEqual(classify(packet(converged=True,terminated=True,rejected=8),7)['category'],'unknown-or-malformed')
    def test_false_false_before_budget_is_not_exhaustion(self):self.assertEqual(classify(packet(attempts=7),7)['category'],'unknown-or-malformed')
    def test_extra_attempts_cannot_silently_change_config(self):self.assertEqual(classify(packet(attempts=9),7)['category'],'unknown-or-malformed')
    def test_false_false_nonempty_reason_is_not_known_budget(self):self.assertEqual(classify(packet(reason='unknown'),7)['category'],'unknown-or-malformed')
    def test_nonfinite_error_is_not_a_budget_candidate(self):
        p=packet();p['source_support_observer']['linearizations'][0]['linearization_error']=math.nan;self.assertEqual(classify(p,7)['category'],'invalid-linearization')
    def test_explicit_invalid_linearization_remains_failure(self):
        p=packet();p['source_support_observer']['linearizations'][0]['numerically_valid']=False;self.assertEqual(classify(p,7)['category'],'invalid-linearization')
    def test_inner_rejection_can_skip_relinearization_number(self):self.assertTrue(classify(packet(),7)['advisoryAcceptedBudgetClass'])
    def test_duplicate_linearization_is_not_complete(self):
        p=packet();p['source_support_observer']['linearizations'][1]['iteration']=0;self.assertEqual(classify(p,7)['category'],'unknown-or-malformed')
    def test_finish_counter_must_follow_last_linearization(self):
        p=packet();p['source_support_observer']['linearizations'][1]['iteration']=8;self.assertEqual(classify(p,7)['category'],'unknown-or-malformed')
    def test_observer_faults_are_not_finite_success(self):
        for field in FAULTS:
            p=packet();p['source_support_observer'][field]=1;self.assertEqual(classify(p,7)['category'],'observer-fault')
    def test_unreported_or_nonfinite_state_stays_unavailable(self):
        p=packet();p['finite']=False;self.assertEqual(classify(p,7)['category'],'nonfinite-or-unreported-state')
    def test_incomplete_observer_is_not_budget_evidence(self):
        p=packet();p['source_support_observer']['metadata_complete']=False;self.assertEqual(classify(p,7)['category'],'unknown-or-malformed')
    def test_warmup_without_finish_is_not_solve(self):
        p=packet();o=p['source_support_observer'];o['optimizer_begin']['attempted']=False;o['optimizer_finish']=None;o['linearizations']=[];self.assertEqual(classify(p,7)['category'],'warmup')
    def test_boolean_is_not_attempt_count(self):
        p=packet();p['source_support_observer']['optimizer_finish']['iterations']=True;self.assertEqual(classify(p,7)['category'],'unknown-or-malformed')
    def test_reason_bytes_and_truncation_are_not_ignored(self):
        for field,value in [('reason_bytes',1),('reason_truncated',True)]:
            p=packet();p['source_support_observer']['optimizer_finish'][field]=value;self.assertEqual(classify(p,7)['category'],'unknown-or-malformed')
    def test_no_pose_or_quality_authority_is_emitted_for_any_class(self):
        for p in[packet(),packet(converged=True,terminated=True),packet(rejected=8),packet(terminated=True,reason=MAX_DAMPING)]:
            r=classify(p,7);self.assertIsNone(r['candidate']);self.assertIsNone(r['physicalAccuracy']);self.assertIsNone(r['allTrialCostsFinite']);self.assertIsNone(r['restorationEqualityVerified']);self.assertIsNone(r['finalRetainedCost'])
    def test_input_flags_are_never_rewritten(self):
        p=packet();old=copy.deepcopy(p);classify(p,7);self.assertEqual(p,old)

if __name__=='__main__':unittest.main()
