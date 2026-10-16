"""MIT authored exact comparison/denominator controls, no public rows."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec=importlib.util.spec_from_file_location('envelope_runner',Path(__file__).with_name('run.py'))
runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)


def write(path,count,edit=None):
    with path.open('w')as target:
        for i in range(count):
            row={'input':{'source_camera_index':i,'source_ns':str(1500000000000000000+i*100000000),
                          'imu':[{'source_csv_ordinal':i,'gyro':[.1,.2,.3],'accel':[.4,.5,9.81]}]},
                 'output':{'position':[i,0,0],'consumed_imu_ns':str(1500000000005000000+i*100000000),'emission_steady_ns':'1','receipt_steady_ns':'2'}}
            if edit:edit(i,row)
            target.write(json.dumps(row)+'\n')


class ComparisonControls(unittest.TestCase):
    def test_exact101prefix_and_future_tail_cannot_change_past(self):
        with tempfile.TemporaryDirectory()as folder:
            a,b=Path(folder)/'a',Path(folder)/'b'
            write(a,201,lambda i,r:r['output']['position'].__setitem__(0,-1000)if i>=101 else None);write(b,101)
            self.assertTrue(runner.compare(a,b)['passed'])

    def test_missing_extra_and_wrong_source_ordinal_fail_closed(self):
        with tempfile.TemporaryDirectory()as folder:
            a,b=Path(folder)/'a',Path(folder)/'b'
            for left,right in [(200,101),(202,101),(201,100),(201,102)]:
                write(a,left);write(b,right)
                with self.assertRaises((ValueError,StopIteration)):runner.compare(a,b)
            write(a,201);write(b,101,lambda i,r:r['input'].__setitem__('source_camera_index',float(i)))
            with self.assertRaises(ValueError):runner.compare(a,b)

    def test_same_count_changed_IMU_vector_is_actual_prefix_difference(self):
        with tempfile.TemporaryDirectory()as folder:
            a,b=Path(folder)/'a',Path(folder)/'b';write(a,201)
            write(b,101,lambda i,r:r['input']['imu'][0]['gyro'].__setitem__(0,99)if i==100 else None)
            result=runner.compare(a,b)
            self.assertFalse(result['passed']);self.assertEqual(result['matched'],100);self.assertEqual(result['first_difference_index'],100)



if __name__=='__main__':unittest.main()
