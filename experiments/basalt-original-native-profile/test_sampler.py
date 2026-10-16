"""MIT authored array/geometry controls; no public pixels or source rows."""
import unittest,importlib.util
from pathlib import Path
import numpy as np
import producer
class SamplerControls(unittest.TestCase):
 def test_exact_native_square_bounds_and_edge_locations(self):
  for limits,expected,edges in [((320,240),240,(1,510)),((160,120),120,(2,509))]:
   w,h,x,y=producer.native_grid(512,512,[0,0,512,512],*limits);self.assertEqual((w,h),(expected,expected));self.assertEqual((x[0],x[-1]),edges);self.assertEqual(x,y);self.assertEqual(len(set(x)),expected)
 def test_selected_y_samples_are_actual_floor_pixels_without_area_blend(self):
  yy,xx=np.indices((512,512));image=(((xx*11+yy*37)%256)*256+123).astype(np.uint16)
  for name,first,last in [('tracking240',1,510),('diagnostic120',2,509)]:
   result=producer.transform(image,name);self.assertEqual(int(result[0,0]),int(image[first,first])//256);self.assertEqual(int(result[-1,-1]),int(image[last,last])//256);self.assertEqual(result.dtype,np.uint8)
 def test_nonaffine_grid_quantization_is_bounded_not_silently_exact_K(self):
  for limits in [(320,240),(160,120)]:
   w,h,x,y=producer.native_grid(512,512,[0,0,512,512],*limits);res=[source-((i+.5)*512/w-.5)for i,source in enumerate(x)];self.assertLessEqual(max(abs(v)for v in res),.5+1e-12);self.assertGreater(len(set(x[i+1]-x[i]for i in range(len(x)-1))),1)
 def test_reference_is_byte_identical_to_existing_area_transform(self):
  path=Path(__file__).resolve().parent.parent/'jsfeat-device-profiles/producer.py';spec=importlib.util.spec_from_file_location('profile_reference',path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
  y,x=np.indices((512,512));image=((x*131+y*773)%65536).astype(np.uint16);self.assertTrue(np.array_equal(producer.transform(image,'reference320'),m.transform(image,320,240)))
 def test_invalid_geometry_dtype_and_profile_do_not_guess(self):
  for crop in [[-1,0,512,512],[0,0,513,512],[0,1,0,5]]:
   with self.assertRaises(ValueError):producer.native_grid(512,512,crop,320,240)
  for image,name in [(np.zeros((512,512),np.uint8),'tracking240'),(np.zeros((512,512),np.uint16),'unknown')]:
   with self.assertRaises(ValueError):producer.transform(image,name)
if __name__=='__main__':unittest.main()
