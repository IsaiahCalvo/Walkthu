import unittest
import numpy as np
from prepare import select,transform
class Staging(unittest.TestCase):
 def test_causal_selection_retains_exact_large_decimal_ns(self):
  base=1_500_000_000_000_000_001
  rows=[(str(base+d),str(i)+'.png')for i,d in enumerate([0,50_000_000,124_999_999,125_000_000,200_000_000,250_000_000])]
  chosen=select(rows);self.assertEqual([r['source_camera_index']for r in chosen],[0,3,5]);self.assertEqual(chosen[0]['source_ns'],str(base))
 def test_bad_clock_and_path_fail(self):
  for rows in [[('1','../a.png')],[('2','a.png'),('2','b.png')],[('1.0','a.png')]]:
   with self.assertRaises(ValueError):select(rows)
 def test_bit_conversion_exact_constants(self):
  for v,w in [(0,0),(255,0),(256,1),(32767,127),(65535,255)]:self.assertTrue(np.all(transform(np.full((512,512),v,dtype=np.uint16))==w))
 def test_pixel_center_transform_is_area_resize_for_linear_ramp(self):
  x=np.tile(np.arange(512,dtype=np.float64),(512,1))*100
  result=transform(x.astype(np.uint16));self.assertEqual(result.shape,(120,160));self.assertEqual(result.dtype,np.uint8)
  # Fractional edge weights, with exact area integration of discrete pixel cells.
  self.assertEqual(int(result[0,0]),0);self.assertEqual(int(result[0,-1]),199)
if __name__=='__main__':unittest.main()
