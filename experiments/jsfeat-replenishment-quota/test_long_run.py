"""MIT. Authored no-data checks of retained denominators and causal projection."""
import json
import importlib.util
from pathlib import Path
import tempfile
import unittest
spec = importlib.util.spec_from_file_location('quota_long_runner', Path(__file__).with_name('long-run.py'))
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)
compare = runner.compare


def write(path, count, edit=None):
    with path.open('w') as target:
        for i in range(count):
            row = {'input': {'source_camera_index': i, 'source_ns': str(1500000000000000000+i)},
                   'output': {'position': [i, 0, 0], 'consumed_imu_ns': str(1500000000000000001+i), 'emission_steady_ns': '1', 'receipt_steady_ns': '2'}}
            if edit:
                edit(i, row)
            target.write(json.dumps(row)+'\n')


class PrefixControls(unittest.TestCase):
    def test_exact_denominators_and_future_input_tail_cannot_change_prior_rows(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = Path(folder)/'a', Path(folder)/'b'
            write(a, 601, lambda i, r: r['output']['position'].__setitem__(0, -1000) if i >= 301 else None)
            write(b, 301)
            self.assertTrue(compare(a, b)['passed'])

    def test_missing_or_extra_prefix_or_long_rows_do_not_pass(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = Path(folder)/'a', Path(folder)/'b'
            for left, right in [(600, 301), (602, 301), (601, 300), (601, 302)]:
                write(a, left); write(b, right)
                with self.assertRaises((ValueError, StopIteration)):
                    compare(a, b)

    def test_first_difference_retained_without_any_coordinate_dump(self):
        with tempfile.TemporaryDirectory() as folder:
            a, b = Path(folder)/'a', Path(folder)/'b'
            write(a, 601); write(b, 301, lambda i, r: r['output']['position'].__setitem__(0, -1000) if i == 100 else None)
            result = compare(a, b)
            self.assertFalse(result['passed']); self.assertEqual(result['matched'], 300); self.assertEqual(result['first_difference_index'], 100)


if __name__ == '__main__':
    unittest.main()
