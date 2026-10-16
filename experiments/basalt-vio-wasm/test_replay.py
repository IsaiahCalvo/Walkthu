"""Original MIT evaluation controls. Only tiny authored rows; never estimator results."""
import copy,unittest
from replay import compare,controls,FIELDS

def output():
 value={name:None for name in FIELDS}
 value.update(target_ns=1234567890123456789,consumed_imu_ns=1234567890125956789,finite=True,
  native_qualified_position=False,revision=0,synthetic_support_eligible=True,source_valid=True,
  position=[1.,2.,3.],quaternion_wxyz=[1.,0.,0.,0.],emission_steady_ns=10,receipt_steady_ns=20)
 return value
class EvaluationTests(unittest.TestCase):
 def test_exact_large_integer_clock_and_quaternion_sign(self):
  a=output();b=copy.deepcopy(a);b['quaternion_wxyz']=[-1.,0.,0.,0.]
  self.assertTrue(compare([a],[b])['passed'])
  b['consumed_imu_ns']+=1;self.assertFalse(compare([a],[b])['passed'])
 def test_missing_rows_and_unsafe_float_clock_fail(self):
  a=output();self.assertFalse(compare([a],[])['passed'])
  b=copy.deepcopy(a);b['target_ns']=float(b['target_ns']);self.assertFalse(compare([a],[b])['passed'])
 def test_future_changed_pose_exposes_prefix_failure(self):
  a=output();b=copy.deepcopy(a);b['position'][0]+=.00001
  self.assertTrue(compare([a],[b])['passed']);self.assertFalse(compare([a],[b],True)['passed'])
 def test_malformed_finite_pose_never_passes(self):
  for value in [None,[1.,2.],[float('nan'),0.,0.]]:
   a=output();b=copy.deepcopy(a);b['position']=value;self.assertFalse(compare([a],[b])['passed'])
 def test_authored_prefix_and_future_controls_keep_past_values_and_input_owned(self):
  events=[{'mode':'stereo'}]
  for i in range(122):
   events.append({'type':'imu','t_ns':i*100+1,'accel':[1.,2.,3.]})
   if i<121:events.append({'type':'camera','t_ns':i*100+2,'observations':[[[i,3.,4.]],[[i,5.,6.]]]})
  original=copy.deepcopy(events);prefix,future,definition=controls(events)
  self.assertEqual(events,original);self.assertEqual(definition['prefix_queries'],61)
  self.assertEqual(sum(row.get('type')=='camera' for row in prefix),61)
  self.assertEqual(future[-1]['accel'][0],1.25)
  self.assertEqual(next(row for row in future if row.get('type')=='camera' and row['t_ns']==6102)['observations'],[[],[]])
if __name__=='__main__':unittest.main()
