"""MIT. Source composition and fixed policy/context boundaries, no sensor rows."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import prepare

class Composition(unittest.TestCase):
    def test_independent_changes_commute_and_restore(self):
        text,receipt=prepare.compose()
        self.assertTrue(receipt['patches_commute_exactly'])
        self.assertTrue(receipt['lifecycle_source_reconstructs_exactly'])
        self.assertEqual(text.count('value["current_observation_reprojection"]'),1)
        self.assertEqual(text.count('"strict-leaf-eligible-sticky-v1"'),1)
        self.assertNotIn('current->everSupported && !enough',text)
        self.assertIn('support.lost || current->diagnosticLost',text)
        self.assertFalse(receipt['estimator_numerical_bodies_changed'])
    def test_changed_actual_transform_rejected_before_execution(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/'transform.py';path.write_text('raise AssertionError("must not execute")')
            with self.assertRaisesRegex(ValueError,'source-transform-pin'):
                with patch.dict(prepare.PINS,{str(path):'0'*64}):prepare.verified_import(path,'unexpected')
    def test_fresh_external_only(self):
        with tempfile.TemporaryDirectory() as temp:
            output=Path(temp)/'new';prepare.prepare(output)
            with self.assertRaisesRegex(ValueError,'fresh external'):prepare.prepare(output)
            self.assertEqual(hashlib.sha256((output/'reactor.cpp').read_bytes()).hexdigest(),
                json.loads((output/'preparation.json').read_bytes())['derived_reactor_sha256'])
    def test_mono_plan_preserves_all_queries_and_both_policies(self):
        plan=json.loads((Path(__file__).parent/'plan.json').read_bytes())
        self.assertEqual([(v['name'],v['queries']) for v in plan['cases']], [('basalt-nominal',601),('jsfeat-nominal',601)])
        self.assertEqual(plan['runtime_queries'],2404)
        self.assertEqual(plan['reference_or_image_rows_read'],False)
        self.assertEqual(len(plan['policies']),2)
        self.assertEqual(plan['image_processing_identity'],'tumvi-u16-f64-area320x240-floor256-gray8-reexpand256-v1')

if __name__=='__main__':unittest.main()
