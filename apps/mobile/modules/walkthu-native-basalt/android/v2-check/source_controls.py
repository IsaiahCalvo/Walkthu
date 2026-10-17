# SPDX-License-Identifier: MIT
import difflib, hashlib, json, pathlib, unittest, xml.etree.ElementTree as ET
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[1]
JAVA=ROOT/'android/src/main/java'
KT=JAVA/'expo/modules/walkthunativebasalt'
PORT=json.loads((HERE/'baseline-port.json').read_text())['ports']
DELTA=json.loads((HERE/'semantic-port.json').read_text())['ports']
MODEL=json.loads((HERE/'model-directory-port.json').read_text())
def sha(b): return hashlib.sha256(b).hexdigest()
class SourceControls(unittest.TestCase):
 def prior_model_calls(self,name,body):
  change=MODEL['calls'][name]
  self.assertEqual(sha(body),change['current_sha256'])
  self.assertEqual(''.join(difflib.restore(change['ndiff'],2)).encode(),body)
  prior=''.join(difflib.restore(change['ndiff'],1)).encode()
  self.assertEqual(sha(prior),change['prior_sha256'])
  return prior
 def reverse(self,name):
  p=PORT[name];d=DELTA[name];original=(KT/p['original']).read_bytes();actual=(KT/name).read_text()
  if name=='NativeCallsV2.kt':
   original=self.prior_model_calls('NativeCalls.kt',original)
   actual=self.prior_model_calls(name,actual.encode()).decode()
  self.assertEqual(sha(original),p['original_sha256'])
  self.assertEqual(sha(actual.encode()),d['final_sha256'])
  self.assertEqual(''.join(difflib.restore(d['ndiff'],2)),actual)
  baseline=''.join(difflib.restore(d['ndiff'],1))
  self.assertEqual(sha(baseline.encode()),p['derived_sha256'])
  for e in reversed(p['replacements']): baseline=baseline.replace(e['derived'],e['original'])
  self.assertEqual(baseline.encode(),original)
 def test_calls_reversal(self): self.reverse('NativeCallsV2.kt')
 def test_shared_model_helper_closure(self):
  self.assertEqual(sha((KT/'ModelDirectory.kt').read_bytes()),MODEL['new_helper_sha256'])
  for name,leaf in [('NativeCalls.kt','walkthu-native-basalt-models'),('NativeCallsV2.kt','walkthu-native-basalt-models-v2')]:
   text=(KT/name).read_text();self.assertIn('ModelDirectory.prepare(context.noBackupFilesDir, "'+leaf+'", fresh = false)',text)
   self.assertIn('Os.chmod(it.path,448)',text)
   self.assertNotIn('File(context.noBackupFilesDir',text)
 def test_wire_reversal(self): self.reverse('NativeWireV2.kt')
 def test_elf_reversal(self): self.reverse('ExtractedElfV2.kt')
 def test_service_reversal(self): self.reverse('NativeBasaltServiceV2.kt')
 def test_client_reversal(self): self.reverse('NativeBasaltClientV2.kt')
 def test_module_reversal(self): self.reverse('WalkthuNativeBasaltWitnessV2Module.kt')
 def test_exact_reviewed_java(self): self.assertEqual(sha((JAVA/'org/walkthu/nativebasalt/NativeBatchV2.java').read_bytes()),'e8fc77499514d6f115b62a8bcfad6e3fd8e6499463acdf4a33df54bced74184b')
 def test_private_distinct_processes(self):
  root=ET.fromstring((ROOT/'android/src/main/AndroidManifest.xml').read_text());ns='{http://schemas.android.com/apk/res/android}'
  services=root.find('application').findall('service'); self.assertEqual(len(services),2)
  self.assertEqual({s.attrib[ns+'process'] for s in services},{':walkthu_vio',':walkthu_vio_witness_v2'})
  self.assertTrue(all(s.attrib[ns+'exported']=='false' and s.attrib[ns+'stopWithTask']=='true' for s in services))
 def test_module_registration(self):
  self.assertEqual(json.loads((ROOT/'expo-module.config.json').read_text())['android']['modules'],['expo.modules.walkthunativebasalt.WalkthuNativeBasaltModule','expo.modules.walkthunativebasalt.WalkthuNativeBasaltWitnessV2Module'])
 def test_empty_runtime_gate(self):
  elf=(KT/'ExtractedElfV2.kt').read_text(); self.assertIn('native-v2-runtime-proof-unavailable',elf)
  gradle=(ROOT/'android/build.gradle').read_text()
  for name in ['ARM64','X86_64','SOURCE_RECEIPT','RUNTIME_PROOF']: self.assertIn('NATIVE_BASALT_V2_'+name+'_SHA256',gradle)
  self.assertIn("providers.gradleProperty(key).orNull ?: ''",gradle)
 def test_no_abi1_jni_or_loader_fallback(self):
  self.assertNotIn('NativeBatch.',(KT/'NativeCallsV2.kt').read_text());self.assertNotIn('libwalkthu_basalt_jni.so',(KT/'ExtractedElfV2.kt').read_text())
 def test_no_reply_witness_reencoding(self):
  calls=(KT/'NativeCallsV2.kt').read_text();self.assertIn('return raw',calls);self.assertNotIn('response.toString()',calls);self.assertNotIn('outer.toString()',calls)
if __name__=='__main__': unittest.main()
