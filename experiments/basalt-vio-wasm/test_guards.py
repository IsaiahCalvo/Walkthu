"""Original MIT post-attempt tooling regression controls; no compilation/data access."""
import copy,json,tempfile,unittest
from pathlib import Path
from build import budget_anchor
from replay import compare,coverage
from test_replay import output

class GuardTests(unittest.TestCase):
 def test_first_budget_anchor_is_persisted_and_retries_cannot_reset_it(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);first=budget_anchor(root,None,1000)
   self.assertEqual(first['deadline_epoch_s'],1900)
   self.assertEqual(budget_anchor(root,{'attempt':1},1200),first)
   with self.assertRaises(ValueError):budget_anchor(root,{'attempt':2},1900)
 def test_missing_retry_anchor_fails_closed(self):
  with tempfile.TemporaryDirectory() as folder:
   with self.assertRaises(ValueError):budget_anchor(Path(folder),{'attempt':1},1000)
 def test_invalid_extended_budget_is_rejected(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);(root/'budget-origin.json').write_text(json.dumps({'first_start_epoch_s':1000,'deadline_epoch_s':2000}))
   with self.assertRaises(ValueError):budget_anchor(root,{'attempt':1},1100)
 def test_negative_host_emission_and_receipt_cannot_pass(self):
  original=output()
  for emission,receipt in [(-2,-1),(-2,1),(1,0)]:
   changed=copy.deepcopy(original);changed.update(emission_steady_ns=emission,receipt_steady_ns=receipt)
   self.assertFalse(compare([original],[changed])['passed'])
 def test_prefix_extra_and_future_tail_missing_counts_fail(self):
  prefix=list(range(61));future=list(range(121));row=lambda target:{'target_ns':target}
  self.assertTrue(coverage(prefix,list(map(row,prefix)))['passed'])
  self.assertEqual(coverage(prefix,list(map(row,range(62))))['extra_output_queries'],1)
  self.assertEqual(coverage(future,list(map(row,range(61))))['missing_output_queries'],60)
  self.assertFalse(coverage(future,list(map(row,range(61))))['passed'])
 def test_duplicates_and_reordered_source_targets_fail(self):
  self.assertFalse(coverage([1,2],[{'target_ns':1},{'target_ns':1}])['passed'])
  self.assertFalse(coverage([1,2],[{'target_ns':2},{'target_ns':1}])['passed'])
if __name__=='__main__':unittest.main()
