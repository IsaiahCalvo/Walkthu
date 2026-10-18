# SPDX-License-Identifier: MIT
"""Authored early-refusal controls; no real source bodies or NumPy execution."""
import contextlib
import hashlib
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import run_empirical_feature_inventory as owner


class InventoryOwnerControls(unittest.TestCase):
    def refusal(self, enabled):
        with tempfile.TemporaryDirectory(dir='/dev/shm') as folder:
            root = Path(folder)
            features = root / 'never-opened-feature-bodies'
            output = root / 'output'
            receipt = root / 'never-opened-source-receipt.json'
            required = [str(Path(owner.__file__).resolve()), str(receipt),
                        str(features / 'test2_maggie.csv'), str(features / 'test3_maggie.csv')]
            plan = {'enabled': enabled, 'feature_root': str(features), 'output_path': str(output),
                    'feature_receipt_path': str(receipt), 'forecast_other_growth_bytes': None,
                    'pins': [{'path': path, 'bytes': 123, 'sha256': '0' * 64} for path in required],
                    'numeric_runtime': {'pins': [required[0]], 'version': 'not-imported',
                        'entry_path': required[0], 'core_path': required[0],
                        'core_import': 'numpy._core._multiarray_umath'}}
            path = root / 'plan.json'
            path.write_text(json.dumps(plan))
            expected = hashlib.sha256(path.read_bytes()).hexdigest()
            state = {'conservative_bytes': 0, 'raw_memory_current': 0, 'full_memory_stat': {},
                     'strict_ceiling': 15 * 1024**3, 'oom': 0, 'oom_kill': 0, 'oom_group_kill': 0}
            with patch.object(owner.resource, 'setrlimit'), \
                 patch.object(owner.os, 'sched_setaffinity'), \
                 patch.object(owner.signal, 'signal'), patch.object(owner.signal, 'alarm'), \
                 patch.object(owner, 'memory', return_value=state), \
                 patch.object(owner, 'produce') as produce, \
                 patch.object(owner, 'load_frozen_engine') as loader, \
                 patch.object(owner.sys, 'argv', ['owner', str(path), expected]), \
                 contextlib.redirect_stdout(io.StringIO()):
                self.assertEqual(owner.main(), 1)
                produce.assert_not_called()
                loader.assert_not_called()
            result = json.loads((output / 'execution-receipt.json').read_text())
            self.assertEqual(result['status'], 'failed')
            self.assertFalse(result['source_pre_held'])
            self.assertFalse(result['optical_numeric_values_consumed'])
            return result

    def test_disabled_plan_refuses_before_source_or_model_access(self):
        self.assertIn('disabled pending fresh root', self.refusal(False)['error'])

    def test_null_growth_refuses_before_source_or_model_access(self):
        self.assertIn('fresh concurrent-other growth required', self.refusal(True)['error'])


if __name__ == '__main__':
    unittest.main()
