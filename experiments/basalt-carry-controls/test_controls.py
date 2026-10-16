"""Authored contract tests only; do not substitute for actual Basalt execution."""
import copy,json,math,unittest
from pathlib import Path
import numpy as np
from geometry import Q,affine,motion,qmatrix,quaternion,rx,rz
from generate import calibration_for,guards
from evaluate import audit,compare_basis

def fixture(moving=False,rotating=True):
 points=[[i*6+j,50.+i*80,50.+j*80]for i in range(6)for j in range(6)]
 events=[{'type':'imu','t_ns':1000000000+i*5000000}for i in range(1202)];outputs=[];truth=[]
 for i in range(121):
  t=1002500000+i*50000000;p=[i*.02 if moving else 0.,0.,0.];q=quaternion(rz(math.pi*i/240 if rotating else 0)).tolist()
  events.append({'type':'camera','t_ns':t,'capture_id':str(i),'observations':[points,points]})
  truth.append({'t_ns':t,'position':p,'quaternion_wxyz':q})
  outputs.append(dict(target_ns=t,consumed_imu_ns=t+2500000,emission_steady_ns=i*1000000,receipt_steady_ns=i*1000000+10,revision=0,capture_id=str(i),source_clock='authored-shared-nanoseconds',clock_epoch='authored-clock-1',frame_epoch='authored-initial-imu-world-1',frame='Basalt-local-world-from-IMU-body-T_world_imu',units='m',sensor_to_host_mapping=None,native_build=None,physical_up_qualification=None,native_qualified_position=False,finite=True,position=p,quaternion_wxyz=q,support_count=72,persistent_ids=72 if i else 0,pixel_bbox_area_ratio=400*400/(512*512),source_valid=True,support_lost=False,synthetic_support_eligible=i>0))
 return events,outputs,truth

class Controls(unittest.TestCase):
 def test_quaternion_roundtrip_at_pi_and_mixed_axes(self):
  for R in [rx(math.pi),rz(math.pi),rz(.9)@rx(.7),rz(.9)@rx(.7)@Q]:np.testing.assert_allclose(qmatrix(quaternion(R)),R,atol=1e-12)
 def test_finite_difference_body_gyro_and_world_acceleration(self):
  for case in ['stationary-yaw','stationary-roll','straight-yaw-roll','co-rotated-basis']:
   R,p,v,a,w,f=motion(case,3.1);np.testing.assert_allclose(R@f+[0,0,-9.81],a,atol=1e-12)
 def test_affine_uses_full_matrix_and_subtracts_bias(self):
  b,A=affine([1,2,3,.1,.2,.3,.4,.5,.6],True)
  np.testing.assert_allclose(b,[1,2,3]);np.testing.assert_allclose(A,[[1.1,0,0],[.2,1.4,0],[.3,.5,1.6]])
 def test_real_shipped_calibration_preflight_and_negative_oracle(self):
  c=json.loads(Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_ds_calib.json').read_text())['value0'];result=guards(c);self.assertTrue(result['passed']);self.assertGreater(result['negative_force_convention_violation_mps2']['wrong-frame'],1)
 def test_corotation_refuses_unrepresentable_real_scale_or_anisotropic_noise(self):
  c=json.loads(Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_ds_calib.json').read_text())['value0']
  bad=copy.deepcopy(c);bad['calib_accel_bias'][3]=.001
  with self.assertRaises(ValueError):calibration_for(bad,'co-rotated-basis')
  bad=copy.deepcopy(c);bad['accel_noise_std'][0]*=2
  with self.assertRaises(ValueError):calibration_for(bad,'co-rotated-basis')
 def test_rotation_alone_never_creates_travel_direction(self):
  e,o,t=fixture();r,_=audit('stationary-yaw',e,o,t);self.assertEqual(r['available_translation_directions'],0);self.assertTrue(r['all_checks_passed'])
 def test_translation_direction_independent_of_phone_yaw(self):
  e,o,t=fixture(True);r,_=audit('straight-yaw',e,o,t);self.assertEqual(r['scored_direction_error_degrees']['max'],0);self.assertGreaterEqual(r['yaw_travel_separated_windows'],10);self.assertTrue(r['all_checks_passed'])
 def test_clock_retimestamp_not_on_raw_grid_is_rejected(self):
  e,o,t=fixture(True);o[30]['consumed_imu_ns']=o[30]['target_ns'];r,_=audit('straight-yaw',e,o,t);self.assertEqual(r['contract_violations'],1);self.assertFalse(r['all_checks_passed'])
 def test_first_origin_only_does_not_fit_endpoint_or_later_restart(self):
  e,o,t=fixture(True);o[-1]['position']=[9.,0.,0.];r,_=audit('straight-yaw',e,o,t);self.assertGreater(r['position_error_m']['max'],5);self.assertFalse(r['all_checks_passed'])
  e,o,t=fixture(True);o[0]['finite']=False;r,_=audit('straight-yaw',e,o,t);self.assertFalse(r['first_emitted_origin_only']);self.assertEqual(r['scorable_eligible'],0)
 def test_invalid_first_source_cannot_anchor_later_valid_states(self):
  for key,value in [('clock_epoch','wrong'),('revision',1),('consumed_imu_ns',1002500000),('capture_id','wrong')]:
   e,o,t=fixture(True);o[0][key]=value;r,_=audit('straight-yaw',e,o,t);self.assertFalse(r['first_emitted_origin_only']);self.assertEqual(r['scorable_eligible'],0);self.assertFalse(r['all_checks_passed'])
 def test_threshold_failures_do_not_publish_success_or_exit_zero(self):
  from run import completion_status
  self.assertEqual(completion_status(True,False),('controls-failed',2));self.assertEqual(completion_status(False,True),('failed',1));self.assertEqual(completion_status(True,True),('success',0))
 def test_lost_visual_counts_cannot_be_overridden_by_reported_eligibility(self):
  e,o,t=fixture(True)
  for row in e:
   if row['type']=='camera'and row['t_ns']>=4002500000:row['observations']=[[],[]]
  r,_=audit('lost-visual',e,o,t);self.assertGreater(r['support_mismatches'],0);self.assertEqual(r['directions_at_or_after_loss_target'],0)
 def test_known_wrong_frame_does_not_become_native_qualification(self):
  e,o,t=fixture(True);r,_=audit('wrong-frame',e,o,t);self.assertGreater(r['mechanically_eligible'],100);self.assertEqual(r['qualified_simulation_states'],0);self.assertEqual(r['native_qualified_positions'],0)
 def test_basis_pair_removes_only_known_body_basis(self):
  a={};b={}
  for i in range(101):
   T=np.eye(4);T[:3,:3]=rz(i*.01);T[0,3]=i*.01;a[i]=T;U=T.copy();U[:3,:3]=T[:3,:3]@Q;b[i]=U
  self.assertTrue(compare_basis(a,b)['passed']);self.assertFalse(compare_basis(a,a)['passed'])
if __name__=='__main__':unittest.main()
