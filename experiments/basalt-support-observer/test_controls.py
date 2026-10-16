"""Authored controls preserve independent source clocks, IMU and pixel values."""
import copy,importlib.util,unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('walkthu_support_controls',HERE/'controls.py')
c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)

class ControlsTests(unittest.TestCase):
    def setUp(self):
        self.header={'mode':'mono','source_clock':'authored-shared-nanoseconds'}
        self.events=[]
        for index in range(61):
            self.events += [{'type':'imu','t_ns':index*10,'accel':[0,0,9.81],'gyro':[0,0,0]},
                {'type':'camera','t_ns':index*10+1,'capture_id':str(index),'observations':[[[0,20.0,30.0],[188,40.0,50.0]]]}]

    def test_drop_only_declared_observations_and_source_never_mutated(self):
        before=copy.deepcopy(self.events)
        header,rows=c.transform(self.header,self.events,'mono-drop','one-session')
        self.assertEqual(self.events,before)
        self.assertEqual([r['t_ns']for r in rows],[r['t_ns']for r in before])
        self.assertEqual([r for r in rows if r['type']=='imu'],[r for r in before if r['type']=='imu'])
        cameras=[r for r in rows if r['type']=='camera']
        self.assertEqual([i for i,r in enumerate(cameras)if r['observations']==[[]]],list(range(40,50)))
        self.assertEqual(cameras[50],before[101])
        self.assertEqual(header['observer_session_id'],'one-session')

    def test_falsebridge_changes_only_declared_ids_after_drop(self):
        for case,expected in [('mono-disjoint',[1_000_000,1_000_188]),('mono-recycled',[97,96])]:
            _,rows=c.transform(self.header,self.events,case,'one-session')
            self.assertEqual([r for r in rows if r['type']=='imu'],[r for r in self.events if r['type']=='imu'])
            camera=rows[101]
            self.assertEqual([p[0]for p in camera['observations'][0]],expected)
            self.assertEqual([p[1:]for p in camera['observations'][0]],[p[1:]for p in self.events[101]['observations'][0]])
            self.assertEqual(rows[79],self.events[79])

    def test_source_range_unknown_control_and_wrong_mode_rejected(self):
        with self.assertRaises(ValueError):c.transform(self.header,self.events,'nominal-stereo','session')
        with self.assertRaises(ValueError):c.transform(self.header,self.events,'unknown','session')
        altered=copy.deepcopy(self.events);altered[101]['observations'][0][0][0]=189
        with self.assertRaises(ValueError):c.transform(self.header,altered,'mono-recycled','session')

if __name__=='__main__':unittest.main()
