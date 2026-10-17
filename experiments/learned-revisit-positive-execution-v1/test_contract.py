# SPDX-License-Identifier: MIT
"""Authored data only. Never imports the immutable qualification worker."""
import ast
import hashlib
import json
from pathlib import Path
import tempfile
import types
from unittest.mock import patch
import unittest
from contract import captured, controls_admitted, inventory, observed_completion, worker_admitted, RESULT_FILES, verify_dependencies, DEPENDENCY_KEYS, DependencyError


class ContractTests(unittest.TestCase):
    def test_custom_publisher_is_explicit_not_captured_old_default(self):
        tree=ast.parse((Path(__file__).parent/'run.py').read_text())
        calls=[n for n in ast.walk(tree) if isinstance(n,ast.Call) and isinstance(n.func,ast.Attribute) and n.func.attr=='supervise']
        self.assertEqual(len(calls),1)
        keyword=next((k for k in calls[0].keywords if k.arg=='publisher'),None)
        self.assertIsNotNone(keyword)
        self.assertEqual(ast.unparse(keyword.value),'owner.PUBLISH')
    def test_all_six_dependencies_before_worker_and_missing_tool_refuses(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);pins={}
            for key in DEPENDENCY_KEYS:
                f=root/key;raw=b'authored dependency, not a cached label';f.write_bytes(raw)
                pins[key]=dict(path=str(f),bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest())
            result=verify_dependencies(pins)
            self.assertEqual(result['verified_count'],6)
            self.assertFalse(result['semantic_label_parse'])
            (root/'new_tool').unlink();touched=[]
            def launch():verify_dependencies(pins);touched.append('worker')
            with self.assertRaises(DependencyError) as caught:launch()
            self.assertEqual(caught.exception.dependency_key,'new_tool')
            self.assertEqual(touched,[])
    def controls(self):
        r = dict(status='passed', plan_sha256='plan', source_held=True, tests_run=22,
            control_count=22, failures=0, errors=0, skipped=0, final_owned_children=[],
            cached_data_or_reference_bodies_read=False)
        t = dict(actual_tool_exit=0, group_absent=True, actual_wall_s=.5,
                 stdout=json.dumps(dict(status='passed', receipt_sha256='receipt')))
        return r, t
    def worker(self, root):
        r = dict(status='passed', plan_sha256='plan', queries=1374, training=171,
            source_and_input_postguards_held=True, new_provided_reference_body_read=True,
            new_sensor_body_read=False, classifier_or_guard_execution=False)
        for key, name in RESULT_FILES.items():
            body = dict(queries=1374, training=171, categories_opened=False,
                        new_classifier_or_guard_execution=False) if name == 'pre-category-seal.json' else {'authored': True}
            raw = json.dumps(body).encode(); (root/name).write_bytes(raw)
            r[key] = hashlib.sha256(raw).hexdigest()
        return r
    def test_controls_actual_receipt_and_terminal_join(self):
        r, t = self.controls(); controls_admitted(r, t, 'receipt', 'plan')
    def test_skipped_or_partial_controls_refuse(self):
        for key, value in [('tests_run',21),('skipped',1),('final_owned_children',[123])]:
            r, t = self.controls(); r[key] = value
            with self.assertRaises(ValueError): controls_admitted(r,t,'receipt','plan')
    def test_tool_receipt_mismatch_refuses_before_worker(self):
        r,t = self.controls(); touched=[]
        def invoke(): controls_admitted(r,t,'foreign','plan'); touched.append('worker')
        with self.assertRaises(ValueError): invoke()
        self.assertEqual(touched,[])
    def test_control_tool_failure_cannot_be_laundered(self):
        r,t = self.controls(); t['actual_tool_exit']=1
        with self.assertRaises(ValueError): controls_admitted(r,t,'receipt','plan')
    def test_late_zero_return_is_failure(self):
        with self.assertRaises(TimeoutError): observed_completion(10,170,160)
    def test_return_observed_after_deadline_is_failure(self):
        with self.assertRaises(TimeoutError): observed_completion(10,171,160)
    def test_clock_rollback_or_nonfinite_refuses(self):
        for now in [9,float('nan'),float('inf')]:
            with self.assertRaises(TimeoutError): observed_completion(10,now,160)
    def test_timely_observation(self): self.assertEqual(observed_completion(10,169,160),159)
    def test_complete_worker_hashes_are_admitted(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); r=self.worker(root)
            self.assertEqual(len(worker_admitted(r,'plan',root,0,1)),5)
    def test_zero_exit_with_partial_denominator_refuses(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); r=self.worker(root); r['queries']=1373
            with self.assertRaises(ValueError): worker_admitted(r,'plan',root,0,1)
    def test_changed_output_hash_refuses(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); r=self.worker(root); (root/'aggregate.json').write_text('{}')
            with self.assertRaises(ValueError): worker_admitted(r,'plan',root,0,1)
    def test_missing_or_invalid_precategory_seal_refuses(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); r=self.worker(root); (root/'pre-category-seal.json').unlink()
            with self.assertRaises(ValueError): worker_admitted(r,'plan',root,0,1)
    def test_symlink_or_oversize_output_refuses(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); (root/'alias').symlink_to('missing')
            with self.assertRaises(ValueError): inventory(root)
            (root/'alias').unlink(); oversized=root/'oversize'; oversized.write_bytes(b'x')
            original=Path.lstat
            def authored_size(path):
                value=original(path)
                return types.SimpleNamespace(st_mode=value.st_mode,st_size=1024**2+1) if path==oversized else value
            # Exercise the inventory metadata boundary without violating the
            # independent OS file cap while constructing this authored fixture.
            with patch.object(Path,'lstat',authored_size):
                with self.assertRaises(ValueError): inventory(root)
            self.assertEqual(oversized.stat().st_size,1)
    def test_captured_source_is_exact_same_bytes(self):
        with tempfile.TemporaryDirectory() as d:
            f=Path(d)/'source.py'; f.write_bytes(b'x=1\n')
            pin=dict(path=str(f),realpath=str(f),bytes=4,sha256=hashlib.sha256(b'x=1\n').hexdigest())
            self.assertEqual(captured(pin),b'x=1\n'); f.write_bytes(b'x=2\n')
            with self.assertRaises(ValueError): captured(pin)


if __name__ == '__main__': unittest.main()
