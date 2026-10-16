"""MIT. Authored sampler/clock fixtures; no public source rows or GT."""
import unittest
import numpy as np
import producer
class RasterControls(unittest.TestCase):
 def test_exact512floor_indices_and_same240_old_implementation(self):
  from importlib.util import spec_from_file_location,module_from_spec
  spec=spec_from_file_location('old_sampler',producer.HERE.parent/'basalt-original-native-profile/producer.py');old=module_from_spec(spec);spec.loader.exec_module(old)
  y,x=np.indices((512,512));image=((y*47+x*31)%65536).astype(np.uint16)
  self.assertTrue(np.array_equal(producer.transform(image,'tracking240'),old.transform(image,'tracking240')))
  for method,size,cap in [('tracking240',240,(320,240)),('exploratory480',480,(640,480))]:
   ow,oh,xs,ys=producer.native_grid(512,512,[0,0,512,512],*cap);self.assertEqual((ow,oh),(size,size));self.assertEqual(len(set(xs)),size);self.assertEqual(len(set(ys)),size)
   expected=image[np.ix_(ys,xs)]//256;self.assertTrue(np.array_equal(producer.transform(image,method),expected.astype(np.uint8)))
 def test_declared_centers_bound_quantization_not_exact_cameraK(self):
  for size,cap in [(240,(320,240)),(480,(640,480))]:
   _,_,xs,ys=producer.native_grid(512,512,[0,0,512,512],*cap)
   errors=[xs[i]-((i+.5)*512/size-.5)for i in range(size)]
   self.assertLessEqual(max(map(abs,errors)),.5);self.assertGreater(len(set(round(e,10)for e in errors)),1);self.assertEqual(xs,ys)
 def test_crop_no_upsampling_and_bad_geometry_rejected(self):
  self.assertEqual(producer.native_grid(100,100,[10,20,90,80],640,480)[:2],(80,60))
  for args in [(512,512,[0,0,513,512],640,480),(512,512,[0,0,512,512],480,480),(512,512,[0,0,0,512],320,240)]:
   with self.assertRaises(ValueError):producer.native_grid(*args)
 def test_reject_dtype_shape_and_undeclared_factor(self):
  for image,name in [(np.zeros((512,512),dtype=np.uint8),'tracking240'),(np.zeros((240,240),dtype=np.uint16),'tracking240'),(np.zeros((512,512),dtype=np.uint16),'phone480')]:
   with self.assertRaises(ValueError):producer.transform(image,name)
if __name__=='__main__':unittest.main()
