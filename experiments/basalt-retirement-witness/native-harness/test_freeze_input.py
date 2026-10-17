"""MIT. Authored file/schema controls only, not valid kernel/calibration claims."""
import copy,hashlib,importlib.util,json,tempfile,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('retirement_input_freezer',Path(__file__).with_name('freeze-input.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)

class FreezeInputControls(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.root=Path(self.temp.name)
        def file(name,data):
            p=self.root/name;p.write_bytes(data);return {'path':str(p),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
        self.cal=file('cal.json',b'{"authored_fixture":"not-a-kernel-calibration"}')
        self.cfg=file('cfg.json',b'{"value0":{"config.vio_max_iterations":15}}')
        declaration={'schema':'walkthu-native-jni-model-declaration/v1','calibration_sha256':self.cal['sha256'],'config_sha256':self.cfg['sha256']}
        self.decl=file('declaration.json',json.dumps(declaration).encode());self.evidence=file('evidence.json',b'{"authored":true}')
        self.gray=file('gray.bin',bytes(64*64))
        self.case={'schema':'walkthu-native-core-case/v1','derivation':{'source_kind':'authored-schema-fixture-not-kernel-data','clock_basis':'authored-ns','raw_to_grid_identity':'authored-no-pairing-inference','evidence':self.evidence},'model':{'calibration':self.cal,'config':self.cfg,'declaration':self.decl},'frames':[{'ordinal':0,'source_ns':'100','capture_id':'authored-one','source_valid':True,'width':64,'height':64,'row_stride':64,'gray':self.gray,'paired_grid':[],'pump_batches':[]}]}
    def tearDown(self):self.temp.cleanup()
    def run_freeze(self,case=None):
        b=json.dumps(case or self.case).encode();p=self.root/'case.json';p.write_bytes(b);return module.freeze(str(p),hashlib.sha256(b).hexdigest())
    def test_exact_frozen_reference_closure_without_kernel_claim(self):
        result=self.run_freeze();self.assertEqual(result['frames'],1);self.assertFalse(result['kernel_executed']);self.assertEqual(len(result['files']),6);self.assertIsNone(result['physical_accuracy'])
    def test_independent_wrong_case_hash_refused(self):
        b=json.dumps(self.case).encode();p=self.root/'case.json';p.write_bytes(b)
        with self.assertRaisesRegex(ValueError,'selected-case-byte-hash'):module.freeze(str(p),'0'*64)
    def test_bool_ordinal_is_not_integer(self):
        case=copy.deepcopy(self.case);case['frames'][0]['ordinal']=False
        with self.assertRaises(ValueError):self.run_freeze(case)
    def test_missing_frame_not_silently_selected(self):
        case=copy.deepcopy(self.case);case['frames'][0]['ordinal']=1
        with self.assertRaises(ValueError):self.run_freeze(case)
    def test_body_drift_refused(self):
        Path(self.gray['path']).write_bytes(b'x'*4096)
        with self.assertRaisesRegex(ValueError,'byte-digest-match'):self.run_freeze()
    def test_gray_capacity_refused(self):
        case=copy.deepcopy(self.case);case['frames'][0]['row_stride']=128
        with self.assertRaisesRegex(ValueError,'gray-capacity'):self.run_freeze(case)
    def test_paired_vector_bool_refused(self):
        case=copy.deepcopy(self.case);case['frames'][0]['paired_grid']=[['100',False,0,0,0,0,0]]
        with self.assertRaisesRegex(ValueError,'paired-grid-row'):self.run_freeze(case)
    def test_source_target_replay_refused(self):
        case=copy.deepcopy(self.case);frame=copy.deepcopy(case['frames'][0]);frame['ordinal']=1;case['frames'].append(frame)
        with self.assertRaisesRegex(ValueError,'chronological'):self.run_freeze(case)
    def test_duplicate_json_key_refused(self):
        with self.assertRaisesRegex(ValueError,'duplicate-json-key'):module.strict_json(b'{"x":1,"x":2}')
    def test_model_hash_cannot_be_invented_from_row(self):
        case=copy.deepcopy(self.case);case['model']['config']['sha256']='a'*64
        with self.assertRaisesRegex(ValueError,'byte-digest-match'):self.run_freeze(case)

if __name__=='__main__':unittest.main()
