"""Authored orchestration controls; no compiler, estimator or sensor execution."""
import importlib.util,json,sys,tempfile,time,unittest
from pathlib import Path
from unittest.mock import patch
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('walkthu_incremental_support_execution',HERE/'execution.py')
e=importlib.util.module_from_spec(spec);spec.loader.exec_module(e)


class ExecutionTests(unittest.TestCase):
    def test_final_active_recheck_is_persisted_as_no_child_false(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);budget=e.Budget(root/'ledger.json',3)
            with patch.object(e.processes,'active',return_value=[(123,456)]):
                with self.assertRaisesRegex(RuntimeError,'remains active'):budget.close('failed')
            self.assertIs(json.loads((root/'ledger.json').read_text())['attempts'][0]['no_child_running'],False)

    def test_pending_attempt_is_durable_and_cannot_reset_budget(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);ledger=root/'ledger.json';budget=e.Budget(ledger,1)
            pending=json.loads(ledger.read_text())['attempts'][0]
            self.assertEqual(pending['status'],'pending');self.assertIn('deadline_monotonic_s',pending)
            with self.assertRaises(FileExistsError):e.Budget(ledger,1)
            budget.close('failed');budget.attempt['wall_s']=1;budget.save()
            with self.assertRaises(ValueError):e.Budget(ledger,1)
            self.assertFalse(budget.lock.exists())

    def test_orphan_descendant_is_killed_even_when_leader_exits_zero(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);budget=e.Budget(root/'ledger.json',3)
            code='import subprocess,sys;subprocess.Popen([sys.executable,"-c","import time;time.sleep(20)"],start_new_session=True)'
            with patch.object(e,'FREE_RESERVE',0):record=budget.run([sys.executable,'-c',code],root/'log',root,'authored-descendant')
            self.assertEqual(record['actual_exit_code'],0)
            self.assertTrue(record['process_group_final_kill_attempted'])
            self.assertEqual(record['active_group_members_after_cleanup'],0)
            self.assertFalse(record['timed_out']);self.assertGreaterEqual(record['cleanup']['observed_owned_processes'],2);self.assertEqual(record['cleanup']['active_owned_processes_after_cleanup'],0);budget.close('complete')

    def test_timeout_retains_actual_signal_exit_and_cumulative_cost(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);budget=e.Budget(root/'ledger.json',.15)
            with patch.object(e,'FREE_RESERVE',0):record=budget.run([sys.executable,'-c','import time;time.sleep(20)'],root/'log',root,'authored-timeout')
            self.assertTrue(record['timed_out']);self.assertLess(record['actual_exit_code'],0)
            self.assertNotEqual(record['actual_exit_code'],124);budget.close('failed')
            self.assertGreaterEqual(budget.attempt['wall_s'],record['wall_s'])

    def test_file_cap_and_reserved_disk_fail_closed(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);(root/'file').write_bytes(b'x'*21)
            with patch.object(e,'FILE_CAP',20):
                with self.assertRaises(ValueError):e.inventory(root)
            with patch.object(e,'FREE_RESERVE',2**100):
                with self.assertRaises(ValueError):e.capacity(root)

    def test_child_file_limit_stops_unbounded_output(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);budget=e.Budget(root/'ledger.json',3)
            # 1MiB includes the durable small ledger but excludes this child's2MiB write.
            with patch.object(e,'FILE_CAP',1024*1024),patch.object(e,'FREE_RESERVE',0):
                with self.assertRaises(ValueError):budget.run([sys.executable,'-c','import os;os.write(1,b"x"*(2*1024*1024))'],root/'log',root,'authored-file-cap')
            record=budget.attempt['commands'][0]
            self.assertLessEqual((root/'log').stat().st_size,1024*1024)
            # write(2) may succeed with a partial count; saturation still fails the artifact.
            self.assertIsNotNone(record['actual_exit_code']);self.assertIn('artifact_failure',record);budget.close('failed')

    def test_prior_result_kept_before_fresh_pending(self):
        with tempfile.TemporaryDirectory()as directory:
            result=Path(directory)/'result.json';result.write_text('{"status":"complete"}')
            e.save_previous(result);result.write_text('{"status":"pending"}')
            copies=list((result.parent/'attempt-history').iterdir())
            self.assertEqual(len(copies),1);self.assertEqual(json.loads(copies[0].read_text())['status'],'complete')

    def test_failed_attempt_actual_wall_charged_to_next_attempt(self):
        with tempfile.TemporaryDirectory()as directory:
            ledger=Path(directory)/'ledger.json';first=e.Budget(ledger,3)
            first.close('failed');second=e.Budget(ledger,3)
            self.assertEqual(second.prior,first.attempt['wall_s'])
            self.assertGreater(second.prior,0);second.close('complete')

    def test_negative_nonfinite_boolean_or_unfinished_prior_cost_rejected(self):
        for value in [-1,float('nan'),float('inf'),True,None]:
            with self.subTest(value=value),tempfile.TemporaryDirectory()as directory:
                ledger=Path(directory)/'ledger.json'
                ledger.write_text(json.dumps({'budget_s':3,'attempts':[{'status':'failed','wall_s':value}]}))
                with self.assertRaises(ValueError):e.Budget(ledger,3)
                self.assertFalse(ledger.with_suffix('.json.lock').exists())

    def test_per_command_cap_is_stricter_than_global_budget(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);budget=e.Budget(root/'ledger.json',3)
            with patch.object(e,'FREE_RESERVE',0):
                with self.assertRaisesRegex(RuntimeError,'Inclusive command cap'):budget.run([sys.executable,'-c','import time;time.sleep(20)'],root/'log',root,'per-child-limit',.1)
            record=budget.attempt['commands'][0]
            self.assertTrue(record['timed_out']);self.assertLess(record['actual_exit_code'],0);budget.close('failed')

    def test_cleanup_survivor_or_unknown_cannot_claim_no_child_or_finalize(self):
        for evidence in [{'observed_owned_processes':1,'active_owned_processes_after_cleanup':1},RuntimeError('authored unavailable cleanup')]:
            with self.subTest(evidence=str(evidence)),tempfile.TemporaryDirectory()as directory:
                root=Path(directory);budget=e.Budget(root/'ledger.json',5)
                mock=patch.object(e,'cleanup',side_effect=evidence)if isinstance(evidence,Exception)else patch.object(e,'cleanup',return_value=evidence)
                with patch.object(e,'FREE_RESERVE',0),mock:
                    with self.assertRaises(RuntimeError):budget.run([sys.executable,'-c','pass'],root/'log',root,'authored-cleanup-failure')
                durable=json.loads((root/'ledger.json').read_text())['attempts'][0]
                self.assertIsNot(durable['no_child_running'],True)
                with self.assertRaisesRegex(RuntimeError,'unresolved cleanup'):budget.close('failed')
                self.assertEqual(json.loads((root/'ledger.json').read_text())['attempts'][0]['status'],'pending')
                self.assertTrue(budget.lock.exists())

    def test_invalid_per_command_cap_records_no_execution(self):
        with tempfile.TemporaryDirectory()as directory:
            root=Path(directory);budget=e.Budget(root/'ledger.json',3)
            for value in [True,-1,float('nan'),float('inf')]:
                with self.assertRaises(ValueError):budget.run(['not-run'],root/'log',root,'invalid-cap',value)
            self.assertFalse(budget.attempt['commands']);budget.close('failed')

if __name__=='__main__':unittest.main()
