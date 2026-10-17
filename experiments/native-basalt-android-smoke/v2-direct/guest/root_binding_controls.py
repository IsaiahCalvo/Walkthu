"""MIT. Tiny metadata/same-guard mutations; no APK, SDK, raw data or guest."""
import ast
import copy
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent))
import run_guest
from level1_audit import need,parse


class Controls(unittest.TestCase):
    def test_actual_draft_hash_and_plan_semantic_join(self):
        root=Path('/workspace/scratch/native-basalt-android-smoke-external/dual-guest-rebind-56b0138e507d418cb4b1c57f61b6ab04/bound')
        raw=(root/'draft.json').read_bytes(); plan=parse((root/'plan.json').read_bytes())
        self.assertEqual(run_guest.bound_run_root(raw,plan).name,plan['run_id'])
        with self.assertRaises(ValueError): run_guest.bound_run_root(raw+b' ',plan)
        other=copy.deepcopy(plan); other['run_id']='authored-foreign-run'
        with self.assertRaises(ValueError): run_guest.bound_run_root(raw,other)
    def test_same_publisher_run_id_join_refuses_foreign_receipt(self):
        tree=ast.parse(Path(__file__).with_name('publish_level1.py').read_bytes())
        node=next(n for n in ast.walk(tree) if isinstance(n,ast.Expr) and isinstance(n.value,ast.Call)
                  and any(isinstance(a,ast.Constant) and a.value=='exact-new-run-metadata' for a in n.value.args))
        code=compile(ast.Module(body=[node],type_ignores=[]),'<same-publisher-run-binding-guard>','exec')
        root=Path('/workspace/scratch/authored-run')
        class Args:
            outer=str(root/'outer.json'); receipt=str(root/'receipt.json')
        namespace=dict(need=need,root=root,Path=Path,args=Args,plan={'run_id':root.name},receipt={'run_id':root.name},outer={'new_workspace_identity':{'run_id':root.name,'run_root':str(root)}})
        exec(code,namespace)
        namespace['receipt']={'run_id':'authored-foreign-run'}
        with self.assertRaises(ValueError): exec(code,namespace)


if __name__=='__main__': unittest.main()
