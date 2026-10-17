# SPDX-License-Identifier: MIT
# Authored extraction/mutation controls only, UNRUN; no real packet/kernel input.
from pathlib import Path
from tempfile import TemporaryDirectory
import importlib.util, json, unittest
spec=importlib.util.spec_from_file_location('seal_inputs',Path(__file__).with_name('seal-inputs.py'))
mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
class SealControls(unittest.TestCase):
 def fixture(self,base):
  run=base/'run';(run/'actual').mkdir(parents=True);out=base/'out';out.mkdir();prior=base/'prior.json';prior.write_bytes(b'{"authored":"test-only-plan"}\n');mod.PRIOR_SHA=mod.sha(prior.read_bytes())
  receipt={'plan_sha256':mod.PRIOR_SHA,'status':'failed','exit_code':1,'source_unchanged':True,'remaining_owned':[],'remaining_groups':[]};(run/'receipt.json').write_text(json.dumps(receipt))
  cases=[]
  for name,count in mod.CASES:
   profile={'declarationId':'authored','worldEpoch':'authored','resolution':[1,1]};binding=json.dumps(profile,separators=(',',':'));lines=[]
   for sequence in range(count):
    packet={'kind':'native-worker-frame/v1','sequence':sequence,'profileId':'authored','worldEpoch':'authored','frame':{'width':1,'height':1,'authoredFloat':0.0000001},'imuStartupWitness':{'profileBinding':binding},'imuStartupOwner':{}}
    encoded=json.dumps(packet,separators=(',',':')).encode();lines.append(mod.PREFIX+encoded+b'}\n')
   raw=run/'actual'/(name+'-authored-raw.jsonl');raw.write_bytes(b''.join(lines));cases.append({'id':name,'rawSha256':mod.sha(raw.read_bytes())})
  result={'status':'failed','sourceKind':'authored-shared-JS-monotonic-contract-fixture','acquiredSamples':0,'nativeQualified':False,'cases':cases};(run/'actual/result.json').write_text(json.dumps(result));return run,prior,out
 def test_exact_json_substring_preserved_not_reserialized(self):
  with TemporaryDirectory()as d:
   run,prior,out=self.fixture(Path(d));seal=mod.extract(run,prior,out);self.assertEqual(seal['packetCount'],4);line=(run/'actual/diagnostic160-wall-authored-raw.jsonl').read_bytes().splitlines(keepends=True)[0];self.assertEqual((out/'diagnostic160-wall-packet-0.json').read_bytes(),line[len(mod.PREFIX):-2])
 def test_missing_packet_never_reconstructed(self):
  with TemporaryDirectory()as d:
   run,prior,out=self.fixture(Path(d));raw=run/'actual/tracking240-wall-authored-raw.jsonl';raw.write_bytes(b'');result=json.loads((run/'actual/result.json').read_text());result['cases'][1]['rawSha256']=mod.sha(b'');(run/'actual/result.json').write_text(json.dumps(result))
   with self.assertRaisesRegex(AssertionError,'all-original-packets'):mod.extract(run,prior,out)
 def test_changed_original_raw_log_fails_hash_admission(self):
  with TemporaryDirectory()as d:
   run,prior,out=self.fixture(Path(d));raw=run/'actual/diagnostic160-wall-authored-raw.jsonl';raw.write_bytes(raw.read_bytes()+b'\n')
   with self.assertRaisesRegex(AssertionError,'changed-original'):mod.extract(run,prior,out)
 def test_absent_profile_has_no_fallback_model(self):
  with TemporaryDirectory()as d:
   run,prior,out=self.fixture(Path(d));raw=run/'actual/diagnostic160-wall-authored-raw.jsonl';data=raw.read_bytes().replace(b'profileBinding',b'missingBinding');raw.write_bytes(data);result=json.loads((run/'actual/result.json').read_text());result['cases'][0]['rawSha256']=mod.sha(data);(run/'actual/result.json').write_text(json.dumps(result))
   with self.assertRaisesRegex(AssertionError,'missing-original-profile'):mod.extract(run,prior,out)
 def test_incomplete_original_cleanup_remains_failed_admission(self):
  with TemporaryDirectory()as d:
   run,prior,out=self.fixture(Path(d));p=run/'receipt.json';r=json.loads(p.read_text());r['remaining_owned']=[123];p.write_text(json.dumps(r))
   with self.assertRaises(AssertionError):mod.extract(run,prior,out)
if __name__=='__main__':unittest.main()
