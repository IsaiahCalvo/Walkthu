"""MIT. Tiny authored fixture controls, never public source rows."""
import copy
import json
import unittest
import tempfile
import sys
import time
from pathlib import Path
from fixtures import bounded_source,intervene,CASES
from owned_runner import Runner


def authored():
    rows=[{'type':'metadata','source_clock':'authored','clock_epoch':'one','frame_epoch':'one','qualification':'authored-simulation-only','mode':'stereo'}]
    for i in range(80):
        rows.extend([{'type':'imu','t_ns':i*10,'accel':[0,0,1],'gyro':[0,0,0]},
            {'type':'camera','t_ns':i*10,'capture_id':i,'observations':[[[0,1,2],[7,3,4]],[[0,5,6],[7,7,8]]]}])
    rows.append({'type':'imu','t_ns':791,'accel':[0,0,1],'gyro':[0,0,0]})
    return rows


def prepare(rows=None):return bounded_source('\n'.join(json.dumps(row) for row in (rows or authored())).encode())


class Fixtures(unittest.TestCase):
    def test_fixed80_and_strictlookahead(self):
        _,events,targets=prepare();self.assertEqual(len(targets),80);self.assertGreater(events[-1]['t_ns'],targets[-1])
    def test_baseline_identical(self):
        m,e,t=prepare();rows,side=intervene(m,e,t,'baseline');self.assertEqual(rows,[m,*e]);self.assertEqual(side['changed_scalar_or_assignment_count'],0)
    def test_id0_and_idset_preserved_but_association_changes(self):
        m,e,t=prepare();rows,_=intervene(m,e,t,CASES[1]);before=[r for r in e if r['type']=='camera'];after=[r for r in rows if r['type']=='camera']
        self.assertEqual(before[:60],after[:60]);self.assertEqual(after[60]['observations'][0],[[0,3,4],[7,1,2]])
    def test_pixelshift_not_clamped(self):
        m,e,t=prepare();rows,_=intervene(m,e,t,'pixel-shift');self.assertEqual([r for r in rows if r['type']=='camera'][60]['observations'][0][0],[0,9,2])
    def test_gyro_exact_fixed_interval(self):
        m,e,t=prepare();rows,_=intervene(m,e,t,'gyro-bias');imu=[r for r in rows if r['type']=='imu'];self.assertEqual(imu[59]['gyro'],[0,0,0]);self.assertEqual(imu[60]['gyro'],[1,0,0]);self.assertEqual(imu[-1]['gyro'],[1,0,0])
    def test_bool_clock_rejected(self):
        rows=authored();rows[1]['t_ns']=False
        with self.assertRaises(ValueError):prepare(rows)
    def test_missing_lookahead_rejected(self):
        with self.assertRaises(ValueError):prepare(authored()[:-1])
    def test_equal_final_imu_is_not_lookahead(self):
        rows=authored();rows[-1]['t_ns']=790
        with self.assertRaises(ValueError):prepare(rows)
    def test_duplicate_internal_id_rejected(self):
        rows=authored();rows[2]['observations'][0][1][0]=0
        with self.assertRaises(ValueError):prepare(rows)
    def test_nonfinite_coordinate_rejected(self):
        rows=authored();rows[2]['observations'][0][1][1]=float('inf')
        with self.assertRaises(ValueError):prepare(rows)
    def test_camera80_cannot_be_future_lookahead(self):
        rows=authored();rows.insert(-1,dict(copy.deepcopy(rows[-2]),t_ns=790))
        with self.assertRaises(ValueError):prepare(rows)
    def test_original_never_mutated(self):
        m,e,t=prepare();old=copy.deepcopy(e)
        for case in CASES:intervene(m,e,t,case)
        self.assertEqual(e,old)
    def test_artifact_failure_keeps_actual_cleanup_and_exit(self):
        with tempfile.TemporaryDirectory() as directory:
            receipt={'commands':[]};runner=Runner(directory,time.monotonic(),90,receipt);capacity=runner.capacity
            def fail_after_actual_cleanup():
                value=capacity()
                if receipt['commands'][-1].get('actual_exit_code') is not None:raise RuntimeError('authored post-cleanup capacity failure')
                return value
            runner.capacity=fail_after_actual_cleanup
            with self.assertRaises(RuntimeError):runner.run([sys.executable,'-c','pass'],'actual-clean-exit',10)
            record=receipt['commands'][-1]
            self.assertEqual(record['status'],'failed');self.assertEqual(record['actual_exit_code'],0)
            self.assertFalse(record['timed_out']);self.assertTrue(record['cleanup_complete']);self.assertEqual(record['remaining_after_cleanup'],[])


if __name__=='__main__':unittest.main()
