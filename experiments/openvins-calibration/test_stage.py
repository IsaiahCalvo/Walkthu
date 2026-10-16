"""Authored camera/IMU staging only; no benchmark or estimator."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from stage import camera_prefix, exact_clock, inertial_prefix, stage


class NarrowStaging(unittest.TestCase):
    def test_exact_19_digit_clock_never_passes_through_float(self):
        value = '1000000000000000001'
        self.assertEqual(exact_clock(value), 1_000_000_000_000_000_001)
        for bad in ('1.0', '+1', '-1', '١', '9223372036854775808', ''):
            with self.assertRaises(ValueError):
                exact_clock(bad)

    def test_small_authored_stage_has_no_reference_or_camera_intrinsics(self):
        with tempfile.TemporaryDirectory() as t, patch('stage.QUERY_COUNT', 3), patch('stage.MAX_DERIVATIVE_BYTES', 1024):
            root = Path(t)
            dataset = root / 'source'
            camera = dataset / 'mav0/cam0'
            (camera / 'data').mkdir(parents=True)
            (dataset / 'mav0/imu0').mkdir()
            (dataset / 'mav0/gt').mkdir()
            (dataset / 'mav0/gt/data.csv').write_text('MUST NOT READ malformed reference')
            camera.joinpath('data.csv').write_text('#timestamp,filename\n1000000000,a.png\n1050000000,b.png\n1100000000,c.png\n1150000000,d.png\n')
            for name in ('a.png', 'b.png', 'c.png', 'd.png'):
                camera.joinpath('data', name).write_bytes(b'authored non-native image placeholder')
            inertial = dataset / 'mav0/imu0/data.csv'
            inertial.write_text('#timestamp,wx,wy,wz,ax,ay,az\n900000000,0,0,0,0,0,9.81\n1000000000,0,0,0,0,0,9.81\n1105000000,0,0,0,0,0,9.81\n1200000000,0,0,0,0,0,9.81\n')
            destination = root / 'stage'
            result = stage(dataset, destination)
            self.assertEqual(result['queries'], 3)
            self.assertTrue(result['no_reference_or_calibration_opened'])
            self.assertEqual(result['inertial']['samples'], 3)
            self.assertFalse(destination.joinpath('gt').exists())
            self.assertFalse(destination.joinpath('images/d.png').exists())
            self.assertTrue(destination.joinpath('images/a.png').is_symlink())
            self.assertEqual(destination.joinpath('imu.tsv').read_text().splitlines()[0], '900000000\t0\t0\t0\t0\t0\t9.81')
            with self.assertRaises(ValueError):
                stage(dataset, destination)

    def test_inertial_ordinal_and_verbatim_scalar_text_retain_future_bracket(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            source = root / 'source.csv'
            source.write_bytes(b'#header\n1000000000000000001,1e-3,2.00000,3,4,5,6\n1000000000005000001,0,0,0,0,0,9.8100\n1000000000010000001,0,0,0,0,0,9.81\n')
            result = inertial_prefix(source, 1_000_000_000_000_000_002, root / 'out.tsv', root / 'identity.jsonl')
            self.assertEqual(result['samples'], 2)
            text = root.joinpath('out.tsv').read_text()
            self.assertIn('1e-3\t2.00000', text)
            self.assertIn('9.8100', text)
            identity = [json.loads(line) for line in root.joinpath('identity.jsonl').read_text().splitlines()]
            self.assertEqual([x['source_line_index'] for x in identity], [1, 2])
            self.assertEqual([x['ordinal'] for x in identity], [0, 1])
            self.assertEqual(identity[0]['source_ns'], '1000000000000000001')

    def test_unsafe_camera_path_missing_prefix_and_reversed_clocks_reject(self):
        with tempfile.TemporaryDirectory() as t, patch('stage.QUERY_COUNT', 2):
            p = Path(t) / 'camera.csv'
            for body in ('1,../escape.png\n2,b.png\n', '2,a.png\n1,b.png\n', '1,a.png\n'):
                p.write_text(body)
                with self.assertRaises(ValueError):
                    camera_prefix(p)

    def test_nonfinite_or_nonincreasing_imu_and_missing_final_bracket_reject(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            for i, body in enumerate(('1,nan,0,0,0,0,9.81\n2,0,0,0,0,0,9.81\n',
                                       '2,0,0,0,0,0,9.81\n1,0,0,0,0,0,9.81\n',
                                       '1,0,0,0,0,0,9.81\n2,0,0,0,0,0,9.81\n')):
                source = root / str(i)
                source.write_text(body)
                with self.assertRaises(ValueError):
                    inertial_prefix(source, 3, root / f'{i}.tsv', root / f'{i}.jsonl')

    def test_expired_stage_rejects_before_index_open_or_sidecar_write(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            with self.assertRaisesRegex(ValueError, 'deadline'):
                camera_prefix(root / 'missing', deadline=0)
            with self.assertRaisesRegex(ValueError, 'deadline'):
                inertial_prefix(root / 'missing', 3, root / 'out', root / 'sidecar', deadline=0)
            self.assertFalse((root / 'out').exists())
            self.assertFalse((root / 'sidecar').exists())

    def test_malformed_scalar_error_does_not_echo_input_body(self):
        with tempfile.TemporaryDirectory() as t:
            root = Path(t)
            source = root / 'imu.csv'
            source.write_text('1,do-not-echo-source-body,0,0,0,0,0\n')
            with self.assertRaisesRegex(ValueError, '^Malformed source inertial scalar$'):
                inertial_prefix(source, 3, root / 'out', root / 'sidecar')


if __name__ == '__main__':
    unittest.main()
