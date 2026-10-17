"""MIT. Pure caller process-observation controls; no real PID signal or guest."""
import ast
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parent))
import run_guest


class Controls(unittest.TestCase):
    def test_ESRCH_is_positive_group_absence(self):
        with patch.object(run_guest.os,'killpg',side_effect=ProcessLookupError): self.assertIs(run_guest.absent_group(1234),True)
    def test_EPERM_is_unknown_group_absence(self):
        with patch.object(run_guest.os,'killpg',side_effect=PermissionError): self.assertIsNone(run_guest.absent_group(1234))
    def test_success_is_existing_group(self):
        with patch.object(run_guest.os,'killpg',return_value=None): self.assertIs(run_guest.absent_group(1234),False)
    def test_same_process_epoch_is_still_live(self):
        with patch.object(run_guest,'identity',return_value={'pid':1234,'start_ticks':'7'}): self.assertFalse(run_guest.absent_identity({'pid':1234,'start_ticks':'7'}))
    def test_changed_epoch_is_only_old_identity_absence(self):
        with patch.object(run_guest,'identity',return_value={'pid':1234,'start_ticks':'8'}): self.assertTrue(run_guest.absent_identity({'pid':1234,'start_ticks':'7'}))
    def test_missing_process_is_absence(self):
        with patch.object(run_guest,'identity',return_value=None): self.assertTrue(run_guest.absent_identity({'pid':1234,'start_ticks':'7'}))
    def test_permission_failure_never_promoted(self):
        with patch.object(run_guest,'identity',side_effect=PermissionError):
            with self.assertRaises(PermissionError): run_guest.absent_identity({'pid':1234,'start_ticks':'7'})
    def test_fixed_plan_and_no_guest_execution_at_import(self):
        self.assertEqual(run_guest.PLAN_SHA,'ce9cc95befa462165d148c67b301637627920cb2a21c6afcae8884f1019a45f8')
        source=Path(run_guest.__file__).read_text(); ast.parse(source)
        self.assertIn("'--signal=TERM','--kill-after=20s','3990s'",source)
        self.assertIn("'time -p \"$@\"'",source)
        self.assertIn("groups.update(x['pid'] for x in receipt['cleanup']['leaders'])",source)


if __name__=='__main__': unittest.main()
