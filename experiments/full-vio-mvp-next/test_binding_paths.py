import hashlib,importlib.util,json,pathlib,sys,tempfile,unittest
from api_source_paths import rebind_tested_sources
ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
OLD=pathlib.Path('/workspace/scratch/native-basalt-model-directory/apps/mobile/modules/walkthu-native-basalt')
CURRENT=ROOT/'apps/mobile/modules/walkthu-native-basalt'
class Controls(unittest.TestCase):
 def fixture(self,tmp):
  current=pathlib.Path(tmp).resolve();(current/'source.kt').write_bytes(b'fixed authored source');old=pathlib.Path('/authored/tested-source');raw=(current/'source.kt').read_bytes();return old,current,{str(old/'source.kt'):{'realpath':str(old/'source.kt'),'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}}
 def test_actual_all23_current_sources_match_actual_API_compile_bytes(self):
  p=ROOT/'experiments/native-basalt-model-directory/results/actual-cached-Android36-API-v1/actual-class-source-pins.json'
  tested=json.loads(p.read_bytes())['tested_production_source_closure'];mapped,proof=rebind_tested_sources(tested,OLD,CURRENT,23)
  self.assertEqual(len(mapped),23);self.assertEqual(len(proof),23);self.assertTrue(all(e['same_source_bytes']for e in proof))
 def test_changed_source_is_not_admitted_by_matching_name(self):
  with tempfile.TemporaryDirectory()as t:
   old,current,tested=self.fixture(t);(current/'source.kt').write_bytes(b'changed source')
   with self.assertRaises(ValueError):rebind_tested_sources(tested,old,current,1)
 def test_foreign_source_prefix_is_rejected(self):
  with tempfile.TemporaryDirectory()as t:
   old,current,tested=self.fixture(t);value=next(iter(tested.values()));value['realpath']='/authored/tested-source-foreign/source.kt'
   with self.assertRaises(ValueError):rebind_tested_sources({value['realpath']:value},old,current,1)
 def test_parent_and_double_slash_spelling_are_rejected(self):
  with tempfile.TemporaryDirectory()as t:
   old,current,tested=self.fixture(t);value=next(iter(tested.values()))
   for name in ['/authored/tested-source/../tested-source/source.kt','/authored//tested-source/source.kt']:
    with self.assertRaises(ValueError):rebind_tested_sources({name:{**value,'realpath':name}},old,current,1)
 def test_current_child_alias_is_rejected(self):
  with tempfile.TemporaryDirectory()as t:
   old,current,tested=self.fixture(t);(current/'real.kt').write_bytes((current/'source.kt').read_bytes());(current/'source.kt').unlink();(current/'source.kt').symlink_to(current/'real.kt')
   with self.assertRaises(ValueError):rebind_tested_sources(tested,old,current,1)
 def test_count_and_original_metadata_must_remain_exact(self):
  with tempfile.TemporaryDirectory()as t:
   old,current,tested=self.fixture(t)
   with self.assertRaises(ValueError):rebind_tested_sources(tested,old,current,2)
   next(iter(tested.values()))['extra']='untrusted'
   with self.assertRaises(ValueError):rebind_tested_sources(tested,old,current,1)
 def test_unknown_original_alias_does_not_become_current_source_proof(self):
  with tempfile.TemporaryDirectory()as t:
   old,current,tested=self.fixture(t);next(iter(tested.values()))['realpath']='/foreign'
   with self.assertRaises(ValueError):rebind_tested_sources(tested,old,current,1)
 def test_original_new_complete_Bash_budget_control(self):
  h=ROOT/'experiments/native-basalt-android-smoke/v2-direct/model-directory-rebuild';sys.path.insert(0,str(h))
  spec=importlib.util.spec_from_file_location('original_model_build_guard_controls',h/'controls.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
  result=unittest.TestResult();m.Controls('test_complete_Bash_budget_overrides_short_partial').run(result)
  self.assertEqual(result.testsRun,1);self.assertTrue(result.wasSuccessful(),str(result.errors)+str(result.failures))
if __name__=='__main__':unittest.main(verbosity=2)
