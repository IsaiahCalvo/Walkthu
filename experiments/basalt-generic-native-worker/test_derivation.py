"""MIT. Exact source reversal; no estimator/build/data execution."""
import json,unittest,hashlib
from pathlib import Path
from derive import derive,HERE
class Derivation(unittest.TestCase):
 def test_every_original_body_and_generated_variant_match(self):
  outputs,proof=derive();saved=json.loads((HERE/'source-derivation.json').read_text())
  self.assertEqual(proof,saved['files'])
  for name,text in outputs.items():self.assertEqual((HERE/name).read_text(),text,name)
 def test_static_host_is_exact_verified_prefix_plus_export_only(self):
  proof=json.loads((HERE/'host-static-proof.json').read_text());source=Path(proof['source_path']).read_bytes();static=(HERE/'host-static.mjs').read_bytes()
  self.assertEqual(hashlib.sha256(source).hexdigest(),proof['source_sha256'])
  self.assertEqual(static,source+proof['static_suffix'].encode())
  self.assertEqual(hashlib.sha256(static).hexdigest(),proof['static_source_sha256'])
  self.assertNotIn('new Function',source.decode());self.assertNotIn('eval(',source.decode())
 def test_processing_manifest_byte_hash_and_native_source_pins(self):
  import re
  text=(HERE/'processing-source.json').read_bytes();digest=hashlib.sha256(text).hexdigest()
  self.assertIn("PROCESSING_IMPLEMENTATION_SHA256='"+digest+"'",(HERE/'software-artifact.mjs').read_text())
  root=Path('/workspace/scratch/indoor-runtime')
  for item in json.loads(text)['sources']:
   source=HERE/item['path'].split('/')[-1]if item['path'].startswith('experiments/basalt-generic-native-worker/')else root/item['path']
   self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(),item['sha256'])
if __name__=='__main__':unittest.main()
