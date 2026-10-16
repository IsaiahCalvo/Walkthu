"""Original MIT cheap budget/failed-preflight tests; no compiler or data access."""
import json,tempfile,unittest
from pathlib import Path
from build import anchor
class BudgetTests(unittest.TestCase):
 def test_original_budget_persisted_and_never_reset(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);first=anchor(root,None,1000);self.assertEqual(anchor(root,{},1100),first)
   with self.assertRaises(ValueError):anchor(root,{},1900)
 def test_missing_retry_anchor_rejected(self):
  with tempfile.TemporaryDirectory() as folder:
   with self.assertRaises(ValueError):anchor(Path(folder),{},1000)
 def test_nonfinite_nonnumeric_or_extended_anchor_rejected(self):
  for first,end in [(float('nan'),1900),(1000,float('inf')),('1000',1900),(1000,2000),(1200,2100)]:
   with self.subTest(first=first,end=end),tempfile.TemporaryDirectory() as folder:
    root=Path(folder);(root/'budget-origin.json').write_text(json.dumps({'budget_s':900,'first_start_epoch_s':first,'deadline_epoch_s':end}))
    with self.assertRaises(ValueError):anchor(root,{},1100)
if __name__=='__main__':unittest.main()
