"""MIT. Explicit inside-global floor regressions, actual NEW source only."""
import ast,contextlib,importlib.util,io,json,sys,unittest,uuid
from pathlib import Path
from resource_margin import require_margin,require_plan_policy,STRICT_BYTES,SHARED_FLOOR_BYTES
import test_fresh_guest as preserved
HERE=preserved.HERE;PUB=preserved.PUB

GROWTH=4820930560
POSTCOPY=3758096384+268435456+134217728

def module():
    spec=importlib.util.spec_from_file_location('margin_binder',HERE/'bind-margin-guest.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m

class Controls(preserved.Controls):
    def test_initial_old_formula_fits_but_inside_margin_refuses(self):
        base=STRICT_BYTES-GROWTH-SHARED_FLOOR_BYTES
        self.assertLess(base+GROWTH,STRICT_BYTES)
        with self.assertRaises(RuntimeError):require_margin(base,GROWTH)
        self.assertEqual(require_margin(base-1,GROWTH)['projected_including_floor_bytes'],STRICT_BYTES-1)
    def test_runtime_refuses_before_global_ceiling(self):
        base=STRICT_BYTES-SHARED_FLOOR_BYTES
        self.assertLess(base,STRICT_BYTES)
        with self.assertRaises(RuntimeError):require_margin(base)
        require_margin(base-1)
    def test_postcopy_does_not_charge_copied_bytes_again(self):
        base=STRICT_BYTES-SHARED_FLOOR_BYTES-POSTCOPY-1
        self.assertLess(require_margin(base,POSTCOPY)['projected_including_floor_bytes'],STRICT_BYTES)
        with self.assertRaises(RuntimeError):require_margin(base,POSTCOPY+660180992)
        self.assertEqual(GROWTH-POSTCOPY,660180992)
    def test_policy_missing_or_foreign_root_fields_refuse(self):
        with self.assertRaises(ValueError):require_plan_policy({})
        with self.assertRaises(ValueError):require_plan_policy({'resource_forecast':{'root_unallocated_shared_floor_bytes':SHARED_FLOOR_BYTES,'root_concurrent_growth_bytes':1}})
        require_plan_policy({'resource_forecast':{'root_unallocated_shared_floor_bytes':SHARED_FLOOR_BYTES,'root_concurrent_growth_bytes':0}})
    def test_unknown_or_negative_resource_measurement_refuses(self):
        for base,extra in[(True,0),(None,0),(1,-1),(1,0.1)]:
            with self.assertRaises(ValueError):require_margin(base,extra)
    def test_real_NEW_source_binding_without_guest(self):
        m=module();output=Path('/tmp/walkthu-current-margin-guest-source-'+uuid.uuid4().hex)
        values={'historical-draft':'/workspace/scratch/indoor-runtime/docs/research/generic-native-warm-binding/actual-draft.json','apk':'/workspace/scratch/native-basalt-android-smoke-external/model-directory-71b49f88fedf4cba81871179162ef05e/smoke-readonly.apk','build-receipt':str(PUB/'receipt.json'),'inspection':str(PUB/'apk-inspection.json'),'publication-directory':str(PUB),'output':str(output)}
        old=sys.argv;sys.argv=['bind']+sum((["--"+k,v]for k,v in values.items()),[])
        try:
            with contextlib.redirect_stdout(io.StringIO()):m.main()
        finally:sys.argv=old
        binding=json.loads((output/'current-binding.json').read_bytes());plan=json.loads((output/'plan.json').read_bytes());draft=json.loads((output/'draft.json').read_bytes());source=output/'runtime-source';call=output/'caller-source'
        self.assertFalse(binding['SDK_or_AVD_body_read_or_guest_launched']);self.assertFalse(draft['execution_ready']);self.assertEqual(len(plan['source_files_sha256']),21)
        require_plan_policy(plan);self.assertTrue(draft['root_resource_policy']['postcopy_additional_excludes_already_copied_private_RAM_bytes'])
        for name in ['run.py','verify_plan.py','ram_watch.py','forensic_stages_v2.py','quarantine_avd.py']:
            text=(source/name).read_text();tree=ast.parse(text)
            self.assertTrue(any(isinstance(n,ast.ImportFrom)and n.module=='resource_margin'for n in ast.walk(tree)),name)
            self.assertTrue(any(isinstance(n,ast.Call)and isinstance(n.func,ast.Name)and n.func.id=='require_margin'for n in ast.walk(tree)),name)
        caller=(call/'run_guest.py').read_text();self.assertEqual(caller.count('require_margin('),2);self.assertNotIn('4.25GiB',caller);self.assertIn("'resource_margin.py'",caller)
        run=(source/'run.py').read_text();self.assertIn('require_margin(after_copy_baseline, 3758096384 + 268435456 + 134217728)',run)
        self.assertEqual(run.count('require_margin('),4)
        for name,expected in plan['source_files_sha256'].items():self.assertEqual(m.sha(source/name),expected)
        # Execute the actual generated admission math on authored measured bytes.
        sys.path.insert(0,str(source))
        try:
            spec=importlib.util.spec_from_file_location('generated_admission_controls',source/'verify_plan.py');v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
            with self.assertRaises(RuntimeError):v.projected_reuse_memory(plan,STRICT_BYTES-GROWTH-SHARED_FLOOR_BYTES)
            v.projected_reuse_memory(plan,STRICT_BYTES-GROWTH-SHARED_FLOOR_BYTES-1)
            spec=importlib.util.spec_from_file_location('generated_forensic_controls',source/'forensic_stages_v2.py');f=importlib.util.module_from_spec(spec);spec.loader.exec_module(f)
            stages=f.ForensicStages(0,lambda:{'anon_shmem_kernel_bytes':STRICT_BYTES-SHARED_FLOOR_BYTES},now=lambda:1)
            with self.assertRaises(RuntimeError):stages.guard(10)
        finally:sys.path.remove(str(source))
        print(json.dumps({'new_source_only_output':str(output),'plan_sha256':binding['plan_sha256'],'draft_sha256':binding['draft_sha256'],'closure_files':21,'no_guest_launched':True}))

if __name__=='__main__':unittest.main()
