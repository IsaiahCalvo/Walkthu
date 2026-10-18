"""Authored arithmetic checks only; no real source reads or admission."""
import ast
from pathlib import Path
import unittest

SOURCE = Path(__file__).with_name('forecast-final-inputs.py')
M = 1024 ** 2
G = 1024 ** 3


class Models(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        parsed = ast.parse(SOURCE.read_text())
        selected = ast.Module(body=[node for node in parsed.body if isinstance(node, ast.FunctionDef)
                                   and node.name == 'allocation_models'], type_ignores=[])
        ns = {'M': M, 'G': G}
        exec(compile(selected, str(SOURCE), 'exec'), ns)
        cls.calculate = staticmethod(ns['allocation_models'])

    def models(self, free_tmp=760 * M, workspace=256 * M, conservative=9 * G,
               directory_blocks=0, directories=10000):
        return self.calculate(40 * M, directories, directory_blocks, 4096,
                              {'/tmp': free_tmp, '/workspace': workspace, '/dev/shm': 2 * G}, conservative)

    def test_original_refusal_is_retained_alongside_split_fit(self):
        models = self.models()
        self.assertFalse(models['legacy64']['tmpForecastFits'])
        self.assertTrue(models['split-metadata']['tmpForecastFits'])
        self.assertEqual(models['legacy64']['metadataAllowanceBytes'], 64 * M)

    def test_normal_growth_floor_and_margin_are_unchanged(self):
        for model in self.models().values():
            self.assertEqual(model['tmpRequiredBeforeMaterializationBytes'] - model['newTmpAllocationReserveBytes'],
                             (128 + 512 + 32) * M)

    def test_workspace_git_is_not_counted_as_tmp_but_is_global(self):
        split = self.models()['split-metadata']
        self.assertEqual(split['workspaceGitMetadataReserveBytes'], 8 * M)
        self.assertEqual(split['workspaceRequiredBeforeMaterializationBytes'], 136 * M)
        self.assertEqual(split['newGlobalAllocationReserveBytes'] - split['newTmpAllocationReserveBytes'],
                         8 * M + split['globalKernelMetadataReserveBytes'])

    def test_zero_observed_directory_blocks_still_has_fallback(self):
        split = self.models()['split-metadata']
        self.assertEqual(split['metadataAllowanceBytes'], 32 * M + 4096)
        self.assertGreaterEqual(split['globalKernelMetadataReserveBytes'], 32 * M)

    def test_actual_larger_directory_blocks_are_charged(self):
        split = self.models(directory_blocks=48 * M)['split-metadata']
        self.assertEqual(split['metadataAllowanceBytes'], 48 * M + 4096)

    def test_new_directory_kernel_allowance_is_separate(self):
        split = self.models(directories=12000)['split-metadata']
        self.assertEqual(split['globalKernelMetadataReserveBytes'], 12000 * 4096)

    def test_tmp_shortfall_remains_a_refusal(self):
        models = self.models(free_tmp=700 * M)
        self.assertFalse(models['legacy64']['tmpForecastFits'])
        self.assertFalse(models['split-metadata']['tmpForecastFits'])

    def test_workspace_floor_and_git_reserve_must_fit(self):
        models = self.models(workspace=135 * M)
        self.assertTrue(models['legacy64']['workspaceForecastFits'])
        self.assertFalse(models['split-metadata']['workspaceForecastFits'])

    def test_strict_global_equality_is_refused(self):
        first = self.models()['split-metadata']
        final_reserves = first['newGlobalAllocationReserveBytes'] + 3 * G + 128 * M + G + 256 * M + 128 * M + 128 * M
        at_limit = self.models(conservative=15 * G - final_reserves)['split-metadata']
        self.assertFalse(at_limit['finalGlobalForecastFits'])


if __name__ == '__main__':
    unittest.main()
