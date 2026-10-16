"""Authored aggregate-analysis checks; no public data/reference reads."""
import json, tempfile, unittest
from pathlib import Path
from analyze_support import describe


def row(t, eligible=False, lost=False, shared=31):
    return {'target_ns':t,'synthetic_support_eligible':eligible,'support_lost':lost,
            'finite':True,'source_valid':True,'current_unique_landmark_ids':40,
            'shared_unique_landmark_ids':shared,'bbox_area_ratio':.5}


class DescriptionTests(unittest.TestCase):
    def inspect(self, rows):
        with tempfile.TemporaryDirectory() as root:
            path=Path(root)/'authored.jsonl'
            path.write_text('\n'.join(json.dumps(r)for r in rows))
            return describe(path)

    def test_relative_spans_do_not_bridge_unknown(self):
        result=self.inspect([row(10_000_000_000),row(11_000_000_000,True),row(12_000_000_000,True),row(13_000_000_000),row(14_000_000_000,True)])
        self.assertEqual(result['source_span_seconds'],4)
        self.assertEqual([r['span_seconds']for r in result['support_runs']],[1,0])
        self.assertEqual([r['queries']for r in result['support_runs']],[2,1])
        self.assertNotIn('target_ns',json.dumps(result))

    def test_latched_recovery_described_without_authorizing_pose(self):
        result=self.inspect([row(0),row(1_000_000_000,True),row(2_000_000_000,False,True,29),row(3_000_000_000,False,True,31)])
        self.assertEqual(result['diagnostic_supported'],1)
        self.assertEqual(result['source_valid_and_feature_gates_after_loss'],1)
        self.assertEqual(result['first_loss']['elapsed_source_seconds'],2)
        self.assertIn('shared_ids_at_least30',result['first_loss']['failed_mechanical_conditions'])

if __name__=='__main__':unittest.main()
