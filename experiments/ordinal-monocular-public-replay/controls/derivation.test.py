"""One actual static inverse-byte control; no numerical/module execution."""
import hashlib,json,pathlib,unittest
H=pathlib.Path(__file__).resolve().parents[1]
class Derivation(unittest.TestCase):
 def test_all_twelve_original_numerical_bodies_reverse_exactly(self):
  proof=json.loads((H/'derivation.json').read_text());self.assertEqual(len(proof['files']),12);changes=0
  for entry in proof['files']:
   b=(H/entry['path']).read_bytes();self.assertEqual(hashlib.sha256(b).hexdigest(),entry['derived_sha256']);text=b.decode()
   self.assertFalse(entry['numerical_body_changed']);self.assertTrue(entry['reverse_exact']);self.assertEqual(entry['original_commit'],proof['files'][0]['original_commit'])
   self.assertTrue(entry['original_commit'].startswith('ea12c68c'))
   for edit in reversed(entry['edits']):
    self.assertEqual(text.count(edit['after']),1);text=text.replace(edit['after'],edit['before']);changes+=1
   self.assertEqual(hashlib.sha256(text.encode()).hexdigest(),entry['original_sha256'])
   if entry['edits']:self.assertEqual(entry['path'],'backend/ordinal-monocular-vo/contract.mjs')
  self.assertEqual(changes,4)
if __name__=='__main__':unittest.main()
