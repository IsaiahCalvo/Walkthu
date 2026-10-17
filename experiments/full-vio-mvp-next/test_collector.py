"""MIT. Original retained instrumentation + authored parser/collector negatives."""
import copy,hashlib,importlib.util,json,pathlib,sys,tempfile,unittest
HERE=pathlib.Path(__file__).resolve().parent
ROOT=pathlib.Path('/workspace/scratch/indoor-runtime')
SMOKE=ROOT/'experiments/native-basalt-android-smoke'
sys.path.insert(0,str(SMOKE));sys.path.insert(0,str(HERE))
from failure_observation import failed_instrumentation_observation as observe
import dual_collector as candidate
ORIGINAL=SMOKE/'v2-direct/dual_collector.py'
spec=importlib.util.spec_from_file_location('original_dual_collector',ORIGINAL);original=importlib.util.module_from_spec(spec);spec.loader.exec_module(original)
RETAINED=pathlib.Path('/workspace/scratch/native-basalt-android-smoke-guest-017827e59da7424f8fe28dc8e07a86b3/dual-native-smoke-3454c893147a4b389f04cb2b71515786')
PINS={'abi1':('dual-abi1-instrumentation.log','491a954b82d63c96985e3d0f3df2a685767b9ca0628ba1bdef1e862c4665ba52'),
 'direct_v2':('dual-direct_v2-instrumentation.log','ed600d2e067d50871b36d1d2205654a906b8f24c13f4539bedcde0e8736e35ea')}
def actual(label):
 name,digest=PINS[label];raw=(RETAINED/name).read_bytes();assert hashlib.sha256(raw).hexdigest()==digest;return raw.decode()
def marker(**changes):
 v={'walkthu_v2_status':'failed-public8-android-direct-jni-only','failure_stage':'direct-create',
  'failure_class':'IllegalStateException','jni_calls':'0','emissions':'0','witnesses':'0','destroyed':'false','live_handle_at_failure':'false'}
 v.update(changes);return ''.join('INSTRUMENTATION_RESULT: '+k+'='+str(x)+'\n' for k,x in v.items())+'INSTRUMENTATION_CODE: 0\n'
class Controls(unittest.TestCase):
 def test_actual_retained_direct_failure_preserved_without_inventing_entry_or_level1(self):
  r=observe(actual('direct_v2'),'direct_v2',0);self.assertEqual(r['status'],'failed-marker-observed');self.assertEqual(r['failureStage'],'fixed-extracted-ELF-load');self.assertEqual(r['failureClass'],'IllegalStateException');self.assertEqual(r['completedCalls']['value'],0)
  self.assertIsNone(r['nativeEntryCount']);self.assertFalse(r['Level1Proof']);self.assertFalse(r['nativeRuntimeQualified']);self.assertFalse(r['destroyed']);self.assertFalse(r['liveHandleAtFailure'])
 def test_absent_lifecycle_fields_remain_unknown(self):
  t=marker();t='\n'.join(line for line in t.splitlines()if not any(line.startswith('INSTRUMENTATION_RESULT: '+k+'=')for k in ['destroyed','live_handle_at_failure']))+'\n'
  r=observe(t,'direct_v2',0);self.assertEqual(r['status'],'failed-marker-observed');self.assertIsNone(r['destroyed']);self.assertIsNone(r['liveHandleAtFailure'])
 def test_actual_retained_abi1_failure_keeps_connect_scope(self):
  r=observe(actual('abi1'),'abi1',0);self.assertEqual(r['status'],'failed-marker-observed');self.assertEqual(r['failureStage'],'connect-production-client');self.assertEqual(r['completedCalls'],{'counter':'calls','value':0});self.assertFalse(r['ServiceQualified'])
 def test_duplicate_field_is_unknown(self):
  r=observe(marker()+'INSTRUMENTATION_RESULT: jni_calls=19\n','direct_v2',0);self.assertEqual(r['status'],'unknown');self.assertIsNone(r['completedCalls'])
 def test_duplicate_code_and_pass_code_fail_closed(self):
  for t in [marker()+'INSTRUMENTATION_CODE: 0\n',marker().replace('CODE: 0','CODE: -1')]:self.assertEqual(observe(t,'direct_v2',0)['status'],'unknown')
 def test_unknown_stage_never_publishes_arbitrary_text(self):
  r=observe(marker(failure_stage='/private/raw-coordinate-secret'),'direct_v2',0);self.assertEqual(r['status'],'failed-marker-observed');self.assertIsNone(r['failureStage']);self.assertNotIn('raw-coordinate-secret',json.dumps(r))
 def test_unknown_class_never_publishes_arbitrary_text(self):
  r=observe(marker(failure_class='customer-private-value'),'direct_v2',0);self.assertIsNone(r['failureClass']);self.assertNotIn('customer-private-value',json.dumps(r))
 def test_unknown_fields_and_framework_messages_stay_external(self):
  for t in [marker(customerData='private'),marker()+'java.lang.RuntimeException: private\n']:
   r=observe(t,'direct_v2',0);self.assertEqual(r['status'],'unknown');self.assertNotIn('private',json.dumps(r))
 def test_success_marker_cannot_be_a_failed_marker_or_level1(self):
  r=observe(marker(walkthu_v2_status='passed-public8-android-direct-jni-only'),'direct_v2',0);self.assertEqual(r['status'],'unknown');self.assertFalse(r['Level1Proof'])
 def test_counters_canonical_finite_and_bounded(self):
  for v in ['-1','00','65','NaN','1.0','١','9'*10000]:
   with self.subTest(value=v[:20]):self.assertEqual(observe(marker(jni_calls=v),'direct_v2',0)['status'],'unknown')
 def test_impossible_counter_and_destroy_relationships_are_unknown(self):
  for changes in [{'emissions':'1'},{'witnesses':'1'},{'destroyed':'yes'},{'destroyed':'true','live_handle_at_failure':'true'}]:self.assertEqual(observe(marker(**changes),'direct_v2',0)['status'],'unknown')
 def test_bounded_inputs_and_wrong_variant(self):
  for text,label in [(None,'direct_v2'),('x'*65537,'direct_v2'),('\ud800','direct_v2'),(marker(),'foreign')]:
   r=observe(text,label,0);self.assertEqual(r['status'],'unknown');self.assertIsNone(r['outputSha256'])
 def test_current_detailed_stage_and_nonzero_transport_remain_only_observations(self):
  r=observe(marker(failure_stage='model-parent-postcheck',jni_calls='2'),'direct_v2',-9);self.assertEqual(r['failureStage'],'model-parent-postcheck');self.assertEqual(r['adbExit'],-9);self.assertEqual(r['completedCalls']['value'],2);self.assertIsNone(r['nativeEntryCount']);self.assertFalse(r['nativeRuntimeQualified'])
 def test_exact_inverse_preserves_original_success_parsers(self):
  d=json.loads((HERE/'derivation.json').read_bytes());text=(HERE/'dual_collector.py').read_text();self.assertEqual(hashlib.sha256(text.encode()).hexdigest(),d['derived_sha256'])
  for e in reversed(d['edits']):text=text.replace(e['after'],e['before'])
  self.assertEqual(text,ORIGINAL.read_text());self.assertEqual(hashlib.sha256(text.encode()).hexdigest(),d['original']['sha256'])
  self.assertEqual(candidate.parse_v2.__code__.co_code,original.parse_v2.__code__.co_code)
 def run_collect(self,command):
  publications=[]
  with tempfile.TemporaryDirectory()as tmp:
   (pathlib.Path(tmp)/'dual-binding.json').write_text(json.dumps({'abi1':{},'direct_v2':{}}));prior=candidate.__file__;candidate.__file__=str(pathlib.Path(tmp)/'dual_collector.py')
   try:return candidate.collect(command,['authored-adb-device'],candidate.PACKAGE,lambda r:publications.append(copy.deepcopy(r))),publications
   finally:candidate.__file__=prior
 def test_actual_two_failures_keep_both_safe_observations_and_existing_order(self):
  calls=[]
  def command(argv,label,**kwargs):calls.append((argv,label,kwargs));return {'exit':0,'text':actual('abi1'if len(calls)==1 else'direct_v2')}
  r,p=self.run_collect(command);self.assertEqual(r['status'],'failed');self.assertEqual(len(calls),2);self.assertEqual(calls[0][1],'dual-abi1-instrumentation');self.assertEqual(calls[1][1],'dual-direct_v2-instrumentation');self.assertEqual(len(p),4)
  for scope in r['separate_runtime_scopes'].values():self.assertEqual(scope['status'],'failed-or-unknown');self.assertEqual(scope['instrumentation_failure']['status'],'failed-marker-observed')
 def test_command_exception_cannot_reuse_prior_instrumentation(self):
  calls=[]
  def command(argv,label,**kwargs):
   calls.append(label)
   if len(calls)==2:raise TimeoutError('authored-command-failure')
   return {'exit':0,'text':actual('abi1')}
  r,_=self.run_collect(command);self.assertEqual(r['status'],'failed');self.assertEqual(r['separate_runtime_scopes']['direct_v2']['instrumentation_failure']['status'],'unknown');self.assertIsNone(r['separate_runtime_scopes']['direct_v2']['instrumentation_failure']['outputSha256'])
 def test_package_and_unknown_options_cannot_launch_commands(self):
  def forbidden(*a,**kw):raise AssertionError('command-must-not-run')
  for package,kw in [('foreign',{}),(candidate.PACKAGE,{'arbitrary':True})]:
   with self.assertRaises(ValueError):candidate.collect(forbidden,[],package,lambda r:None,**kw)
if __name__=='__main__':unittest.main(verbosity=2)
