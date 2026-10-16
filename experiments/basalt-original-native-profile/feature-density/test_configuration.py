"""MIT exact one-slot prospective factor; no public rows or truth."""
import unittest,json
from pathlib import Path
import configuration as c
class ConfigurationControls(unittest.TestCase):
 def baseline(self):return c.sixteen_attempt_variant(Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json').read_bytes())
 def test_only_detection_grid_changes_and_solver15_preserved(self):
  before=self.baseline();after=c.twenty_grid_variant(before);a=json.loads(before);b=json.loads(after);self.assertEqual(b['value0']['config.optical_flow_detection_grid_size'],20);self.assertEqual(b['value0']['config.vio_max_iterations'],15);a['value0']['config.optical_flow_detection_grid_size']=20;self.assertEqual(a,b);self.assertEqual(after.replace(b'"config.optical_flow_detection_grid_size": 20',b'"config.optical_flow_detection_grid_size": 40'),before)
 def test_changed_unrelated_noise_or_grid_is_not_accepted(self):
  before=self.baseline()
  for bad in [before+b' ',before.replace(b'"config.optical_flow_detection_grid_size": 40',b'"config.optical_flow_detection_grid_size": 30')]:
   with self.assertRaises(ValueError):c.twenty_grid_variant(bad)
 def test_original8attempt_config_cannot_masquerade_as_fixed16baseline(self):
  with self.assertRaises(ValueError):c.twenty_grid_variant(Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json').read_bytes())
 def test_source_frame_pixels_are_factor_independent(self):
  import producer,numpy as np
  y,x=np.indices((512,512));image=((y*31+x*47)%65536).astype(np.uint16);self.assertTrue(np.array_equal(producer.transform(image,'grid40'),producer.transform(image,'grid20')));self.assertEqual(producer.transform(image,'grid20').shape,(240,240))
if __name__=='__main__':unittest.main()
