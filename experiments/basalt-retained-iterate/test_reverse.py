"""Original MIT. Prove actual derived bytes reverse exactly; never generates or edits source."""
import hashlib,unittest
from pathlib import Path
from generate import BASE,EXPECTED,replacements
class SourceDerivation(unittest.TestCase):
 def test_exact_reverse_bytes_and_baseline_identity(self):
  here=Path(__file__).resolve().parent
  current=(here/'provider.ts').read_text();baseline=BASE.read_text()
  for before,after,count in reversed(replacements()):
   self.assertEqual(current.count(after),count);current=current.replace(after,before)
  self.assertEqual(current,baseline)
  self.assertEqual(hashlib.sha256(baseline.encode()).hexdigest(),EXPECTED)
if __name__=='__main__':unittest.main()
