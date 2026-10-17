# SPDX-License-Identifier: MIT
import unittest
from run import observed_completion
class Observation(unittest.TestCase):
 def test_late_zero_exit_observation_cannot_pass(self):
  with self.assertRaisesRegex(ValueError,'observed-at-or-after'):observed_completion(10,231,220)
 def test_boundary_and_early_observation(self):
  with self.assertRaises(ValueError):observed_completion(10,230,220)
  self.assertEqual(observed_completion(10,229.999,220),219.999)
if __name__=='__main__':unittest.main()
