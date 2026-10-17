"""MIT. Two source-only authored checks, no PNG decode or numeric import."""
import hashlib
import json
from pathlib import Path
import unittest

H = Path(__file__).resolve().parent

def sha(body):
    return hashlib.sha256(body).hexdigest()

class Controls(unittest.TestCase):
    def test_three_derivatives_reverse_exactly(self):
        proof = json.loads((H / 'derivation.json').read_text())
        self.assertEqual(len(proof['edits']), 3)
        for item in proof['edits']:
            body = Path(item['path']).read_bytes()
            self.assertEqual(sha(body), item['derived_sha256'])
            text = body.decode()
            for change in reversed(item['edits']):
                self.assertEqual(text.count(change['after']), change['count'])
                text = text.replace(change['after'], change['before'])
            self.assertEqual(sha(text.encode()), item['source_sha256'])
            self.assertEqual(text.encode(), Path(item['source']).read_bytes())
    def test_counted_orchestration_derivation_is_exact(self):
        proof = json.loads((H / 'runtime/commands-derivation.json').read_text())
        text = Path(proof['source']).read_text()
        self.assertEqual(sha(text.encode()), proof['source_sha256'])
        for edit in proof['edits']:
            self.assertEqual(text.count(edit['before']), edit['count'])
            text = text.replace(edit['before'], edit['after'])
        self.assertEqual(text.encode(), (H / 'runtime/commands.py').read_bytes())
        self.assertEqual(sha(text.encode()), proof['derived_sha256'])
    def test_exact_cached_extent_and_old_prefixes(self):
        j = json.loads((H / 'source-coverage.json').read_text())
        self.assertEqual([x['sourceIndex'] for x in j['frames']], list(range(601)))
        self.assertEqual(len(j['frames']), 601)
        self.assertTrue(all(int(a['sourceNs']) < int(b['sourceNs']) for a,b in zip(j['frames'],j['frames'][1:])))
        previous = json.loads((H.parent / 'plan.json').read_text())['frames']
        for a,b in zip(j['frames'][:121],previous):
            self.assertEqual({k:a[k] for k in ['path','bytes','sha256','sourceIndex','sourceNs']}, {k:b[k] for k in ['path','bytes','sha256','sourceIndex','sourceNs']})
        self.assertEqual(sum(x['count'] for x in j['cases']), 905)
        self.assertEqual(j['cases'], [{'name':'empty','count':1},{'name':'frozen','count':2},{'name':'prefix','count':301},{'name':'nominal','count':601}])
        self.assertFalse(j['provided_image_bodies_hashed_or_decoded_during_preparation'])
        self.assertEqual(j['missing_or_changed_metadata'], [])

if __name__ == '__main__':
    unittest.main(verbosity=2)
