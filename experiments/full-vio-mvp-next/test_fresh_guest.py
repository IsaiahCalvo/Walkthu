"""MIT. Current actual build evidence + authored refusals + NEW source-only binding."""
import ast,contextlib,copy,hashlib,importlib.util,io,json,os,sys,unittest,uuid
from pathlib import Path
from forensic_destination import FULL_TMP_FORECAST,require_full_forecast
from guest_build_evidence import validate,checked_publication

HERE=Path(__file__).resolve().parent
PUB=HERE/'results/actual-dual-APK-build-v1'

def module():
    spec=importlib.util.spec_from_file_location('new_guest_binder',HERE/'bind-fresh-guest.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

class Controls(unittest.TestCase):
    def setUp(self):
        self.r,self.i,self.t,self.p=[json.loads((PUB/n).read_bytes())for n in('receipt.json','apk-inspection.json','tool-observation.json','final-input-inventory.json')]
    def check(self):return validate(self.r,self.i,self.t,self.p)
    def test_actual_ten_complete_phases(self):
        result=checked_publication(PUB,self.r,self.i,self.t)
        self.assertEqual(result['schema'],'walkthu-current-dual-build-guest-admission-evidence/v2');self.assertNotIn('post_source_guard_returned',self.r)
    def test_historical_eight_is_not_current_proof(self):
        self.r['phases']=self.r['phases'][:8]
        with self.assertRaises(ValueError):self.check()
    def test_missing_independent_source_guard_unknown(self):
        del self.t['independent_final_all_pins_held']
        with self.assertRaises(ValueError):self.check()
    def test_fabricated_old_field_cannot_substitute(self):
        self.r['post_source_guard_returned']=True;del self.t['full_Bash_observed_seconds']
        with self.assertRaises(ValueError):self.check()
    def test_short_receipt_is_not_whole_Bash(self):
        self.t['full_Bash_observed_seconds']=None
        with self.assertRaises(ValueError):self.check()
    def test_phase_over_cap_refuses(self):
        self.r['phases'][1]['wall_s']=90.001
        with self.assertRaises(ValueError):self.check()
    def test_phase_cap_changed_refuses(self):
        self.r['phases'][2]['cap_s']=151
        with self.assertRaises(ValueError):self.check()
    def test_duplicate_phase_refuses(self):
        self.r['phases'][9]=copy.deepcopy(self.r['phases'][8])
        with self.assertRaises(ValueError):self.check()
    def test_unknown_cleanup_refuses(self):
        self.t['phase_and_outer_identities'][0]['exact_epoch_absent']=None
        with self.assertRaises(ValueError):self.check()
    def test_failed_phase_refuses(self):
        self.r['phases'][4]['exit_code']=1
        with self.assertRaises(ValueError):self.check()
    def test_duplicate_inventory_refuses(self):
        self.p['files'][-1]=self.p['files'][0]
        with self.assertRaises(ValueError):self.check()
    def test_changed_builder_refuses(self):
        for row in self.p['files']:
            if row['path'].endswith('/v2-direct/model-directory-rebuild/build.py'):row['sha256']='0'*64
        with self.assertRaises(ValueError):self.check()
    def test_forecast_boundary_and_no_size_downgrade(self):
        require_full_forecast(FULL_TMP_FORECAST,128*1024**2)
        for t,w in[(FULL_TMP_FORECAST-1,128*1024**2),(FULL_TMP_FORECAST,128*1024**2-1),(True,128*1024**2)]:
            with self.assertRaises(ValueError):require_full_forecast(t,w)
        self.assertEqual(FULL_TMP_FORECAST,1532596224)
    def test_binder_derivation_preserves_original_other_code(self):
        m=module();old=m.OLD_BIND.read_text();new=m.derive_binder(old)
        self.assertIn('checked_publication(publication_dir, receipt, inspection, tool)',new)
        self.assertEqual(old[old.index('    historical = '):],new[new.index('    historical = '):])
        self.assertEqual(hashlib.sha256(old.encode()).hexdigest(),m.OLD_BIND_SHA)
    def test_real_NEW_source_binding_without_guest(self):
        m=module();output=Path('/tmp/walkthu-current-guest-source-controls-'+uuid.uuid4().hex)
        values={'historical-draft':'/workspace/scratch/indoor-runtime/docs/research/generic-native-warm-binding/actual-draft.json','apk':'/workspace/scratch/native-basalt-android-smoke-external/model-directory-71b49f88fedf4cba81871179162ef05e/smoke-readonly.apk','build-receipt':str(PUB/'receipt.json'),'inspection':str(PUB/'apk-inspection.json'),'publication-directory':str(PUB),'output':str(output)}
        old=sys.argv;sys.argv=['bind']+sum((["--"+k,v]for k,v in values.items()),[])
        try:
            with contextlib.redirect_stdout(io.StringIO()):m.main()
        finally:sys.argv=old
        binding=json.loads((output/'current-binding.json').read_bytes());plan=json.loads((output/'plan.json').read_bytes());draft=json.loads((output/'draft.json').read_bytes());source=output/'runtime-source'
        self.assertEqual(set(plan['source_files_sha256']),m.RUNTIME_NAMES)
        self.assertFalse(binding['SDK_or_AVD_body_read_or_guest_launched']);self.assertFalse(draft['execution_ready'])
        self.assertEqual(binding['full_TMP_required_bytes'],FULL_TMP_FORECAST)
        self.assertEqual(binding['initial_memory_growth_bytes'],4820930560)
        self.assertEqual(draft['independent_SDK_postguard_cap_s'],60);self.assertEqual(draft['namespace_lease_forensic_phase_s'],30)
        for name,expected in plan['source_files_sha256'].items():self.assertEqual(m.sha(source/name),expected)
        run=(source/'run.py').read_text();self.assertIn("'failure_observation.py', 'forensic_destination.py'",run);self.assertIn("'--forensic-destination'",run);self.assertIn('stages.remaining_copy()',run)
        self.assertEqual((source/'guest_collector.py').read_bytes(),(HERE/'dual_collector.py').read_bytes()+b'\nfrom dual_retention import retain\n')
        self.assertEqual((source/'quarantine_avd.py').read_bytes(),(HERE/'quarantine_avd_tmp.py').read_bytes())
        for path in source.glob('*.py'):ast.parse(path.read_bytes())
        print(json.dumps({'new_source_only_output':str(output),'plan_sha256':binding['plan_sha256'],'source_files':sorted(m.RUNTIME_NAMES),'no_guest_launched':True}))

if __name__=='__main__':unittest.main()
