import copy,unittest
from recovery import RecoveryContract
OBSERVER='a'*64

def packet(i=0,**changes):
 # Entirely synthetic contract metadata; no public pixels/features/pose/reference.
 r={'target_ns':str(1000000000+i*150000000),'consumed_imu_ns':str(1005000000+i*150000000),'source_clock':'authored-source','clock_epoch':'authored-clock','frame_epoch':'authored-frame','world_epoch':'authored-world','backend_reset_generation':0,'finite':True,'source_valid':True,'repeated_pixels':False,'empty_pixels':False,'revision':0,'emission_steady_ns':100+i,'receipt_steady_ns':101+i,'maximum_consumed_imu_gap_ns':5000000,'current_ids':list(range(1,41)),'shared_ids':list(range(1,41)),'bbox_area_ratio':.2,'current_graph_landmark_ids':list(range(1,41)),'verified_graph_inlier_ids':list(range(1,41)),'retired_graph_ids':[],'observer_source_sha256':OBSERVER,'graph_verification':'reprojected-current-observations','optimizer_numerically_valid':True,'optimizer_converged':True,'optimizer_accepted_step':True};r.update(changes);return r
class Recovery(unittest.TestCase):
 def fresh(self):return RecoveryContract('authored-world',OBSERVER,'authored-source','authored-clock','authored-frame')
 def gate(self):
  g=self.fresh();g.accept(packet(-1,shared_ids=[]));return g
 def test_first_packet_cannot_invent_shared_prior_context(self):
  self.assertEqual(self.fresh().accept(packet())['state'],'terminal-unknown');g=self.fresh();self.assertFalse(g.accept(packet(shared_ids=[]))['contract_supported']);self.assertTrue(g.accept(packet(1))['contract_supported'])
 def lost(self):
  g=self.gate();self.assertTrue(g.accept(packet())['contract_supported']);self.assertFalse(g.accept(packet(1,verified_graph_inlier_ids=[]))['contract_supported']);return g
 def test_no_observer_health_no_initial_support(self):
  for field in ['observer_source_sha256','graph_verification','optimizer_numerically_valid','optimizer_converged','optimizer_accepted_step']:
   r=packet();r.pop(field);self.assertFalse(self.gate().accept(r)['contract_supported'])
 def test_declared_authored_bridge_requires_three_consecutive_packets(self):
  g=self.lost();self.assertFalse(g.accept(packet(2))['contract_supported']);self.assertFalse(g.accept(packet(3))['contract_supported']);r=g.accept(packet(4));self.assertTrue(r['contract_supported']);self.assertFalse(r['native_qualified_position']);self.assertIsNone(r['metric_pose'])
 def test_unrelated_new_graph_never_reconnects_old_world(self):
  g=self.lost();new=list(range(101,141))
  for i in range(2,7):self.assertFalse(g.accept(packet(i,current_ids=new,shared_ids=[]if i==2 else new,current_graph_landmark_ids=new,verified_graph_inlier_ids=new))['contract_supported'])
 def test_false_reused_ID_bridge_is_terminal(self):
  g=self.lost();r=g.accept(packet(2,retired_graph_ids=list(range(1,41))));self.assertEqual(r['state'],'terminal-unknown');self.assertFalse(g.accept(packet(3))['contract_supported'])
 def test_interrupted_bridge_streak_restarts(self):
  g=self.lost();g.accept(packet(2));g.accept(packet(3,optimizer_converged=False));self.assertEqual(g.accept(packet(4))['recovery_streak'],1)
 def test_repeated_empty_and_source_failures_are_terminal(self):
  for changes in [{'repeated_pixels':True},{'empty_pixels':True},{'source_valid':False},{'finite':False}]:
   g=self.lost();self.assertEqual(g.accept(packet(2,**changes))['state'],'terminal-unknown')
 def test_reset_cannot_reuse_world_origin(self):
  for changes in [{'world_epoch':'other-world'},{'backend_reset_generation':1}]:self.assertEqual(self.lost().accept(packet(2,**changes))['state'],'terminal-unknown')
 def test_missing_or_changed_source_clock_or_frame_is_terminal(self):
  for field in ['source_clock','clock_epoch','frame_epoch']:
   for value in [None,'changed']:
    g=self.lost();r=packet(2);r[field]=value;self.assertEqual(g.accept(r)['state'],'terminal-unknown')
 def test_bool_revision_and_reset_are_invalid(self):
  for changes in [{'revision':False},{'backend_reset_generation':False}]:self.assertEqual(self.gate().accept(packet(**changes))['state'],'terminal-unknown')
 def test_clock_revision_and_gap_fail_closed(self):
  for changes in [{'consumed_imu_ns':'0'},{'revision':1},{'maximum_consumed_imu_gap_ns':20000001},{'target_ns':'1500000000'},{'receipt_steady_ns':0}]:self.assertEqual(self.lost().accept(packet(2,**changes))['state'],'terminal-unknown')
 def test_claimed_shared_ids_must_match_actual_prior_intersection(self):
  g=self.lost();new=list(range(101,141));self.assertEqual(g.accept(packet(2,current_ids=new,shared_ids=new,current_graph_landmark_ids=new,verified_graph_inlier_ids=new))['state'],'terminal-unknown')
 def test_feature_collapse_and_new_ids_cannot_bridge_old_anchor(self):
  g=self.gate();g.accept(packet());g.accept(packet(1,current_ids=[],shared_ids=[],current_graph_landmark_ids=[],verified_graph_inlier_ids=[]));new=list(range(101,141))
  for i in range(2,6):self.assertFalse(g.accept(packet(i,current_ids=new,shared_ids=[]if i==2 else new,current_graph_landmark_ids=new,verified_graph_inlier_ids=new))['contract_supported'])
 def test_graph_membership_without_verified_inliers_is_insufficient(self):self.assertFalse(self.gate().accept(packet(verified_graph_inlier_ids=list(range(1,30))))['contract_supported'])
 def test_fractional_duplicate_negative_and_large_internal_ids_rejected(self):
  for bad in [[1.5],[-1],[1,1],[2**31]]:self.assertEqual(self.gate().accept(packet(current_ids=bad))['state'],'terminal-unknown')
 def test_graph_membership_must_match_current_observation(self):self.assertEqual(self.gate().accept(packet(verified_graph_inlier_ids=[99]))['state'],'terminal-unknown')
 def test_count_and_bbox_gates_not_lowered(self):
  for changes in [{'current_ids':list(range(1,30)),'shared_ids':list(range(1,30)),'current_graph_landmark_ids':list(range(1,30)),'verified_graph_inlier_ids':list(range(1,30))},{'bbox_area_ratio':.049}]:self.assertFalse(self.gate().accept(packet(**changes))['contract_supported'])
if __name__=='__main__':unittest.main()
