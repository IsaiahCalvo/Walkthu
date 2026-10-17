"""MIT. Authored mechanics only; never opens real GT/raw files."""
import math,unittest
from evaluator import aggregate,rigid

def samples(n=25):
 return[{'index':i,'source_camera_index':i,'t_ns':9007199254740993+i*50000000,'position':(i*.01,0.,0.),'quaternion':(1.,0.,0.,0.),'initialized':True,'admittedPose':True,'solverClass':'converged'if i<10 else'budget-exhausted-with-accepted-step','providerState':'conditional'if i<10 else'lost'}for i in range(n)]
def truth(s):return[{'t_ns':v['t_ns'],'position':v['position'],'quaternion':v['quaternion']}for v in s]
class Controls(unittest.TestCase):
 def test_identical_source_path_zero_error(self):
  s=samples();r=aggregate(s,truth(s),20)['summary'];self.assertEqual(r['groups']['all601']['ate']['max'],0);self.assertEqual(r['groups']['all601']['fixedLagTranslation']['count'],5)
 def test_one_rigid_first_pose_alignment(self):
  s=samples();t=truth(s);q=(math.sqrt(.5),0,0,math.sqrt(.5))
  for v in t:v['position']=tuple(x+y for x,y in zip(rigid.rotate(q,v['position']),(4,5,6)));v['quaternion']=q
  self.assertLess(aggregate(s,t,20)['summary']['groups']['all601']['ate']['max'],1e-12)
 def test_scale_error_not_fitted_away(self):
  s=samples();t=truth(s)
  for v in t:v['position']=tuple(x*2 for x in v['position'])
  r=aggregate(s,t,20)['summary'];self.assertGreater(r['groups']['all601']['ate']['max'],.2);self.assertEqual(r['fixedScale'],1)
 def test_no_future_best_anchor(self):
  s=samples();t=truth(s);s[0]['position']=(1.,0.,0.);r=aggregate(s,t,20)['summary'];self.assertEqual(r['firstFiniteInitializedSourceIndex'],0);self.assertGreater(r['groups']['all601']['ate']['mean'],.9)
 def test_missing_first_gt_never_reseeds(self):
  s=samples();t=truth(s)[1:];r=aggregate(s,t,20)['summary'];self.assertFalse(r['firstSourceAnchorReferenceAvailable']);self.assertEqual(r['groups']['all601']['ate']['count'],0);self.assertEqual(r['groups']['all601']['fixedLagTranslation']['count'],0)
 def test_unknown_initialization_not_anchor(self):
  s=samples();s[0]['initialized']=None;s[0]['admittedPose']=False;r=aggregate(s,truth(s),20)['summary'];self.assertEqual(r['firstFiniteInitializedSourceIndex'],1)
 def test_initialized_false_not_finite_origin_assumption(self):
  s=samples();s[0]['initialized']=False;r=aggregate(s,truth(s),20)['summary'];self.assertEqual(r['firstFiniteInitializedSourceIndex'],1)
 def test_forced_anchor_excluded_and_counted(self):
  s=samples();r=aggregate(s,truth(s),20)['summary']['groups']['all601'];self.assertEqual(r['anchorForced'],1);self.assertEqual(r['ate']['count'],24)
 def test_lost_diagnostic_pose_scored_but_never_promoted(self):
  s=samples();r=aggregate(s,truth(s),20)['summary'];self.assertEqual(r['groups']['provider:lost']['alignedQueries'],15);self.assertFalse(r['newCandidateAuthority']);self.assertIsNone(r['nativePhysicalAccuracy'])
 def test_solver_flags_remain_separate_groups(self):
  s=samples();r=aggregate(s,truth(s),20)['summary'];self.assertEqual(r['groups']['solver:converged']['queries'],10);self.assertEqual(r['groups']['solver:budget-exhausted-with-accepted-step']['queries'],15)
 def test_adjacent_group_requires_both_endpoints(self):
  s=samples();r=aggregate(s,truth(s),20)['summary'];self.assertEqual(r['groups']['provider:lost']['adjacentTranslation']['count'],14)
 def test_rpe_not_bridged_across_unknown_pose(self):
  s=samples();s[5]['admittedPose']=False;r=aggregate(s,truth(s),20)['summary']['groups']['all601'];self.assertEqual(r['fixedLagTranslation']['count'],0);self.assertEqual(r['adjacentTranslation']['count'],22)
 def test_rpe_not_bridged_across_source_gap(self):
  s=samples()
  for v in s[5:]:v['t_ns']+=300000000
  self.assertEqual(aggregate(s,truth(s),20)['summary']['groups']['all601']['fixedLagTranslation']['count'],0)
 def test_rpe_translation_detects_wrong_later_step(self):
  s=samples();t=truth(s);s[20]['position']=(1.,0.,0.);self.assertGreater(aggregate(s,t,20)['summary']['groups']['all601']['fixedLagTranslation']['max'],.7)
 def test_rotation_error_not_phone_heading_claim(self):
  s=samples();t=truth(s);s[20]['quaternion']=(math.sqrt(.5),0,0,math.sqrt(.5));self.assertGreater(aggregate(s,t,20)['summary']['groups']['all601']['fixedLagRotation']['max'],1.5)
 def test_antipodal_quaternion_same_rotation(self):
  s=samples();t=truth(s)
  for v in t:v['quaternion']=(-1.,0,0,0)
  self.assertEqual(aggregate(s,t,20)['summary']['groups']['all601']['orientation']['max'],0)
 def test_twenty_ms_closed_bracket(self):
  s=samples(1);t=[{'t_ns':s[0]['t_ns']-10000000,'position':(0.,0,0),'quaternion':(1.,0,0,0)},{'t_ns':s[0]['t_ns']+10000000,'position':(0.,0,0),'quaternion':(1.,0,0,0)}];self.assertTrue(aggregate(s,t,20)['summary']['firstSourceAnchorReferenceAvailable'])
 def test_over_twenty_ms_unknown(self):
  s=samples(1);t=[{'t_ns':s[0]['t_ns']-10000001,'position':(0.,0,0),'quaternion':(1.,0,0,0)},{'t_ns':s[0]['t_ns']+10000000,'position':(0.,0,0),'quaternion':(1.,0,0,0)}];self.assertFalse(aggregate(s,t,20)['summary']['firstSourceAnchorReferenceAvailable'])
 def test_no_extrapolation(self):
  s=samples(1);t=[{'t_ns':s[0]['t_ns']+1,'position':(0.,0,0),'quaternion':(1.,0,0,0)}];self.assertFalse(aggregate(s,t,20)['summary']['firstSourceAnchorReferenceAvailable'])
 def test_exact_large_clock(self):self.assertEqual(rigid.ns('9007199254740993'),9007199254740993)
 def test_noncanonical_clock_refused(self):self.assertRaises(ValueError,rigid.ns,'09007199254740993')
 def test_full_prefix_has_same_anchor_and_errors(self):
  s=samples();t=truth(s);a=aggregate(s,t,20);b=aggregate(s[:15],t,20);self.assertEqual(a['trace'][:15],b['trace'])
 def test_source_rollback_refused(self):
  s=samples();s[2]['t_ns']=s[1]['t_ns'];self.assertRaises(ValueError,aggregate,s,truth(s),20)
 def test_gt_rollback_refused(self):
  s=samples();t=truth(s);t[2]['t_ns']=t[1]['t_ns'];self.assertRaises(ValueError,aggregate,s,t,20)
 def test_admitted_pose_without_initialization_is_not_scored(self):
  s=samples();s[5]['initialized']=None;r=aggregate(s,truth(s),20)['summary'];self.assertEqual(r['groups']['all601']['alignedQueries'],24)
 def test_exact_one_second_rate_lags(self):
  s=samples();r=aggregate(s,truth(s),20)['summary']['groups']['all601']['fixedLagSpanNs'];self.assertEqual(r['min'],1000000000);self.assertEqual(r['max'],1000000000)
if __name__=='__main__':unittest.main()
