"""Authored projection/profile controls, UNRUN. No images, GT, PnP or dataset rows."""
import importlib.util,pathlib,unittest,math
H=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('public_producer',H/'producer.py');producer=importlib.util.module_from_spec(spec);spec.loader.exec_module(producer)
def fixture():return {'value0':{'resolution':[[512,512]],'intrinsics':[{'camera_type':'ds','intrinsics':{'fx':158.,'fy':158.,'cx':255.5,'cy':255.5,'xi':-.17,'alpha':.59}}]}}
class Projection(unittest.TestCase):
 def test_full_virtual_raster_repeatability_and_half_pixel_K(self):
  import numpy as np
  u,v,K=producer.virtual_map(fixture());u2,v2,K2=producer.virtual_map(fixture());self.assertTrue(np.array_equal(u,u2));self.assertTrue(np.array_equal(v,v2));self.assertEqual(K,K2);self.assertEqual(K[2],159.5);self.assertEqual(K[5],119.5);self.assertEqual(u.shape,(240,320));self.assertTrue((u>=0).all()and(u<511).all()and(v>=0).all()and(v<511).all())
 def test_formula_against_independently_pinned_Basalt_project_helper(self):
  import os,numpy as np
  p=pathlib.Path(os.environ['WALKTHU_DS_GEOMETRY_PATH']);spec=importlib.util.spec_from_file_location('audited_ds_reference',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
  c=fixture();u,v,K=producer.virtual_map(c);y,x=np.indices((240,320),dtype=np.float64);rays=np.column_stack(((x.reshape(-1)-K[2])/K[0],(y.reshape(-1)-K[5])/K[4],np.ones(76800)));pixels,valid=m.project(rays,c['value0']['intrinsics'][0]['intrinsics']);self.assertTrue(valid.all());self.assertTrue(np.max(np.abs(pixels[:,0]-u.reshape(-1)))<2e-5);self.assertTrue(np.max(np.abs(pixels[:,1]-v.reshape(-1)))<2e-5)
 def test_foreign_model_or_resolution_rejected(self):
  for mutate in [lambda c:c['value0']['resolution'].__setitem__(0,[640,480]),lambda c:c['value0']['intrinsics'][0].__setitem__('camera_type','pinhole')]:
   c=fixture();mutate(c)
   with self.assertRaises(ValueError):producer.virtual_map(c)
 def test_nonfinite_K_fails_without_source_pixels(self):
  c=fixture();c['value0']['intrinsics'][0]['intrinsics']['fx']=math.nan
  with self.assertRaises(ValueError):producer.virtual_map(c)
if __name__=='__main__':unittest.main()
