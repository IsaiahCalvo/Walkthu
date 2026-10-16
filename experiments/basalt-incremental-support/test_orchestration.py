"""Authored mechanical failures only: no compiler, dataset or estimator runs."""
import contextlib,io,json,sys,tempfile,unittest
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import patch
import build,score,supervise


class OrchestrationTests(unittest.TestCase):
    def test_unresolved_cleanup_keeps_fresh_failure_receipt(self):
        for module,argv,name in [(build,['build','--external','unused'],'build.json'),(supervise,['supervise','--runtime','node','--external','unused'],'execution-node.json')]:
            with self.subTest(module=module.__name__),tempfile.TemporaryDirectory()as directory:
                root=Path(directory);(root/'results').mkdir();(root/'method-freeze.json').write_text('{}')
                ledger=root/'results/ledger.json';ledger.write_text('{"status":"pending"}')
                def unresolved(status):raise RuntimeError('authored unresolved child proof')
                budget=SimpleNamespace(id='authored',path=ledger,attempt={'commands':[],'no_child_running':False},close=unresolved)
                with patch.object(module,'HERE',root),patch.object(module,'external',return_value=module.EXTERNAL),patch.object(module,'Budget',return_value=budget),patch.object(module,'verify',side_effect=ValueError('authored source stop')),patch.object(sys,'argv',argv),contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(module.main(),1)
                result=json.loads((root/'results'/name).read_text())
                self.assertEqual(result['status'],'failed');self.assertIs(result['no_child_running'],False);self.assertIsNone(result['within_budget'])
                self.assertIn('unresolved child',result['finalization_failure']);self.assertEqual(result['budget_ledger_sha256'],module.sha(ledger))

    def test_budget_initialization_cannot_leave_old_success(self):
        for module,argv,name in [(build,['build','--external','unused'],'build.json'),(supervise,['supervise','--runtime','node','--external','unused'],'execution-node.json')]:
            with self.subTest(module=module.__name__),tempfile.TemporaryDirectory()as directory:
                root=Path(directory);(root/'results').mkdir();receipt=root/'results'/name
                receipt.write_text('{"status":"complete","completed":true}')
                with patch.object(module,'HERE',root),patch.object(module,'external',return_value=module.EXTERNAL),patch.object(module,'Budget',side_effect=ValueError('authored lock/budget failure')),patch.object(sys,'argv',argv),contextlib.redirect_stdout(io.StringIO()):
                    self.assertEqual(module.main(),1)
                result=json.loads(receipt.read_text());self.assertEqual(result['status'],'failed')
                history=list((root/'results/attempt-history').iterdir());self.assertEqual(len(history),1)
                self.assertEqual(json.loads(history[0].read_text())['status'],'complete')
                if module is supervise:
                    self.assertEqual(sum(value['expected_queries']for value in result['cases'].values()),787)
                    self.assertEqual(set(result['controls']),set(supervise.CONTROLS))
                    self.assertTrue(all(value['status']=='not-executed'for value in result['cases'].values()))

    def test_actual_coverage_rejects_duplicate_wrong_scope_or_missing_query(self):
        source={'metadata':{'source_clock':'authored','clock_epoch':'one','frame_epoch':'world'},'events':[{'type':'camera','t_ns':'9007199254740993'},{'type':'imu','t_ns':'9007199254740994'},{'type':'camera','t_ns':'9007199254740995'}]}
        rows=[dict(source['metadata'],target_ns=int(event['t_ns']))for event in source['events']if event['type']=='camera']
        self.assertEqual(score.source_coverage(rows,source,2)['missing'],0)
        for bad in [rows[:1],[rows[0],rows[0]],[dict(rows[0],clock_epoch='other'),rows[1]],[rows[1],rows[0]]]:
            with self.assertRaises(ValueError):score.source_coverage(bad,source,2)

    def test_comparison_import_restores_current_helpers_without_reading_rows(self):
        # Import is source-only. Its main guard never opens fixtures/outputs.
        before={key:sys.modules.get(key)for key in ['prepare','build']};paths=sys.path[:]
        helper=score.parity_helper()
        self.assertTrue(callable(helper.compare));self.assertTrue(callable(helper.coverage))
        self.assertEqual(paths,sys.path)
        for key,value in before.items():self.assertIs(sys.modules.get(key),value)

    def test_normalized_clock_keeps_large_ns_and_rejects_boolean_revision(self):
        with tempfile.TemporaryDirectory()as directory:
            path=Path(directory)/'authored.jsonl'
            value={key:'9007199254740993'for key in ['target_ns','consumed_imu_ns','emission_steady_ns','receipt_steady_ns','maximum_consumed_imu_gap_ns']}
            value.update(revision=0,finite=True,synthetic_support_eligible=False)
            path.write_text(json.dumps(value)+'\n');self.assertEqual(score.rows(path)[0]['target_ns'],9007199254740993)
            value['revision']=False;path.write_text(json.dumps(value)+'\n')
            with self.assertRaises(ValueError):score.rows(path)


if __name__=='__main__':unittest.main()
