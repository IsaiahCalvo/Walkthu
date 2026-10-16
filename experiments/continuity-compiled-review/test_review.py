"""Original MIT. Admission negatives use only authored metadata/files, never raw rows."""
import copy,hashlib,tempfile,time,unittest
from pathlib import Path
from review import Reviewer,creation,maps,merged,complete,step,success,fixed_cases,prior_guard
class Controls(unittest.TestCase):
 def test_current_header_drift(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'header.h';p.write_text('original');pin={'path':str(p),'bytes':8,'sha256':hashlib.sha256(b'original').hexdigest()};p.write_text('changed!')
   with self.assertRaisesRegex(ValueError,'current-byte'):Reviewer(time.monotonic()+2).pin(pin)
 def test_current_module_drift(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'reactor.wasm';p.write_bytes(b'wasm');r=Reviewer(time.monotonic()+2)
   with self.assertRaisesRegex(ValueError,'current-byte'):r.pin({'path':str(p),'bytes':4,'sha256':'0'*64})
 def test_missing_before_map(self):
  with self.assertRaisesRegex(ValueError,'entire-before'):maps({'header':'a'},{'source_after':{'header':'a'}})
 def test_incomplete_after_map(self):
  with self.assertRaisesRegex(ValueError,'entire-before'):maps({'header':'a','model':'b'},{'source_before':{'header':'a','model':'b'},'source_after':{'header':'a'}})
 def test_conflicting_duplicate_source(self):
  with self.assertRaisesRegex(ValueError,'conflicting-duplicate'):merged([{'path':'header','sha256':'a'},{'path':'header','sha256':'b'}])
 def test_failed_build_not_promoted(self):
  with self.assertRaisesRegex(ValueError,'actual-success'):success({'status':'failed','passed':False},'completed-continuity-producer-build',900)
 def test_rejected_step_not_promoted(self):
  with self.assertRaisesRegex(ValueError,'actual-zero'):step({'status':'passed','exit_code':1,'remaining_owned':[],'group_absent':True,'wall_s':1},10)
 def test_zero_exit_outside_cap_fails(self):
  with self.assertRaisesRegex(ValueError,'actual-step-cap'):step({'status':'passed','exit_code':0,'remaining_owned':[],'group_absent':True,'wall_s':11},10)
 def test_prefix_only_is_not_full601(self):
  with self.assertRaisesRegex(ValueError,'complete601'):complete({'status':'completed-exact-continuity-source-replay','expected':601,'completed':101,'numericalParity':101,'completeCertificates':101})
 def test_fake_creation(self):
  with self.assertRaisesRegex(ValueError,'actual-creation'):creation({'schema':'prepared','status':'source-proof'},None,None,None)
 def test_missing_case(self):
  with self.assertRaisesRegex(ValueError,'fixed-two-cases'):fixed_cases({'tracking240'})
 def test_historical_header_change_cannot_use_orchestration_revision(self):
  with self.assertRaisesRegex(ValueError,'historical-orchestration'):prior_guard({'source_before':{'header.h':'old'},'source_after':{'header.h':'old'}},{'header.h':'new'},{'header.h':{'old':'old','current':'new'}},{'header.h':'new'})
 def test_mismatched_model(self):
  c={'calibration':{'sha256':'cal'},'config':{'sha256':'config'},'processing_identity':'model'}
  reg={'handle':1,'complete':True,'contract':'basalt-trial-continuity-registration-v1','frame_sequence_at_registration':0,'initialization_count':1,'world_establishment_count':0,'engine_generation':'1','source_owned_engine_generation':'1','world_generation':'1','physical_same_world':None,'context':{'calibration_sha256':'wrong'}}
  t={'schema':'basalt-continuity-host-registration-evidence-v1','status':'actual-created-before-first-frame','actual_response':{'status':'created','handle':1,'continuity_registration':reg},'context':reg['context']}
  with self.assertRaisesRegex(ValueError,'actual-model'):creation(t,c,{},'tracking240')
if __name__=='__main__':unittest.main()
