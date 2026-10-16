"""Real <=16MiB private tmpfs/FD lifetime controls; no emulator or Android success."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import unittest

from namespace_lease import NamespaceLease, identity, hold_failed_quarantine

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('cloud_run', HERE / 'run.py')
run = importlib.util.module_from_spec(spec)
spec.loader.exec_module(run)


class PhoneControls(unittest.TestCase):
    def test_absence_only_skips_inside_loopback_namespace(self):
        seen = []
        def command(argv, label):
            seen.append((argv, label))
            return 'Service phone: not found'
        result = run.disable_mobile_data(command, ['authored-adb'], {'lo'})
        self.assertEqual(result['status'], 'not-applicable')
        self.assertEqual([x[1] for x in seen], ['phone-service-check'])
        for network in ({'lo', 'eth0'}, set(), None):
            with self.subTest(network=network), self.assertRaises(ValueError):
                run.disable_mobile_data(command, [], network)

    def test_present_service_disable_failure_is_not_ignored(self):
        def command(argv, label):
            if label == 'phone-service-check':
                return 'Service phone: found'
            raise RuntimeError('authored native command failure')
        with self.assertRaisesRegex(RuntimeError, 'native command failure'):
            run.disable_mobile_data(command, [], {'lo'})

    def test_unknown_query_and_query_failure_are_not_absence(self):
        for response in ('', 'permission denied', 'Service phone: not found\nextra'):
            with self.subTest(response=response), self.assertRaises(RuntimeError):
                run.disable_mobile_data(lambda argv, label: response, [], {'lo'})
        def fail(argv, label):
            raise RuntimeError('authored service-query failure')
        with self.assertRaisesRegex(RuntimeError, 'service-query failure'):
            run.disable_mobile_data(fail, [], {'lo'})

    def test_present_service_requires_actual_disable_command(self):
        seen = []
        def command(argv, label):
            seen.append(label)
            return 'Service phone: found' if label == 'phone-service-check' else ''
        self.assertEqual(run.disable_mobile_data(command, [], {'lo'})['status'], 'disabled')
        self.assertEqual(seen, ['phone-service-check', 'data-off'])

    def test_declared_failed_native_routes_do_not_abort_authored_workflow(self):
        from test_original_flow import OriginalFlowControls
        OriginalFlowControls().run_fixture(route=True, authored_route=True, failed_routes=True)


class ActualNamespaceControl(unittest.TestCase):
    def test_fd_keeps_only_owned_namespaces_and_sparse_files_after_process_exit(self):
        with tempfile.TemporaryDirectory(prefix='walkthu-ns-fixture-', dir='/tmp') as temp:
            root = Path(temp)
            os.chmod(root, 0o700)
            # Explicit public authored bytes. No Android disk image or real key material.
            worker = r'''
import hashlib,json,os,socket,subprocess,sys,time
from pathlib import Path
sys.path.insert(0,sys.argv[2])
from namespace_lease import write_handshake
root=Path(sys.argv[1]); avds=root/'avd'; avds.mkdir()
subprocess.run(['mount','-t','tmpfs','-o','size=16M,mode=0700','walkthu-authored-fixture',str(avds)],check=True)
avd=avds/'WalkthuCloud35.avd'; avd.mkdir()
image=avd/'userdata-qemu.img'
with image.open('wb') as f: f.write(b'authored-not-Android'); f.seek(4*1024*1024); f.write(b'end')
(avd/'encryptionkey.img').write_bytes(b'authored-public-fixture-not-a-key')
nested=avd/'data/misc/pstore'; nested.mkdir(parents=True)
(nested/'authored.bin').write_bytes(b'public-nested-fixture')
(avd/'escape').symlink_to(root/'outside')
s=socket.socket(socket.AF_UNIX); s.bind(str(avd/'authored.socket'))
write_handshake(root/'ready.json')
end=time.monotonic()+30
while not (root/'release').exists() and time.monotonic()<end: time.sleep(.05)
s.close()
'''
            owner = subprocess.Popen(['unshare', '--user', '--map-root-user', '--net', '--mount', '--',
                                      sys.executable, '-c', worker, str(root), str(HERE)],
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
            lease = None
            helpers = []
            (root / 'outside').write_bytes(b'must-not-copy-or-follow')
            try:
                end = time.monotonic() + 30
                while not (root / 'ready.json').exists() and owner.poll() is None and time.monotonic() < end:
                    time.sleep(.05)
                self.assertTrue((root / 'ready.json').exists(), 'real namespace preparation failed')
                expected = json.loads((root / 'ready.json').read_text())
                baseline_fds = len(list(Path('/proc/self/fd').iterdir()))
                wrong = json.loads(json.dumps(expected)); wrong['mnt']['ino'] += 1
                with self.assertRaises(ValueError):
                    NamespaceLease(owner, wrong)
                self.assertEqual(len(list(Path('/proc/self/fd').iterdir())), baseline_fds)
                lease = NamespaceLease(owner, expected)
                self.assertNotEqual(expected['mnt'], identity()['mnt'])
                self.assertTrue(all(not os.get_inheritable(fd) for fd in lease.pass_fds()))
                leased_fds = lease.pass_fds()
                command = [sys.executable, str(HERE / 'quarantine_avd.py'), '--owned-run-root', str(root),
                           '--expected-namespaces', json.dumps(expected), '--seconds', '30',
                           '--allocated-cap', str(16 * 1024 * 1024)]
                live = subprocess.Popen(lease.argv(command), pass_fds=lease.pass_fds(),
                                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
                helpers.append(live)
                self.assertNotEqual(live.wait(timeout=30), 0)
                self.assertFalse((root / 'quarantined-avd').exists())
                (root / 'release').write_text('owned-control-release')
                self.assertEqual(owner.wait(timeout=30), 0)
                self.assertFalse(Path('/proc/%d' % owner.pid).exists())
                rejected = command.copy(); rejected[rejected.index('--expected-namespaces') + 1] = json.dumps(wrong)
                bad = subprocess.Popen(lease.argv(rejected), pass_fds=lease.pass_fds(),
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
                helpers.append(bad)
                self.assertNotEqual(bad.wait(timeout=30), 0)
                self.assertFalse((root / 'quarantined-avd').exists())
                quota_command = command.copy()
                quota_command[quota_command.index('--allocated-cap') + 1] = '16384'
                quota = subprocess.Popen(lease.argv(quota_command), pass_fds=lease.pass_fds(),
                                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
                helpers.append(quota)
                self.assertNotEqual(quota.wait(timeout=30), 0)
                partial = json.loads((root / 'quarantined-avd/quarantine.json').read_text())
                self.assertEqual(partial['status'], 'failed-partial-quarantine')
                self.assertTrue(partial['inventory_complete'])
                self.assertFalse(partial['restoration_ready'])
                (root / 'quarantined-avd').rename(root / 'quarantined-avd-failed-quota')
                published = []
                def publish(value):
                    self.assertTrue(all(os.fstat(fd) for fd in lease.pass_fds()))
                    published.append(value)
                held = hold_failed_quarantine(lease, root, 'authored-fixture', .15, publish)
                self.assertEqual(held['status'], 'declared-inspection-interval-expired')
                self.assertEqual(published[0]['status'], 'held-for-bounded-inspection')
                self.assertFalse(held['durable'])
                self.assertTrue(all(os.fstat(fd) for fd in lease.pass_fds()))
                good = subprocess.Popen(lease.argv(command), pass_fds=lease.pass_fds(),
                                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
                helpers.append(good)
                output, error = good.communicate(timeout=30)
                self.assertEqual(good.returncode, 0, error.decode(errors='replace'))
                result = json.loads((root / 'quarantined-avd/quarantine.json').read_text())
                self.assertTrue(result['inventory_complete'])
                self.assertEqual((result['actual_uid'], result['actual_euid']), (0, 0))
                self.assertEqual(result['process_observation']['global_writer_absence'], 'unknown')
                self.assertFalse(result['restoration_ready'])
                self.assertEqual(result['status'], 'files-quarantined-unqualified')
                self.assertEqual(set(result['untrusted_members']), {'escape', 'authored.socket'})
                files = root / 'quarantined-avd/files'
                self.assertFalse((files / 'escape').exists())
                self.assertFalse((files / 'authored.socket').exists())
                self.assertEqual((files / 'data/misc/pstore/authored.bin').read_bytes(), b'public-nested-fixture')
                self.assertEqual((files / 'encryptionkey.img').read_bytes(), b'authored-public-fixture-not-a-key')
                data = (files / 'userdata-qemu.img').read_bytes()
                self.assertEqual(data[:20], b'authored-not-Android')
                self.assertEqual(data[-3:], b'end')
                record = next(x for x in result['copied_regular_files'] if x['name'] == 'userdata-qemu.img')
                self.assertEqual(record['sha256'], hashlib.sha256(data).hexdigest())
                self.assertLess(record['allocated_bytes'], len(data) // 2)
                self.assertLess(result['allocated_bytes'], 16 * 1024 * 1024)
                decision = {'protocol': 'walkthu-namespace-discard-decision/v1', 'run_id': 'authored-fixture',
                            'owner_pid': os.getpid(), 'namespace_identity': expected,
                            'action': 'release-without-durable-quarantine'}
                (root / 'namespace-discard-decision.json').write_text(json.dumps(decision))
                self.assertEqual(hold_failed_quarantine(lease, root, 'authored-fixture', .15, publish)['status'],
                                 'explicit-discard-decision-observed')
                lease.close()
                for fd in leased_fds:
                    with self.assertRaises(OSError):
                        os.fstat(fd)
                with self.assertRaises(ValueError):
                    lease.argv([sys.executable, '-V'])
                self.assertTrue(all(x.poll() is not None for x in helpers))
                print(json.dumps({'actual_private_tmpfs': True, 'namespace_owner_exit': owner.returncode,
                                  'post_exit_quarantine_exit': good.returncode, 'namespace_identity_mismatch_rejected': True,
                                  'copied_files': len(result['copied_regular_files']), 'restoration_ready': False,
                                  'held_namespace_fds_closed': True, 'owned_helpers_terminal': True}), flush=True)
            finally:
                for process in [owner, *helpers]:
                    try:
                        os.killpg(process.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                    process.wait(timeout=5)
                    for stream in (process.stdout, process.stderr):
                        if stream:
                            stream.close()
                if lease is not None:
                    lease.close()


if __name__ == '__main__':
    def terminate(sig, frame):
        raise RuntimeError('Owned fixture control received termination')
    signal.signal(signal.SIGTERM, terminate)
    unittest.main()
