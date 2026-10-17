"""MIT. Pure binding/source mutations, no APK/SDK/image body or runtime."""
import ast
import importlib.util
from pathlib import Path
import sys
import unittest
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE));sys.path.insert(0,str(HERE.parent/'guest'))
import bind_ram
from level1_audit import need


class Controls(unittest.TestCase):
    def test_initial_forecast_charges_copy_and_actual_lower_configured_RAM(self):
        source=Path('/workspace/scratch/indoor-runtime/experiments/android-cloud-runtime/verify_plan.py')
        spec=importlib.util.spec_from_file_location('source_only_admission_functions',source);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
        forecast=bind_ram.initial_forecast();baseline=10*1024**3
        self.assertEqual(m.projected_reuse_memory({'reuse_checkpoint':True,'resource_forecast':forecast},baseline),baseline+660180992+268435456+3758096384+134217728)
        self.assertEqual(forecast['qemu_estimate_bytes'],(1792+1792)*1024**2)
        self.assertEqual(forecast['workspace_full_forensic_copy_logs_floor_bytes'],660180992+(256+64+128)*1024**2)
    def test_exact_caller_derivation_is_fail_closed_and_keeps_terminal_helper(self):
        parent=(HERE.parent/'guest/run_guest.py').read_text();derived=bind_ram.derive_caller(parent,'a'*64,'b'*64);ast.parse(derived)
        self.assertIn("PLAN_SHA='"+'a'*64+"'",derived);self.assertIn("DRAFT_SHA='"+'b'*64+"'",derived)
        self.assertIn('+660180992+3758096384+268435456+134217728<15*1024**3',derived)
        self.assertIn("free('/workspace')>=1129943040",derived)
        old=ast.parse(parent);new=ast.parse(derived)
        before=next(n for n in old.body if isinstance(n,ast.FunctionDef)and n.name=='terminal_pass')
        after=next(n for n in new.body if isinstance(n,ast.FunctionDef)and n.name=='terminal_pass')
        self.assertEqual(ast.dump(before,include_attributes=False),ast.dump(after,include_attributes=False))
        with self.assertRaises(ValueError):bind_ram.derive_caller(parent.replace('4563402752','4563402753'),'a'*64,'b'*64)
    def test_publisher_observer_requires_actual_root_observation_same_new_plan(self):
        source=Path(HERE.parent/'guest/observe_publisher.py').read_bytes();tree=ast.parse(source)
        node=next(n for n in ast.walk(tree)if isinstance(n,ast.Expr)and isinstance(n.value,ast.Call)and any(isinstance(a,ast.Constant)and a.value=='actual-root-observation-reviewed-plan-join'for a in n.value.args))
        code=compile(ast.Module(body=[node],type_ignores=[]),'<same-observer-root-plan-join>','exec')
        namespace={'need':need,'observation':{'plan_sha256':'a'*64},'plan_sha':'a'*64};exec(code,namespace)
        namespace['observation']['plan_sha256']='b'*64
        with self.assertRaises(ValueError):exec(code,namespace)
    def test_observer_actual_caller_argv_must_bind_same_new_plan(self):
        tree=ast.parse(Path(HERE.parent/'guest/observe_publisher.py').read_bytes())
        node=next(n for n in ast.walk(tree)if isinstance(n,ast.Expr)and isinstance(n.value,ast.Call)and any(isinstance(a,ast.Constant)and a.value=='actual-caller-exact-plan-argv'for a in n.value.args))
        code=compile(ast.Module(body=[node],type_ignores=[]),'<same-observer-caller-plan-join>','exec')
        namespace={'need':need,'actual_caller':{'argv':['--plan','/authored/plan.json','--expected-sha256','a'*64]},'plan_sha':'a'*64};exec(code,namespace)
        namespace['actual_caller']['argv'][-1]='b'*64
        with self.assertRaises(ValueError):exec(code,namespace)


if __name__=='__main__':unittest.main()
