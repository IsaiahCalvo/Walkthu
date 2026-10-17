"""MIT. Authored reply-correlation fixtures only; no fake estimator/Android runtime is executed."""
import copy,unittest
from validate_case import validate
class Correlation(unittest.TestCase):
 def setUp(self):
  self.context={'artifact_sha256':'a'*64,'calibration_sha256':'b'*64,'config_sha256':'c'*64,'source_clock':'fixture','clock_epoch':'clock1','frame_epoch':'frame1','native_qualified':False,'physical_accuracy':None,'camera_imu_mapping_qualification':None}
  reg={'complete':True,'owned':'fixture-registration'};created={'status':'created','continuity_registration':reg,'native_context':self.context}
  self.case={'model':{'calibration':{'sha256':'b'*64},'config':{'sha256':'c'*64}},'frames':[{'source_ns':'9007199254740993','capture_id':'fixture-camera-0','pump_batches':[[['9007199254740994',0,0,9.81,0,0,0]]]}]}
  d={'target_ns':'9007199254740993','capture_id':'fixture-camera-0','consumed_imu_ns':'9007199254740994','revision':0,'finite':True,**{k:self.context[k]for k in ['source_clock','clock_epoch','frame_epoch']},'native_context':self.context,'emission_steady_ns':'10','receipt_steady_ns':'11','native_qualified_position':False,'sensor_to_host_mapping':None,'physical_up_qualification':None,'solver_continuity':{'complete':True,'registration':reg}}
  retired={'status':'destroyed','continuity_retirement':{'retired':True,'complete':True,'eof_finished':True,'pending_camera_discarded':False,'registration':reg,'last_target_ns':'9007199254740993'}}
  self.rows=[{'input':'authored-parser-fixture'},*({'action':action,'abi_code':0,'response':response}for action,response in [('create',created),('creation',copy.deepcopy(created)),('submit',{'status':'waiting-imu'}),('pump',{'status':'emitted','diagnostic_output':d}),('close',retired)]),{'status':'completed-ABI-calls-only','submitted_frames':1}]
 def result(self):return validate(self.rows,self.case,'a'*64)
 def test_fixture_exact_jlong_domain_correlation(self):
  result=self.result();self.assertEqual(result['emitted_targets'][0]['target_ns'],'9007199254740993');self.assertFalse(result['native_qualified']);self.assertIsNone(result['physical_accuracy'])
 def test_missing_pump_rejected(self):
  del self.rows[4]
  with self.assertRaises(ValueError):self.result()
 def test_duplicate_action_rejected(self):
  self.rows.insert(4,copy.deepcopy(self.rows[4]))
  with self.assertRaises(ValueError):self.result()
 def test_wrong_loaded_artifact_rejected(self):
  self.context['artifact_sha256']='d'*64
  with self.assertRaises(ValueError):self.result()
 def test_revision_boolean_not_zero(self):
  self.rows[4]['response']['diagnostic_output']['revision']=False
  with self.assertRaises(ValueError):self.result()
 def test_wrong_consumed_clock_rejected(self):
  self.rows[4]['response']['diagnostic_output']['consumed_imu_ns']='9007199254740993'
  with self.assertRaises(ValueError):self.result()
 def test_unavailable_or_missing_diagnostic_not_success(self):
  self.rows[4]['response']={'status':'waiting-imu'}
  with self.assertRaises(ValueError):self.result()
 def test_unknown_or_partial_retirement_rejected(self):
  self.rows[5]['response']['continuity_retirement']['complete']=None
  with self.assertRaises(ValueError):self.result()
 def test_pending_camera_retirement_rejected(self):
  self.rows[5]['response']['continuity_retirement']['pending_camera_discarded']=True
  with self.assertRaises(ValueError):self.result()
 def test_foreign_frame_epoch_rejected(self):
  self.rows[4]['response']['diagnostic_output']['frame_epoch']='foreign'
  with self.assertRaises(ValueError):self.result()
 def test_creation_witness_not_reconstructed(self):
  self.rows[2]['response']['continuity_registration']['owned']='other'
  with self.assertRaises(ValueError):self.result()
 def test_receipt_clock_before_emission_rejected(self):
  self.rows[4]['response']['diagnostic_output']['receipt_steady_ns']='9'
  with self.assertRaises(ValueError):self.result()
 def test_boolean_host_clock_rejected(self):
  self.rows[4]['response']['diagnostic_output']['emission_steady_ns']=True
  with self.assertRaises(ValueError):self.result()
if __name__=='__main__':unittest.main()
