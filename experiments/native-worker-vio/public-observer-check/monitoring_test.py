"""MIT authored controls: no public rows, browser, frontend, or backend."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / 'basalt-vio-reactor'))
sys.path.insert(0, str(HERE.parent.parent / 'go-webview-vio-bridge'))
from processes import cleanup
from reaping import cleanup_adopted, enable_subreaper
from monitoring import Accounting, watch


class MonitoringControls(unittest.TestCase):
    def test_one_hz_waits_and_final_sample_keep_original_deadline(self):
        class Clock:
            now = 0.
            def monotonic(self): return self.now
        clock, samples, disk, waits = Clock(), [], [], []
        class Child:
            args = ['authored-fake-child']
            def wait(self, timeout):
                waits.append(timeout)
                if len(waits) == 1:
                    clock.now += timeout
                    raise subprocess.TimeoutExpired(self.args, timeout)
                clock.now += .1
                return 0
        def remember(_child, _owned):
            samples.append(clock.now)
            clock.now += .02
        accounting = Accounting()
        with patch('monitoring.time.monotonic', clock.monotonic), patch('monitoring.remember', remember):
            self.assertEqual(watch(Child(), 2.5, set(), lambda: disk.append(clock.now), accounting), 0)
        self.assertEqual(len(samples), 3)  # initial, second periodic, terminal
        self.assertGreaterEqual(samples[1] - samples[0], 1.)
        self.assertTrue(all(value >= .9 for value in waits))
        self.assertLess(clock.now, 2.5)
        self.assertEqual(len(disk), len(samples))
        self.assertEqual(accounting.snapshot()['phases']['ownership-sample']['calls'], 3)

    def test_disk_failure_is_propagated_with_cpu_accounting(self):
        accounting = Accounting()
        def fail(): raise ValueError('authored-disk-cap')
        with patch('monitoring.remember'):
            with self.assertRaisesRegex(ValueError, 'authored-disk-cap'):
                watch(object(), 1., set(), fail, accounting)
        phases = accounting.snapshot()['phases']
        self.assertEqual(phases['watch-total']['calls'], 1)
        self.assertEqual(phases['disk-sample']['calls'], 1)
        self.assertGreaterEqual(phases['watch-total']['user_s'], 0)
        self.assertGreaterEqual(phases['watch-total']['system_s'], 0)

    def detached_case(self, leader_exits):
        enable_subreaper()
        with tempfile.TemporaryDirectory(prefix='walkthu-monitor-owned-') as temp:
            ready = Path(temp) / 'ready'
            # Only these authored owned child identifiers are read, never emitted.
            grand = "import os,signal,time;from pathlib import Path;os.setsid();signal.signal(signal.SIGTERM,signal.SIG_IGN);Path(%r).write_text(str(os.getpid()));time.sleep(30)" % str(ready)
            leader = "import subprocess,sys,time;from pathlib import Path;subprocess.Popen([sys.executable,'-c',%r]);p=Path(%r);deadline=time.monotonic()+3\nwhile not p.exists() and time.monotonic()<deadline:time.sleep(.005)\n%s" % (grand, str(ready), 'sys.exit(0)' if leader_exits else 'time.sleep(30)')
            child = subprocess.Popen([sys.executable, '-c', leader], start_new_session=True)
            owned, accounting, code, timed_out = set(), Accounting(), None, False
            try:
                limit = time.monotonic() + 4
                while not ready.exists() and time.monotonic() < limit:
                    time.sleep(.01)
                self.assertTrue(ready.exists(), 'authored-grandchild-ready')
                try:
                    code = watch(child, 2. if leader_exits else .2, owned, accounting=accounting)
                except subprocess.TimeoutExpired:
                    timed_out = True
            finally:
                clean = accounting.call('cleanup', lambda: cleanup(child, owned))
                adopted = accounting.call('adopted-cleanup', cleanup_adopted)
            self.assertEqual(timed_out, not leader_exits)
            if leader_exits: self.assertEqual(code, 0)
            self.assertEqual(clean['active_owned_processes_after_cleanup'], 0)
            self.assertEqual(adopted['remaining_owned_children'], [])
            with self.assertRaises(ProcessLookupError): os.killpg(child.pid, 0)
            # Adopted descendants may have escaped periodic ancestry sampling;
            # the mandatory fresh subreaper still retires and reaps them.
            with self.assertRaises(ProcessLookupError): os.kill(int(ready.read_text()), 0)
            self.assertIn('cleanup', accounting.snapshot()['phases'])

    def test_exit_reaps_detached_term_ignoring_adopted_descendant(self):
        self.detached_case(True)

    def test_timeout_retires_detached_term_ignoring_descendant(self):
        self.detached_case(False)


if __name__ == '__main__':
    unittest.main()
