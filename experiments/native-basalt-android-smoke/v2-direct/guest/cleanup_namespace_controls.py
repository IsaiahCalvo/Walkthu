"""MIT. Authored final-log refusal controls; no disk deletion or Android."""
import ast
import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent))
from cleanup_final_namespace import complete_namespace,derive
from level1_audit import sha


class Controls(unittest.TestCase):
    def setUp(self):
        self.prefix=b'authored-existing-prefix\n'; self.path=Path('/workspace/scratch/authored/receipt.json')
        self.value={'receipt':str(self.path),'status':'failed','post_write_elapsed_lower_bound_seconds':1.25}
        self.suffix=(json.dumps(self.value)+'\n').encode();self.data=self.prefix+self.suffix
    def check(self,data):return complete_namespace(data,sha(self.prefix),self.path,'failed',2.0)
    def test_exact_prefix_plus_one_source_terminal_line(self):
        observed=self.check(self.data);self.assertEqual(observed['postterminal_sha256'],sha(self.data));self.assertFalse(observed['original_receipt_rewritten'])
    def test_foreign_terminal_receipt_rejected(self):
        self.value['receipt']='/foreign/receipt.json'
        with self.assertRaises(ValueError):self.check(self.prefix+(json.dumps(self.value)+'\n').encode())
    def test_truncated_prefix_rejected(self):
        with self.assertRaises(ValueError):self.check(self.data[1:])
    def test_extra_append_rejected(self):
        for extra in (b'garbage\n',self.suffix):
            with self.assertRaises(ValueError):self.check(self.data+extra)
    def test_no_final_newline_rejected(self):
        with self.assertRaises(ValueError):self.check(self.data[:-1])
    def test_foreign_status_or_added_fields_rejected(self):
        for changed in (dict(self.value,status='passed'),dict(self.value,extra=True)):
            with self.assertRaises(ValueError):self.check(self.prefix+(json.dumps(changed)+'\n').encode())
    def test_nonfinite_or_outside_actual_whole_rejected(self):
        for seconds in (float('nan'),2.1):
            changed=dict(self.value,post_write_elapsed_lower_bound_seconds=seconds)
            with self.assertRaises(ValueError):self.check(self.prefix+(json.dumps(changed)+'\n').encode())
    def test_original_cleanup_ast_and_scope_guards_preserved(self):
        source=derive();ast.parse(source)
        self.assertIn("if name != 'namespace.log':",source)
        self.assertIn("if (root / 'outer.json').read_bytes() != outer_bytes",source)
        self.assertIn("if any(not group_absent(p['pid']) for p in leaders):",source)
        self.assertIn("'only_deletion_root': 'avd'",source)
        self.assertIn("raise ValueError('symlink-special-or-hardlink-preserve-new-AVD')",source)


if __name__=='__main__':unittest.main()
