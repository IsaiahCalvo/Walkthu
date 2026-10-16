"""Mocked stuck-process/FD faults only; no real process or Android success."""
import json
import subprocess
import time
import unittest
from unittest.mock import Mock, patch

from namespace_lease import NamespaceLease
from run import cleanup_owned_group, cleanup_adopted


class CleanupReceiptControls(unittest.TestCase):
    def process(self, wait_error=None, exit_code=None):
        owner = Mock(spec=subprocess.Popen)
        owner.pid = 123456789
        owner.wait.side_effect = wait_error
        owner.poll.return_value = exit_code
        return owner

    def test_stuck_wait_retains_timeout_unknown_and_serializable_failure(self):
        owner = self.process(subprocess.TimeoutExpired('authored-stuck-child', 5))
        with patch('run.os.killpg') as kill:
            result = cleanup_owned_group(owner)
        self.assertTrue(result['cleanup_failed_or_unknown'])
        self.assertFalse(result['leader_terminal_observed'])
        self.assertEqual(result['errors'][0]['type'], 'TimeoutExpired')
        self.assertEqual(result['errors'][0]['stage'], 'wait')
        self.assertIsNone(json.loads(json.dumps(result))['leader_exit'])
        kill.assert_called_once()
        owner.wait.assert_called_once_with(timeout=5)

    def test_exceptional_wait_is_retained_even_if_later_poll_is_terminal(self):
        owner = self.process(RuntimeError('authored exceptional wait'), 0)
        with patch('run.os.killpg'):
            result = cleanup_owned_group(owner)
        self.assertTrue(result['leader_terminal_observed'])
        self.assertTrue(result['cleanup_failed_or_unknown'])
        self.assertEqual(result['errors'][0]['type'], 'RuntimeError')

    def test_signal_wait_and_poll_faults_are_all_attempted(self):
        owner = self.process(subprocess.TimeoutExpired('authored', 5))
        owner.poll.side_effect = OSError('authored poll fault')
        with patch('run.os.killpg', side_effect=PermissionError('authored signal denial')):
            result = cleanup_owned_group(owner)
        self.assertEqual([x['stage'] for x in result['errors']], ['signal', 'wait', 'poll'])
        self.assertFalse(result['leader_terminal_observed'])
        self.assertTrue(result['cleanup_failed_or_unknown'])

    def test_terminal_leader_does_not_claim_whole_group_absence(self):
        owner = self.process(exit_code=-9)
        with patch('run.os.killpg', side_effect=ProcessLookupError):
            result = cleanup_owned_group(owner)
        self.assertFalse(result['cleanup_failed_or_unknown'])
        self.assertEqual(result['leader_exit'], -9)
        self.assertTrue(result['remaining_group_state'].startswith('unknown'))

    def test_adopted_observation_fault_is_not_cleanup_success(self):
        with patch('run.reap_owned', side_effect=OSError('authored inaccessible observation')):
            self.assertIn('OSError', cleanup_adopted(time.monotonic() + 5))

    def test_all_fd_close_attempts_continue_after_fault_with_unknown_metadata(self):
        lease = NamespaceLease.__new__(NamespaceLease)
        lease.fds = {'user': 1001, 'mnt': 1002, 'net': 1003}
        with patch('namespace_lease.os.close', side_effect=[OSError('authored close fault'), None, None]) as close:
            result = lease.close()
        self.assertEqual(close.call_count, 3)
        self.assertEqual(result['attempted'], 3)
        self.assertEqual(len(result['closed']), 2)
        self.assertEqual(len(result['errors']), 1)
        self.assertEqual(lease.fds, {})
        self.assertEqual(json.loads(json.dumps(result))['errors'][0]['kind'], 'user')


if __name__ == '__main__':
    unittest.main()
