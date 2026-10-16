"""Original MIT. Authored admission and identifiability controls, no public row replay."""
import math,sys,unittest,zipfile,tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'carry-heading'))
from axis_candidate import HorizontalAxisCandidate,horizontal_packet
from catalog import CATALOG,admit,extract_walking_input,inspect_ipin_directory

class AdmissionTests(unittest.TestCase):
 def test_both_cached_datasets_refuse_pedestrian_heading_without_truth(self):
  for dataset in CATALOG:
   with self.subTest(dataset=dataset):
    d=extract_walking_input(dataset,lambda:self.fail('must not open sensor or truth rows'))
    self.assertEqual(d['state'],'refused');self.assertFalse(d['sensor_rows_opened']);self.assertFalse(d['label_rows_opened']);self.assertIsNone(d['packets']);self.assertIsNone(d['walking_heading'])
 def test_existing_ipin_conditional_axis_is_not_removed_or_promoted(self):
  d=admit('ipin2025-track3','conditional-axis');self.assertEqual(d['state'],'conditional-diagnostic-only');self.assertIsNone(d['walking_heading'])
 def test_tum_rig_translation_remains_separate_from_walking(self):
  self.assertEqual(admit('tumvi-room1','conditional-device-translation')['state'],'conditional-diagnostic-only');self.assertEqual(admit('tumvi-room1')['state'],'refused')
 def test_unknown_dataset_refused(self):self.assertEqual(admit('phone-walk-guess')['state'],'refused')
 def test_missing_rights_refused_before_other_evidence(self):
  with patch.dict(CATALOG['ipin2025-track3'],{'rights':None}):self.assertEqual(admit('ipin2025-track3','conditional-axis')['state'],'refused')
 def test_sparse_landmarks_cannot_authorize_intermediate_heading(self):
  with patch.dict(CATALOG['ipin2025-track3'],{'continuous_rig_pose_reference':True}):self.assertEqual(admit('ipin2025-track3')['state'],'refused')
 def test_physical_frame_or_heading_alone_is_insufficient(self):
  for key in ['physical_frame_verified','signed_pedestrian_heading_reference','independent_walking_activity_reference']:
   with patch.dict(CATALOG['ipin2025-track3'],{key:True}):self.assertEqual(admit('ipin2025-track3')['state'],'refused')
 def test_zip_probe_never_opens_sensor_or_reference_members(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'tiny.zip'
   with zipfile.ZipFile(p,'w')as z:z.writestr('example/IPIN2025_T3_ScoringTrial03.txt','never read')
   import catalog
   with patch.object(catalog,'IPIN_BYTES',p.stat().st_size),patch.object(zipfile.ZipFile,'open',side_effect=AssertionError('row-open-forbidden')):
    r=inspect_ipin_directory(p);self.assertEqual(len(r['selected']),1);self.assertFalse(r['sha256_recomputed_this_run']);self.assertFalse(r['sensor_rows_opened']);self.assertFalse(r['label_rows_opened'])
 def test_wrong_archive_size_rejected(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'bad';p.write_bytes(b'no');self.assertRaises(ValueError,inspect_ipin_directory,p)

class IdentifiabilityTests(unittest.TestCase):
 def run_axis(self,stationary=False,sign=1,extra=None):
  c=HorizontalAxisCandidate()
  for i in range(101):
   packet=horizontal_packet(i,[0 if stationary else sign*math.sin(i*.3),0]);packet.update(extra or {});c.accept(packet)
  return c.estimate(2000,'fixture-monotonic-ms',2005)
 def test_stationary_zero_has_no_axis(self):self.assertIsNone(self.run_axis(True)['axis_hypotheses_rad'])
 def test_same_periodic_hand_signal_cannot_classify_walking(self):
  a=self.run_axis(extra={'latent_activity':'stationary-hand-shake'});b=self.run_axis(extra={'latent_activity':'walking'})
  self.assertEqual(a,b);self.assertIsNotNone(a['axis_hypotheses_rad']);self.assertIsNone(a['walking_heading_rad'])
 def test_antipodal_sign_is_not_resolved_by_acceleration_sign(self):
  a=self.run_axis(sign=1);b=self.run_axis(sign=-1);self.assertEqual(a,b);self.assertAlmostEqual(a['axis_hypotheses_rad'][1]-a['axis_hypotheses_rad'][0],math.pi)
 def test_raw_device_axes_cannot_be_borrowed_as_world_axes(self):self.assertIsNone(self.run_axis(extra={'frame_qualified':False})['axis_hypotheses_rad'])
 def test_gravity_not_removed_refuses(self):self.assertIsNone(self.run_axis(extra={'gravity_removed':False})['axis_hypotheses_rad'])
 def test_future_receipt_samples_cannot_supply_current_axis(self):
  c=HorizontalAxisCandidate()
  for i in range(101):c.accept(horizontal_packet(i,[math.sin(i*.3),0],received_ms=3000+i))
  self.assertIsNone(c.estimate(2000,'fixture-monotonic-ms',2005)['axis_hypotheses_rad'])

if __name__=='__main__':unittest.main()
