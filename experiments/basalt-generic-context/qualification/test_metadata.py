"""MIT. Pure orchestration metadata controls, no module or public row reads."""
from pathlib import Path
import importlib.util,unittest
spec=importlib.util.spec_from_file_location('qualification_plan',Path(__file__).with_name('plan.py'))
plan=importlib.util.module_from_spec(spec);spec.loader.exec_module(plan)
class Metadata(unittest.TestCase):
 def test_exact_duplicate_pin_is_deduplicated(self):
  p={'path':'/authored/a','bytes':1,'sha256':'a'*64}
  self.assertEqual(plan.manifest_union([p,p]),[p])
 def test_same_path_disagreement_is_not_an_exclusion(self):
  p={'path':'/authored/a','bytes':1,'sha256':'a'*64}
  with self.assertRaisesRegex(ValueError,'conflicting-pinned-alias'):plan.manifest_union([p,{**p,'sha256':'b'*64}])
 def test_order_does_not_change_named_input_set(self):
  a={'path':'/authored/a','bytes':1,'sha256':'a'*64};b={'path':'/authored/b','bytes':1,'sha256':'b'*64}
  self.assertEqual(plan.manifest_union([b,a]),plan.manifest_union([a,b]))
if __name__=='__main__':unittest.main()
