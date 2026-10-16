"""MIT. Interrupted child bookkeeping keeps unknown and durable lower counts."""
import json
from pathlib import Path
import tempfile
import unittest
from run import reconcile_case

class Progress(unittest.TestCase):
    def test_missing_receipts_do_not_assert_zero_actual_partial(self):
        with tempfile.TemporaryDirectory() as temp:
            entry={'emitted_queries':0};reconcile_case(entry,Path(temp)/'raw')
            self.assertTrue(entry['partial_count_unknown']);self.assertTrue(entry['emitted_queries_is_lower_bound'])
    def test_last_durable_progress_retained_on_killed_child(self):
        with tempfile.TemporaryDirectory() as temp:
            out=Path(temp)/'raw';Path(str(out)+'.progress.json').write_text(json.dumps({'emitted':37}))
            entry={'emitted_queries':0};reconcile_case(entry,out)
            self.assertEqual(entry['emitted_queries'],37);self.assertFalse(entry['partial_count_unknown'])
            self.assertTrue(entry['progress_count_is_last_durable_lower_bound'])
            self.assertEqual(entry['status'],'failed-terminal-receipt-unavailable')
    def test_truncated_progress_remains_unknown(self):
        with tempfile.TemporaryDirectory() as temp:
            out=Path(temp)/'raw';Path(str(out)+'.progress.json').write_text('{')
            entry={'emitted_queries':0};reconcile_case(entry,out);self.assertTrue(entry['partial_count_unknown'])

if __name__=='__main__':unittest.main()
