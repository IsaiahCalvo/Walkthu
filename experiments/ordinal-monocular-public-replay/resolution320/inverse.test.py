"""MIT. Source-only inverse proof, no projection/image/backend import."""
import hashlib,json,pathlib,unittest
H=pathlib.Path(__file__).resolve().parent
class Inverse(unittest.TestCase):
 def test_all_four_resolution_port_and_test_derivations_reverse_exactly(self):
  proof=json.loads((H/'derivation.json').read_text());self.assertEqual(len(proof['files']),4)
  for item in proof['files']:
   body=(H/item['derived']).read_bytes();self.assertEqual(hashlib.sha256(body).hexdigest(),item['derived_sha256']);text=body.decode()
   for edit in reversed(item['edits']):self.assertEqual(text.count(edit['after']),edit['count']);text=text.replace(edit['after'],edit['before'])
   self.assertEqual(hashlib.sha256(text.encode()).hexdigest(),item['source_sha256']);self.assertEqual(text.encode(),pathlib.Path(item['source']).read_bytes())
if __name__=='__main__':unittest.main()
