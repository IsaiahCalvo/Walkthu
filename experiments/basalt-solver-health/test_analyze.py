"""MIT authored protocol controls, not estimator or physical accuracy tests."""
import unittest
import analyze as a
class ProtocolControls(unittest.TestCase):
 def fixture(self,c=True,t=True,it=3,rejected=0,reason=''):
  return{'metadata_complete':True,'optimizer_begin':{'attempted':True},'linearizations':[{'iteration':0,'numerically_valid':True,'linearization_error':1.0}],'optimizer_finish':{'converged':c,'terminated':t,'iterations':it,'rejected_iterations':rejected,'source_reason':reason}}
 def test_maximum_damping_is_nonconvergence_even_with_accepted_steps(self):self.assertEqual(a.category(self.fixture(False,True,9,7,a.MAX_REASON)),'maximum-damping')
 def test_budget_exhaustion_not_convergence_or_malformed(self):self.assertEqual(a.category(self.fixture(False,False,16,0)),'iteration-budget-exhausted')
 def test_all_rejected_is_valid_failure_and_nonboolean_is_unknown(self):
  self.assertEqual(a.category(self.fixture(False,True,8,8,a.MAX_REASON)),'maximum-damping');self.assertEqual(a.category(self.fixture(1,True)),'unknown-or-malformed');self.assertEqual(a.category(self.fixture(True,False)),'unknown-or-malformed')
 def test_initial_warmup_and_incomplete_events_remain_distinct(self):
  self.assertEqual(a.category({'metadata_complete':True,'optimizer_begin':{'attempted':False},'linearizations':[],'optimizer_finish':None}),'warmup');self.assertEqual(a.category({}),'unknown-or-malformed')
 def test_exact_ranges_and_ns_no_float_loss(self):
  self.assertEqual(a.ranges([0,1,3,4,5,8]),[[0,1],[3,5],[8,8]]);self.assertEqual(a.ns('1510000000000000001'),1510000000000000001)
  for value in [1510000000000000001,'01','9223372036854775808']:
   with self.assertRaises(ValueError):a.ns(value)
if __name__=='__main__':unittest.main()
