import importlib.util,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
HERE=Path(__file__).resolve().parent
def module(name):
 spec=importlib.util.spec_from_file_location(name,HERE/(name+'.py'));value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
class DetectorSource(unittest.TestCase):
 def test_exact_original_functions_survive_generation(self):
  m=module('extract_detector');parts=m.bodies();m.generate();root=m.ROOT/'detector-port';scalar=(root/'opencv_fast_scalar.cpp').read_text()
  for name in ['FAST_t','makeOffsets','cornerScore16']:self.assertIn(parts[name],scalar)
  for file,symbol in [('basalt_detect_native.cpp','detectKeypointsExtracted'),('basalt_detect_scalar.cpp','detectKeypointsScalar'),('basalt_detect_entry.cpp','detectKeypoints')]:self.assertIn(parts['detectKeypoints'],(root/file).read_text().replace(symbol+'(','detectKeypoints('))
 def test_selected_file_identity_and_size_are_known(self):
  m=module('extract_detector');r=json.loads((m.ROOT/'source-acquisition-receipt.json').read_text());self.assertLess(r['transferred_bytes'],16*1024*1024)
  for name,entry in r['files'].items():self.assertEqual(__import__('hashlib').sha256((m.OPENCV/name).read_bytes()).hexdigest(),entry['sha256'])
 def test_nonunique_extraction_markers_fail_closed(self):
  m=module('extract_detector')
  with self.assertRaises(ValueError):m.interval('start start end','start','end')
class AcquisitionBounds(unittest.TestCase):
 def test_response_reaching_cap_is_rejected_without_saving_source(self):
  m=module('acquire_source')
  class Response:
   status=200;headers={}
   def geturl(self):return 'https://sources.debian.org/example'
   def read(self,count):return b'x'*count
   def __enter__(self):return self
   def __exit__(self,*args):pass
  with tempfile.TemporaryDirectory()as d:
   root=Path(d);policy=root/'policy.json';policy.write_text(json.dumps({'primary_base_url':'https://sources.debian.org/example/','transfer_cap_bytes':8,'source_cap_bytes':32,'per_request_cap_bytes':4,'per_request_timeout_s':1}))
   with patch.object(m,'ROOT',root),patch.object(m,'POLICY',policy),patch.object(m.urllib.request,'urlopen',return_value=Response()):
    with self.assertRaisesRegex(ValueError,'hard transfer cap'):m.fetch(['file.cpp'])
   r=json.loads((root/'source-acquisition-receipt.json').read_text());self.assertEqual(r['transferred_bytes'],4);self.assertFalse(r['files']);self.assertEqual(r['status'],'failed')
if __name__=='__main__':unittest.main()
