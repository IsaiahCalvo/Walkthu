"""MIT. Fully AUTHORED raw metadata/poses only. No sealed/public or GT file opened."""
import unittest,copy
from adapter import decode

def fixture(index=0,step=1):
 target=str(9007199254740993+index*50000000*step);scope={'source_clock':'TUMVI-author-common-nanoseconds','clock_epoch':'room1-author-export-1','frame_epoch':'authored-world'};rule={'rate':'source20Hz','step':step,'frame_epoch':'authored-world','module_sha256':'a'*64,'host_sha256':'b'*64,'calibration_sha256':'c'*64,'config_sha256':'d'*64,'processing_id':'authored-processing','processing_sha256':'e'*64};ctx={**scope,'module_sha256':rule['module_sha256'],'host_sha256':rule['host_sha256'],'calibration_sha256':rule['calibration_sha256'],'config_sha256':rule['config_sha256'],'image_processing_identity':rule['processing_id'],'processing_implementation_sha256':rule['processing_sha256'],'native_qualified':False,'physical_accuracy':None,'module_instance_token':'authored-owner'};registration={**scope,'complete':True,'frame_sequence_at_registration':0,'initialization_count':1,'world_establishment_count':0,'handle':1,'context':{k:ctx[k]for k in ['calibration_sha256','config_sha256','image_processing_identity']}};obs={'metadata_complete':True,'available':True,'invalid_event':False,'source_emission_revision':0,'duplicate_events':0,'dropped_events':0,'linearization_order_failures':0,'callback_faults_before_emit':0,'invalid_raw_clock_events':0,'dropped_frames':0,'optimizer_begin':{'attempted':False},'optimizer_finish':None,'linearizations':[]};d={**scope,'target_ns':target,'capture_id':'room1-cam0-'+str(index*step),'consumed_imu_ns':str(int(target)+1),'emission_steady_ns':'100','receipt_steady_ns':'101','revision':0,'maximum_consumed_imu_gap_ns':'5000000','frame':'Basalt-local-world-from-IMU-body-T_world_imu','units':'m','native_qualified_position':False,'generic_context':ctx,'solver_continuity':{'complete':True,'registration':registration,'handle':1,**scope,'target_ns':target,'frame_sequence':str(index+1),'initialization_count':1,'world_establishment_count':1},'source_support_observer':obs,'finite':True,'position':[0.,0,0],'quaternion_wxyz':[1.,0,0,0]};row={'input':{'input_ordinal':index,'source_camera_index':index*step,'rate':rule['rate'],'width':480,'height':480,'source_ns':target,'available_source_ns':str(int(target)+5000000)},'output':d,'provider':{'nativeQualified':False,'physicalAccuracy':None,'state':'waiting','reason':'authored-warming','candidate':None},'features':[],'affines':[]};return row,rule
class AdapterControls(unittest.TestCase):
 def test_initialized_source_not_provider_state(self):
  r,p=fixture();a=decode([r],p,1)[0];self.assertTrue(a['initialized']);self.assertTrue(a['admittedPose']);self.assertEqual(a['providerState'],'waiting')
 def test_lost_keeps_current_initialized_diagnostic_pose(self):
  r,p=fixture();r['provider']['state']='lost';a=decode([r],p,1)[0];self.assertTrue(a['admittedPose']);self.assertEqual(a['providerState'],'lost')
 def test_no_boolean_inferred_from_finite_placeholder(self):
  r,p=fixture();r['output']['solver_continuity']=None;a=decode([r],p,1)[0];self.assertIsNone(a['initialized']);self.assertFalse(a['admittedPose'])
 def test_incomplete_actual_certificate_unknown(self):
  r,p=fixture();r['output']['solver_continuity']['complete']=False;self.assertFalse(decode([r],p,1)[0]['admittedPose'])
 def test_wrong_actual_frame_refuses(self):
  r,p=fixture();r['output']['frame']='camera-pose';self.assertRaises(ValueError,decode,[r],p,1)
 def test_different_model_refuses(self):
  r,p=fixture();r['output']['generic_context']['calibration_sha256']='f'*64;self.assertRaises(ValueError,decode,[r],p,1)
 def test_changed_source_context_not_new_alignment(self):
  a,p=fixture(0);b,_=fixture(1);b['output']['generic_context']['module_instance_token']='other';self.assertRaises(ValueError,decode,[a,b],p,2)
 def test_wrong_capture_not_same_time_pose(self):
  r,p=fixture();r['output']['capture_id']='room1-cam0-999';self.assertRaises(ValueError,decode,[r],p,1)
 def test_wrong_rate_indices_not_retimed(self):
  a,p=fixture(0,2);b,_=fixture(1,2);b['input']['source_camera_index']=1;self.assertRaises(ValueError,decode,[a,b],p,2)
 def test_source_gap_not_interpolated_to_fake_pose(self):
  a,p=fixture(0);b,_=fixture(1);b['input']['source_ns']=str(int(a['input']['source_ns'])+250000001);self.assertRaises(ValueError,decode,[a,b],p,2)
 def test_nonunit_quaternion_unknown_not_normalized_arbitrarily(self):
  r,p=fixture();r['output']['quaternion_wxyz']=[2.,0,0,0];self.assertFalse(decode([r],p,1)[0]['admittedPose'])
 def test_observer_fault_prevents_accuracy_admission(self):
  r,p=fixture();r['output']['source_support_observer']['dropped_events']=1;self.assertFalse(decode([r],p,1)[0]['admittedPose'])
 def test_changed_initialization_counts_cannot_seed(self):
  r,p=fixture();r['output']['solver_continuity']['initialization_count']=2;self.assertRaises(ValueError,decode,[r],p,1)
 def test_noncurrent_consumed_cannot_borrow_future_GT(self):
  r,p=fixture();r['output']['consumed_imu_ns']=str(int(r['input']['source_ns'])-1);self.assertRaises(ValueError,decode,[r],p,1)
 def test_boolean_registration_counters_are_not_integer_proof(self):
  for field,value in [('frame_sequence_at_registration',False),('world_establishment_count',False),('initialization_count',True),('handle',True)]:
   with self.subTest(field=field):
    r,p=fixture();r['output']['solver_continuity']['registration'][field]=value;self.assertRaises(ValueError,decode,[r],p,1)
 def test_boolean_current_handle_is_not_registration_identity(self):
  r,p=fixture();r['output']['solver_continuity']['handle']=True;self.assertRaises(ValueError,decode,[r],p,1)
 def test_boolean_camera_index_is_not_integer_source_identity(self):
  r,p=fixture();r['input']['source_camera_index']=False;self.assertRaises(ValueError,decode,[r],p,1)
 def test_boolean_revision_is_not_exact_revision_zero(self):
  r,p=fixture();r['output']['revision']=False;self.assertRaises(ValueError,decode,[r],p,1)
if __name__=='__main__':unittest.main()
