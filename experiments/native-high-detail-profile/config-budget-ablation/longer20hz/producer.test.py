"""MIT. Six authored non-numerical producer adaptation tests. No cv2/NumPy/pixels/real vectors."""
import importlib.util,sys,unittest
from pathlib import Path
H=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('longer_producer',H/'producer.py');adapter=importlib.util.module_from_spec(spec);spec.loader.exec_module(adapter)
class Adaptation(unittest.TestCase):
 def test_exact_counts(self):self.assertEqual(adapter.COUNTS,{'nominal':601,'prefix101':101,'prefix201':201,'empty':1,'frozen':2});self.assertEqual(sum(adapter.COUNTS.values()),906)
 def test_global_reverse(self):
  m,b=adapter.adapted();self.assertEqual(set(vars(m)),set(b));self.assertTrue(all(vars(m)[k]is v for k,v in b.items()if k!='COUNTS'));m.COUNTS=b['COUNTS'];self.assertTrue(all(vars(m)[k]is v for k,v in b.items()))
 def test_same_transform_and_produce_objects(self):
  m,b=adapter.adapted();self.assertIs(m.transform,b['transform']);self.assertIs(m.produce,b['produce']);self.assertEqual(m.STEPS,{'source20Hz':1,'authored10Hz':2});self.assertIs(m.STEPS,b['STEPS'])
 def test_private_instance_original_unchanged(self):
  a,b=adapter.adapted();c,d=adapter.adapted();a.COUNTS['nominal']=2;self.assertEqual(c.COUNTS['nominal'],601);self.assertEqual(b['COUNTS']['nominal'],201);self.assertEqual(d['COUNTS']['prefix'],101)
 def test_reject_wrong_rate_kind_before_produce(self):
  for rate,kind in [('authored10Hz','nominal'),('source20Hz','prefix'),('source20Hz','chosen-tail')]:
   with self.assertRaises(ValueError):adapter.main(rate,kind,'never-opened-no-data')
 def test_no_scientific_import(self):self.assertNotIn('cv2',sys.modules);self.assertNotIn('numpy',sys.modules)
if __name__=='__main__':unittest.main(verbosity=2)
