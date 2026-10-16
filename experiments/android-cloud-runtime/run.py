#!/usr/bin/env python3
"""Owned, offline Linux-namespace Android TCG boot; no host adb or global SDK writes."""
import argparse
import ctypes
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path
import resource
import shutil
import signal
import socket
import struct
import subprocess
import sys
import time
import uuid
import zipfile

from selftest import collect as collect_selftest
from slow_guest import prepare_timeout
from namespace_lease import NamespaceLease, write_handshake, hold_failed_quarantine
from reuse_avd import seed_private_volume
from package_readiness import inspect as inspect_package, require_install_success

SDK = Path('/tmp/walkthu-android-cloud-runtime/sdk')
ROOT = SDK.parent / 'boot-runs'
MIB = 1024 ** 2
MAX_WRITABLE = 1024 * MIB


def digest(path):
    h = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(MIB), b''):
            h.update(chunk)
    return h.hexdigest()


def source_hashes():
    return {name: digest(Path(__file__).with_name(name))
            for name in ('run.py', 'selftest.py', 'authored_flow.py', 'generic_flow.py', 'stopped_avd.py',
                         'slow_guest.py', 'namespace_lease.py', 'quarantine_avd.py',
                         'reuse_avd.py', 'package_readiness.py')}


def memory():
    root = Path('/sys/fs/cgroup')
    return {'current': int((root / 'memory.current').read_text()),
            'max': (root / 'memory.max').read_text().strip(),
            'stat': {k: int(v) for k, v in (line.split() for line in
                     (root / 'memory.stat').read_text().splitlines())
                     if k in ('anon', 'file', 'shmem', 'kernel', 'inactive_file', 'slab_reclaimable')},
            'events': (root / 'memory.events').read_text()}


def guarded_pause(seconds, guard, now=time.monotonic, sleep=time.sleep):
    """Keep resource/deadline observation active without adding ADB queries."""
    end = now() + seconds
    while True:
        guard()
        remaining = end - now()
        if remaining <= 0:
            return
        sleep(min(.5, remaining))


def interfaces():
    return {line.split(':', 1)[0].strip()
            for line in Path('/proc/net/dev').read_text().splitlines() if ':' in line}


def disable_mobile_data(command, device, actual_interfaces):
    """Absent telephony is optional only inside the actual isolated namespace."""
    if actual_interfaces != {'lo'}:
        raise ValueError('Optional telephony requires actual loopback-only isolation')
    observed = command(device + ['shell', 'service', 'check', 'phone'], 'phone-service-check')
    if observed == 'Service phone: not found':
        return {'status': 'not-applicable', 'basis': 'actual-phone-service-absent',
                'network_scope': 'actual-owned-loopback-only-namespace'}
    if observed != 'Service phone: found':
        raise RuntimeError('Unrecognized phone-service observation')
    command(device + ['shell', 'svc', 'data', 'disable'], 'data-off')
    return {'status': 'disabled', 'basis': 'actual-present-phone-service-command-exit0'}


def cleanup_owned_group(process):
    """Attempt cleanup without allowing a failed wait to erase the final receipt."""
    result = {'leader_exit': None, 'leader_terminal_observed': False,
              'remaining_group_state': 'unknown-use-separate-adopted-child-observation',
              'errors': []}
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    except BaseException as failure:
        result['errors'].append({'stage': 'signal', 'type': type(failure).__name__,
                                 'message': str(failure)[:512]})
    try:
        process.wait(timeout=5)
    except BaseException as failure:
        result['errors'].append({'stage': 'wait', 'type': type(failure).__name__,
                                 'message': str(failure)[:512]})
    try:
        result['leader_exit'] = process.poll()
        result['leader_terminal_observed'] = type(result['leader_exit']) is int
    except BaseException as failure:
        result['errors'].append({'stage': 'poll', 'type': type(failure).__name__,
                                 'message': str(failure)[:512]})
    result['cleanup_failed_or_unknown'] = bool(result['errors']) or not result['leader_terminal_observed']
    return result


def cleanup_adopted(deadline):
    try:
        return reap_owned(deadline)
    except BaseException as failure:
        return type(failure).__name__ + ': ' + str(failure)[:512]


def allocated(root):
    return sum(p.lstat().st_blocks * 512 for p in root.rglob('*') if p.is_file())


def apk_check(path, expected):
    if not expected or digest(path) != expected:
        raise ValueError('Exact APK SHA256 required and must match')
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
    x86 = {n.split('/', 2)[2] for n in names if n.startswith('lib/x86_64/') and n.endswith('.so')}
    arm = {n.split('/', 2)[2] for n in names if n.startswith('lib/arm64-v8a/') and n.endswith('.so')}
    if not x86 or arm - x86:
        raise ValueError('APK does not contain complete corresponding x86_64 JNI set')
    return {'sha256': expected, 'x86_64_library_count': len(x86),
            'arm64_library_count': len(arm), 'abi_scope': 'ZIP inventory, actual install still required'}


def emulator_argv(isolated):
    # skip-adb-auth is appropriate only inside the verified loopback-only namespace.
    # Primary QEMU glue forwards this option; exact binary acceptance stays observed.
    if isolated is not True:
        raise ValueError('Auth bypass requires verified isolated namespace')
    return [str(SDK / 'emulator/emulator'), '-avd', 'WalkthuCloud35',
            '-accel', 'off', '-gpu', 'software', '-no-window', '-no-audio',
            '-no-snapshot', '-no-boot-anim', '-no-metrics', '-show-kernel', '-skip-adb-auth',
            '-cores', '1', '-memory', '2560', '-camera-back', 'emulated',
            '-camera-front', 'none', '-partition-size', '6144', '-port', '5554']


def kernel_summary(path):
    if not path.exists():
        return {'state': 'unavailable', 'hardware_qualification': 'unknown'}
    # Diagnostics only. Kernel progress is not Android boot/API/Worker completion.
    with path.open('rb') as stream:
        data = stream.read(8 * MIB + 1)
    if len(data) > 8 * MIB:
        return {'state': 'bounded-prefix-only', 'bytes_read': 8 * MIB,
                'hardware_qualification': 'unknown'}
    text = data.decode(errors='replace')
    return {'state': 'observed', 'linux_version_line': 'Linux version ' in text,
            'init_started': 'init: ' in text or 'init first stage started' in text,
            'kernel_panic': 'Kernel panic' in text,
            'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(),
            'boot_completion': 'unknown-use-adb-property', 'hardware_qualification': 'unknown'}


def framework_commands():
    # Read-only observations, not readiness gates. No app/customer input is present.
    return [('zygote', ['getprop', 'init.svc.zygote']),
            ('system-server', ['pidof', 'system_server']),
            ('framework-errors', ['logcat', '-d', '-t', '150', '-s',
                                  'AndroidRuntime:E', 'Zygote:E', 'art:E'])]


def avd_config(avd, image):
    return '\n'.join(['AvdId=WalkthuCloud35', 'abi.type=x86_64', 'tag.id=default',
        'target=android-35', 'hw.cpu.arch=x86_64', 'hw.cpu.ncore=1', 'hw.ramSize=2560',
        'hw.lcd.width=480', 'hw.lcd.height=800', 'hw.lcd.density=160',
        'hw.gpu.enabled=yes', 'hw.gpu.mode=software', 'hw.keyboard=yes',
        'hw.audioInput=no', 'hw.audioOutput=no', 'hw.camera.back=emulated',
        'hw.camera.front=none', 'hw.sdCard=no', 'disk.dataPartition.size=6G',
        'disk.cachePartition.size=64M', 'snapshot.present=no',
        'fastboot.forceColdBoot=yes', 'PlayStore.enabled=false',
        'image.sysdir.1=' + str(image) + '/', 'showDeviceFrame=no']) + '\n'


def reap_owned(deadline):
    """Only direct/adopted descendants of this subreaper, with no host process scan."""
    while time.monotonic() < deadline:
        try:
            pid, _ = os.waitpid(-1, os.WNOHANG)
            if pid == 0:
                try:
                    children = Path('/proc/thread-self/children').read_text().split()
                except FileNotFoundError:
                    # Some kernels omit CONFIG_CHECKPOINT_RESTORE's children file.
                    # Native ps and procfs use the same PID view; no getpid path guess.
                    parent = Path('/proc/self/stat').read_text().split(' ', 1)[0]
                    query = subprocess.run(['ps', '--no-headers', '-o', 'pid=', '--ppid', parent],
                        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                        timeout=max(.01, min(2, deadline - time.monotonic())))
                    if query.returncode not in (0, 1):
                        return 'Cannot enumerate owned children with native ps'
                    children = query.stdout.decode('ascii').split()
                for ident in children:
                    try:
                        os.kill(int(ident), signal.SIGKILL)
                    except ProcessLookupError:
                        pass
                time.sleep(.05)
        except ChildProcessError:
            return None
    return 'Owned/adopted children not reaped before cleanup deadline'


def boot_remaining(allowance, prior):
    # A finite declared task allowance, not a global ceiling across old failed tasks.
    if type(allowance) is not int or not 1 <= allowance <= 1800:
        raise ValueError('Declared boot allowance must be an integer in [1,1800] seconds')
    if not math.isfinite(prior) or not 0 <= prior < allowance:
        raise ValueError('Retained cost must be finite and less than this task allowance')
    return allowance - prior


def parser():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--run-id', default=str(uuid.uuid4()))
    p.add_argument('--boot-seconds', type=int, default=600,
                   help='Finite declared boot task allowance, max1800; longer work requires actual kernel progress review')
    p.add_argument('--prior-boot-seconds', type=float, default=0,
                   help='Retained failed-attempt cost within this declared task; old task receipts remain immutable')
    p.add_argument('--inside', action='store_true', help=argparse.SUPPRESS)
    p.add_argument('--apk', type=Path)
    p.add_argument('--apk-sha256')
    p.add_argument('--activity', help='Exact package/activity, required with APK')
    p.add_argument('--original-flow-selftest', action='store_true',
                   help='Collect the separate new OriginalFlow menu/marker lane; missing capability stays unknown')
    p.add_argument('--authored-original-flow-selftest', action='store_true',
                   help='Collect separately authored four-frame OriginalFlow wire result; never native camera qualification')
    p.add_argument('--authored-generic-flow-manifest-sha256', help='Enable separate generic321a authored lane using exact inspected APK asset manifest')
    p.add_argument('--authored-generic-flow-processing-sha256', help='Exact packaged generic processing implementation identity; required with manifest')
    p.add_argument('--smoke-seconds', type=int, default=120,
                   help='Declared software-guest app-smoke allowance,1..900s; default120 preserved')
    p.add_argument('--reuse-quarantine', type=Path,
                   help='Verified original forensic source; copied into private AVD tmpfs, never launched in place')
    p.add_argument('--reuse-manifest-sha256', help='Exact original quarantine manifest identity')
    p.add_argument('--package-install-seconds', type=int,
                   help='Optional separately declared1..900s package inspection/install phase before app-smoke')
    p.add_argument('--allowed-previous-apk-sha256', action='append', default=[],
                   help='Optional exact previous OWNED artifact eligible for -r update; never arbitrary package overwrite')
    p.add_argument('--slow-guest-timeout-multiplier', type=int,
                   help='Optional fixed2..100 userdebug-only previously-unset property preparation before app; denied/unknown fails honestly')
    p.add_argument('--retain-stopped-avd', action='store_true',
                   help='After owned cleanup only, retain sparse disk files under a separate120s/1GiB cap; not a VM snapshot')
    p.add_argument('--quarantine-failure-hold-seconds', type=int, default=300,
                   help='Finite1..300s outer FD-held inspection interval on quarantine failure; never durable storage')
    return p


def main():
    args = parser().parse_args()
    generic_binding = None
    if args.authored_generic_flow_manifest_sha256 is not None or args.authored_generic_flow_processing_sha256 is not None:
        from generic_flow import expected_binding
        generic_binding = expected_binding(args.authored_generic_flow_manifest_sha256, args.authored_generic_flow_processing_sha256)
        if args.apk is None or args.activity is None:
            raise ValueError('Generic authored collection requires exact APK/activity')
    if not 1 <= args.smoke_seconds <= 900:
        raise ValueError('Smoke allowance must be in [1,900] seconds')
    if (args.reuse_quarantine is None) != (args.reuse_manifest_sha256 is None):
        raise ValueError('Reuse source and immutable manifest hash required together')
    if args.reuse_quarantine and not args.retain_stopped_avd:
        raise ValueError('Private-volume reuse requires owned namespace retention/finite failure hold')
    if args.package_install_seconds is not None and (
            not 1 <= args.package_install_seconds <= 900 or args.apk is None):
        raise ValueError('Separate bounded package phase requires exact APK')
    if (len(args.allowed_previous_apk_sha256) > 4
            or len(set(args.allowed_previous_apk_sha256)) != len(args.allowed_previous_apk_sha256)
            or any(len(x) != 64 or any(c not in '0123456789abcdef' for c in x)
                   for x in args.allowed_previous_apk_sha256)
            or (args.allowed_previous_apk_sha256 and args.package_install_seconds is None)):
        raise ValueError('Bounded exact previous artifacts require package-inspection phase')
    if not 1 <= args.quarantine_failure_hold_seconds <= 300:
        raise ValueError('Quarantine failure inspection interval must be1..300 seconds')
    if args.slow_guest_timeout_multiplier is not None and not 2 <= args.slow_guest_timeout_multiplier <= 100:
        raise ValueError('Fixed engineering multiplier must be2..100')
    remaining_boot = boot_remaining(args.boot_seconds, args.prior_boot_seconds)
    root = ROOT / args.run_id
    if root.parent != ROOT or not args.run_id or '/' in args.run_id or args.run_id in ('.', '..'):
        raise ValueError('Invalid run ID')
    # Admission always leaves a receipt, including an unavailable network namespace.
    if not args.inside:
        root.mkdir(parents=True, exist_ok=False, mode=0o700)
        outer = {'status': 'pending', 'namespace': 'not-started', 'source_sha256': digest(__file__),
                 'sources_sha256': source_hashes()}
        outer_path = root / 'outer.json'
        outer_path.write_text(json.dumps(outer, indent=2) + '\n')
        started = time.monotonic()
        child = None
        lease = None
        def outer_interrupt(sig, _frame):
            raise RuntimeError('Received signal %d' % sig)
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, outer_interrupt)
        try:
            if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:
                raise RuntimeError('Cannot enable outer child subreaper')
            if not shutil.which('unshare'):
                raise RuntimeError('Linux unshare unavailable; no guest launched')
            with (root / 'namespace.log').open('wb') as log:
                child = subprocess.Popen(['unshare', '--user', '--map-root-user', '--net', '--mount',
                    '--', sys.executable, str(Path(__file__).resolve()),
                    *sys.argv[1:], '--inside', '--run-id', args.run_id],
                    stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
                outer['namespace'] = 'started'
                outer_path.write_text(json.dumps(outer, indent=2) + '\n')
                end = (started + remaining_boot + args.smoke_seconds
                       + (args.package_install_seconds or 0)
                       + (60 if args.package_install_seconds is not None else 0) + 20)
                while child.poll() is None:
                    handshake = root / 'namespace-ready.json'
                    if args.retain_stopped_avd and lease is None and handshake.exists():
                        lease = NamespaceLease(child, json.loads(handshake.read_bytes()))
                        outer['namespace_lease'] = {'status': 'fd-held', 'identity': lease.expected,
                                                    'scope': 'user+mount+network; no daemon'}
                        outer_path.write_text(json.dumps(outer, indent=2) + '\n')
                    if time.monotonic() >= end:
                        raise TimeoutError('Whole inner boot/smoke allowance reached')
                    time.sleep(.5)
            outer.update(status='passed' if child.returncode == 0 else 'failed', exit=child.returncode)
        except BaseException as exc:
            outer.update(status='failed', error=type(exc).__name__ + ': ' + str(exc))
        finally:
            # Inner code owns emulator groups; this final group cleanup covers admission.
            if child is not None:
                outer['inner_group_cleanup'] = cleanup_owned_group(child)
                if outer['inner_group_cleanup']['cleanup_failed_or_unknown']:
                    outer['status'] = 'failed'
            outer['adopted_cleanup_error'] = cleanup_adopted(time.monotonic() + 5)
            if outer['adopted_cleanup_error']:
                outer['status'] = 'failed'
            if args.retain_stopped_avd:
                outer['stopped_avd_quarantine'] = {'status': 'not-executed', 'restoration_ready': False}
                quarantine = None
                try:
                    if (lease is None or outer['adopted_cleanup_error'] or
                            outer.get('inner_group_cleanup', {}).get('cleanup_failed_or_unknown', True)):
                        raise RuntimeError('No exact namespace lease/cleaned owned descendants')
                    if source_hashes() != outer['sources_sha256']:
                        raise RuntimeError('Quarantine source changed after launch')
                    before = time.monotonic()
                    image = SDK / 'system-images/android-35/default/x86_64'
                    source_identity = {'emulator_launcher_sha256': digest(SDK / 'emulator/emulator')}
                    for name in ('system.img', 'vendor.img', 'kernel-ranchu', 'ramdisk.img', 'build.prop'):
                        source_identity[name + '_sha256'] = digest(image / name)
                    (root / 'quarantine-source-identity.json').write_text(json.dumps(source_identity, indent=2) + '\n')
                    remaining = 120 - (time.monotonic() - before)
                    if remaining <= 0:
                        raise TimeoutError('Quarantine input verification consumed allowance')
                    with (root / 'quarantine.log').open('wb') as log:
                        quarantine = subprocess.Popen(lease.argv([sys.executable,
                            str(Path(__file__).with_name('quarantine_avd.py').resolve()),
                            '--owned-run-root', str(root), '--expected-namespaces', json.dumps(lease.expected),
                            '--seconds', str(remaining)]), pass_fds=lease.pass_fds(),
                            stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
                        quarantine.wait(timeout=remaining)
                    outer['stopped_avd_quarantine'].update(status='complete' if quarantine.returncode == 0 else 'failed',
                        exit=quarantine.returncode, elapsed_seconds_lower_bound=time.monotonic() - before)
                    if quarantine.returncode or time.monotonic() - before > 120:
                        raise RuntimeError('Quarantine command/cap failed')
                except BaseException as failure:
                    outer['stopped_avd_quarantine'].update(status='failed', error_type=type(failure).__name__,
                                                          error=str(failure))
                    outer['status'] = 'failed'
                    # Stop a timed-out copier BEFORE advertising a read-only
                    # inspection interval. The lease still retains its mount.
                    if quarantine is not None:
                        outer['stopped_avd_quarantine']['failed_copier_cleanup'] = cleanup_owned_group(quarantine)
                    outer['stopped_avd_quarantine']['adopted_cleanup_error'] = cleanup_adopted(time.monotonic() + 5)
                    if lease is not None:
                        def publish_hold(value):
                            outer['namespace_failure_inspection'] = value
                            outer_path.write_text(json.dumps(outer, indent=2) + '\n')
                        try:
                            baseline = memory()
                            baseline_oom = dict(x.split() for x in baseline['events'].splitlines())
                            def hold_guard():
                                observed = memory()
                                estimate = sum(observed['stat'][k] for k in ('anon', 'shmem', 'kernel'))
                                events = dict(x.split() for x in observed['events'].splitlines())
                                if estimate > 15 * 1024 ** 3 or any(int(events[k]) > int(baseline_oom[k])
                                        for k in ('oom', 'oom_kill', 'oom_group_kill')):
                                    raise RuntimeError('Failed-quarantine inspection resource guard')
                            hold_failed_quarantine(lease, root, args.run_id,
                                args.quarantine_failure_hold_seconds, publish_hold, hold_guard)
                        except BaseException as hold_failure:
                            outer['namespace_failure_inspection'] = {'status': 'failed-inspection-ended',
                                'error_type': type(hold_failure).__name__, 'error': str(hold_failure),
                                'durable': False, 'restoration_ready': False}
                finally:
                    if quarantine is not None:
                        outer['quarantine_final_group_cleanup'] = cleanup_owned_group(quarantine)
                        if outer['quarantine_final_group_cleanup']['cleanup_failed_or_unknown']:
                            outer['status'] = 'failed'
                    if lease is not None:
                        outer['namespace_lease']['close_observation'] = lease.close()
                        outer['namespace_lease']['status'] = ('close-errors-state-unknown'
                            if outer['namespace_lease']['close_observation']['errors'] else 'closed')
                        if outer['namespace_lease']['close_observation']['errors']:
                            outer['status'] = 'failed'
                    outer['quarantine_adopted_cleanup_error'] = cleanup_adopted(time.monotonic() + 5)
                    if outer['quarantine_adopted_cleanup_error']:
                        outer['status'] = 'failed'
            outer['wall_seconds_lower_bound'] = time.monotonic() - started
            outer['sources_unchanged'] = source_hashes() == outer['sources_sha256']
            if not outer['sources_unchanged']:
                outer['status'] = 'failed'
            outer_path.write_text(json.dumps(outer, indent=2) + '\n')
            print(json.dumps({'outer_receipt': str(outer_path), 'status': outer['status']}), flush=True)
        return 0 if outer['status'] == 'passed' else 1
    receipt = {'schema': 'walkthu-android-cloud-runtime-boot-v1', 'status': 'pending',
               'source_sha256': digest(__file__), 'sources_sha256': source_hashes(), 'run_id': args.run_id,
               'host_monotonic_start_ns': time.monotonic_ns(), 'commands': [],
               'boot': 'not-started', 'smoke': 'not-executed',
               'app_selftest': {'status': 'not-executed'},
               'guest_pose_or_hardware_qualification': 'unknown',
               'budgets_seconds': {'boot_cumulative': args.boot_seconds, 'boot_prior_actual': args.prior_boot_seconds,
                                   'boot_remaining': remaining_boot, 'smoke': args.smoke_seconds, 'cleanup': 15,
                                   'separate_package_install': args.package_install_seconds,
                                   'package_failure_diagnostics': 60 if args.package_install_seconds is not None else 0,
                                   'optional_stopped_avd_retention': 120 if args.retain_stopped_avd else 0},
               'network': 'owned network namespace; loopback only; no external interface',
               'clock_note': 'Host monotonic observations and raw guest outputs are distinct; no mapping asserted.'}
    path = root / 'receipt.json'
    children = []
    boot_start = time.monotonic()
    phase_deadline = boot_start + remaining_boot
    cleanup_error = None
    old_handler = {}
    avd = None

    def save():
        receipt['observed_elapsed_seconds_lower_bound'] = time.monotonic() - boot_start
        tmp = path.with_suffix('.tmp')
        tmp.write_text(json.dumps(receipt, indent=2) + '\n')
        tmp.replace(path)

    def interrupt(sig, _frame):
        raise RuntimeError('Received signal %d' % sig)

    def guard():
        if time.monotonic() >= phase_deadline:
            raise TimeoutError('Current phase deadline reached')
        if allocated(root) > MAX_WRITABLE:
            raise RuntimeError('Owned writable directory exceeds 1 GiB allocated cap')
        if shutil.disk_usage(root).free < 512 * MIB:
            raise RuntimeError('Parent filesystem reached 512MiB reserve')
        observed = memory()
        estimate = sum(observed['stat'][key] for key in ('anon', 'shmem', 'kernel'))
        counts = dict(line.split() for line in observed['events'].splitlines())
        baseline = dict(line.split() for line in receipt['memory_before']['events'].splitlines())
        receipt['memory_guard'] = {'basis': 'anon+shmem+kernel estimate, not exclusive RSS',
            'latest_current_bytes': observed['current'], 'latest_estimate_bytes': estimate,
            'estimate_stop_bytes': 15 * 1024 ** 3, 'cgroup_limit': observed['max'],
            'oom_increase': any(int(counts.get(k, 0)) > int(baseline.get(k, 0))
                                for k in ('oom', 'oom_kill', 'oom_group_kill'))}
        if estimate > 15 * 1024 ** 3 or receipt['memory_guard']['oom_increase']:
            raise RuntimeError('Nonreclaimable estimate exceeds safety bound or new actual OOM event')
        for p, role, _log in children:
            if role in ('emulator', 'adb-server') and p.poll() is not None:
                raise RuntimeError(role + ' exited: ' + str(p.returncode))

    def limits():
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
        resource.setrlimit(resource.RLIMIT_FSIZE, (8 * 1024 ** 3, 8 * 1024 ** 3))

    def start(argv, label):
        log = open(root / (label + '.log'), 'wb')
        p = subprocess.Popen(argv, stdout=log, stderr=subprocess.STDOUT,
                             env=env, start_new_session=True, preexec_fn=limits)
        children.append((p, label, log))
        return p

    def command(argv, label, allow_failure=False, timeout_seconds=None):
        guard()
        r = {'label': label, 'argv': argv, 'state': 'started', 'host_start_ns': time.monotonic_ns()}
        receipt['commands'].append(r)
        save()
        p = start(argv, label)
        deadline = min(phase_deadline, time.monotonic() + timeout_seconds) if timeout_seconds else phase_deadline
        timed_out = False
        while p.poll() is None:
            guard()
            if time.monotonic() >= deadline:
                timed_out = True
                os.killpg(p.pid, signal.SIGKILL)
                p.wait(timeout=2)
                break
            time.sleep(.2)
        r.update(exit=p.returncode, state='timed-out' if timed_out else 'complete',
                 timed_out=timed_out, host_end_ns=time.monotonic_ns())
        save()
        data = (root / (label + '.log')).read_bytes()
        if len(data) > 8 * MIB:
            raise RuntimeError('Command output exceeds 8 MiB')
        if timed_out and not allow_failure:
            raise TimeoutError(label + ' command deadline reached')
        if p.returncode and not allow_failure:
            raise RuntimeError(label + ' failed with ' + str(p.returncode))
        return data.decode(errors='replace').strip()

    try:
        for sig in (signal.SIGTERM, signal.SIGINT):
            old_handler[sig] = signal.signal(sig, interrupt)
        if ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) != 0:
            raise RuntimeError('Cannot enable owned-child subreaper')
        # Confirm isolation, then bring only loopback up for private adb/console.
        if interfaces() != {'lo'}:
            raise RuntimeError('Network namespace has non-loopback interface')
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            req = struct.pack('16sh', b'lo', 1 | 64)
            fcntl.ioctl(s, 0x8914, req)  # SIOCSIFFLAGS, UP|RUNNING in owned namespace.
        receipt['memory_before'] = memory()
        parent_minimum = (512 + 64) * MIB if args.reuse_quarantine else 1536 * MIB
        if shutil.disk_usage(root).free < parent_minimum:
            raise RuntimeError('Owned parent reserve/log admission failed')
        receipt['parent_storage_admission'] = {'minimum_bytes': parent_minimum,
            'scope': 'Parent reserve+logs only for private-volume reuse; private clone/growth charged to shared memory.'}
        if (args.apk is None) != (args.activity is None):
            raise ValueError('APK and exact activity must be supplied together')
        if args.apk:
            receipt['apk'] = apk_check(args.apk, args.apk_sha256)
        state, avds, avd, tmp = root / 'state', root / 'avd', root / 'avd/WalkthuCloud35.avd', root / 'tmp'
        for p in (state, avds, avd, tmp):
            p.mkdir(parents=True, exist_ok=True)
        mount = subprocess.run(['mount', '-t', 'tmpfs', '-o', 'size=8G,mode=0700',
                                'walkthu-owned-avd', str(avds)],
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               timeout=min(20, phase_deadline - time.monotonic()))
        receipt['avd_mount'] = {'argv_scope': str(avds), 'exit': mount.returncode,
            'output': mount.stdout.decode(errors='replace'), 'logical_capacity_bytes': 8 * 1024 ** 3,
            'allocated_monitor_cap_bytes': MAX_WRITABLE,
            'note': 'Namespace-private tmpfs; 6 GiB sparse userdata logical size is not allocated RAM.'}
        if mount.returncode:
            raise RuntimeError('Owned namespace AVD mount failed')
        write_handshake(root / 'namespace-ready.json')
        if args.reuse_quarantine:
            source = args.reuse_quarantine
            if source.is_symlink() or source.absolute() != source.resolve() or not source.is_dir():
                raise ValueError('Exact regular original quarantine directory required')
            # Both mounts affect only this owned private mount namespace. The
            # original stopped state is never made writable or replaced.
            for argv in [['mount', '--bind', str(source), str(source)],
                         ['mount', '-o', 'remount,bind,ro', str(source)]]:
                subprocess.run(argv, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                               timeout=max(.1, min(20, phase_deadline - time.monotonic())))
            if not os.statvfs(source).f_flag & os.ST_RDONLY:
                raise RuntimeError('Original quarantine read-only bind not observed')
            receipt['reused_stopped_state'] = seed_private_volume(source,
                args.reuse_manifest_sha256, avd, phase_deadline, guard)
            receipt['reused_stopped_state']['readonly_source_observed'] = True
            receipt['reused_stopped_state']['runtime_restarted'] = False
            save()
        avd.mkdir(parents=True, exist_ok=True)
        image = SDK / 'system-images/android-35/default/x86_64'
        (avd / 'config.ini').write_text(avd_config(avd, image))
        (avds / 'WalkthuCloud35.ini').write_text('avd.ini.encoding=UTF-8\npath=' + str(avd) + '\ntarget=android-35\n')
        env = os.environ.copy()
        # HOME is deliberately inherited. Android-specific state/key paths are owned.
        env.update(ANDROID_SDK_ROOT=str(SDK), ANDROID_HOME=str(SDK),
                   ANDROID_AVD_HOME=str(avds), ANDROID_USER_HOME=str(state),
                   ANDROID_EMULATOR_HOME=str(state), ANDROID_I_WANT_MY_TCG='yes',
                   ANDROID_ADB_SERVER_PORT='5039', ADB_SERVER_SOCKET='tcp:127.0.0.1:5039',
                   ADB_VENDOR_KEYS=str(state / 'adbkey'), TMPDIR=str(tmp), QT_QPA_PLATFORM='offscreen',
                   LD_LIBRARY_PATH=':'.join(str(SDK / ('emulator/' + x)) for x in
                       ('lib64', 'lib64/qt/lib', 'lib64/gles_swiftshader')))
        adb = [str(SDK / 'platform-tools/adb'), '-P', '5039']
        start([str(SDK / 'platform-tools/adb'), '-L', 'tcp:5039', 'nodaemon', 'server'], 'adb-server')
        emu = emulator_argv(isolated=True)
        receipt['adb_auth'] = 'disabled only inside verified loopback-only network namespace; no customer data'
        receipt['kernel_log'] = 'emulator.log includes -show-kernel stdout; raw guest clocks not mapped to host'
        receipt['emulator_argv'] = emu
        receipt['boot'] = 'started'
        save()
        start(emu, 'emulator')
        n = 0
        diagnostic_due = [300, 900]
        timeout_prepared = False
        while True:
            guard()
            n += 1
            command(adb + ['connect', '127.0.0.1:5555'], 'connect-%d' % n, True, timeout_seconds=30)
            ready = command(adb + ['-s', '127.0.0.1:5555', 'shell', 'getprop', 'sys.boot_completed'],
                            'boot-property-%d' % n, True, timeout_seconds=30)
            if ready == '1':
                break
            if (args.slow_guest_timeout_multiplier is not None and not timeout_prepared
                    and receipt['commands'][-1].get('exit') == 0):
                receipt['slow_guest_timeout'] = {'status': 'started', 'native_qualified': False}
                save()
                prepared = prepare_timeout(command, adb + ['-s', '127.0.0.1:5555'],
                                           args.slow_guest_timeout_multiplier)
                receipt['slow_guest_timeout'] = prepared
                save()
                if prepared['status'] not in ('conditional-override-observed', 'existing-requested-multiplier-observed'):
                    raise RuntimeError('Software guest timeout configuration remains ' + prepared['status'])
                timeout_prepared = True
                continue  # The old boot-property observation predates intentional zygote restart.
            if (diagnostic_due and time.monotonic() - boot_start >= diagnostic_due[0]
                    and receipt['commands'][-1].get('exit') == 0):
                due = diagnostic_due.pop(0)
                receipt.setdefault('framework_diagnostics', []).append({
                    'scheduled_after_host_seconds': due, 'status': 'started',
                    'scope': 'read-only guest state; errors/absence not inferred from timeout'})
                save()
                for label, query in framework_commands():
                    command(adb + ['-s', '127.0.0.1:5555', 'shell'] + query,
                            'diagnostic-%d-%s' % (due, label), True, timeout_seconds=30)
                receipt['framework_diagnostics'][-1]['status'] = 'observed-command-exits-consult-logs'
                save()
            guarded_pause(min(2, max(0, phase_deadline - time.monotonic())), guard)
        receipt['boot'] = 'passed'
        receipt['boot_wall_seconds'] = time.monotonic() - boot_start
        if 'reused_stopped_state' in receipt:
            receipt['reused_stopped_state']['runtime_restarted'] = True
        receipt['smoke'] = 'not-executed' if args.package_install_seconds is not None else 'started'
        if args.package_install_seconds is not None:
            receipt['package_install_phase'] = {'status': 'started',
                'allowance_seconds': args.package_install_seconds,
                'host_start_ns': time.monotonic_ns()}
        phase_deadline = time.monotonic() + (args.package_install_seconds or args.smoke_seconds)
        save()
        device = adb + ['-s', '127.0.0.1:5555']
        for label, cmd in [('guest-abi', ['getprop', 'ro.product.cpu.abilist']),
                           ('guest-api', ['getprop', 'ro.build.version.sdk']),
                           ('guest-uptime', ['cat', '/proc/uptime']),
                           ('wifi-off', ['svc', 'wifi', 'disable'])]:
            command(device + ['shell'] + cmd, label)
        receipt['mobile_data'] = disable_mobile_data(command, device, interfaces())
        save()
        for label, cmd in [('webview', ['dumpsys', 'webviewupdate']),
                           ('renderer', ['dumpsys', 'SurfaceFlinger'])]:
            command(device + ['shell'] + cmd, label)
        if args.apk:
            package = args.activity.split('/')[0]
            if not package or not all(c.isalnum() or c in '._' for c in package):
                raise ValueError('Invalid exact APK package')
            if args.package_install_seconds is not None:
                def package_command(argv, label):
                    text = command(device + ['shell'] + argv, label, allow_failure=True)
                    return {'exit': receipt['commands'][-1]['exit'], 'text': text}
                inspected = inspect_package(package_command, package, args.apk_sha256,
                                            args.allowed_previous_apk_sha256)
                receipt['package_before_install'] = inspected
                save()
                if inspected['install_decision'] == 'unknown':
                    raise RuntimeError('Actual PackageManager service unavailable; no install attempted')
                if inspected['install_decision'] == 'install-existing-pushed-apk':
                    installed = command(device + ['shell', 'pm', 'install', inspected['pushed_apk_path']],
                                        'install-verified-pushed-apk')
                elif inspected['install_decision'] == 'transfer-and-install':
                    installed = command(device + ['install', '--no-streaming', str(args.apk.resolve())],
                                        'install-apk')
                elif inspected['install_decision'] == 'replace-known-previous-apk':
                    installed = command(device + ['install', '-r', '--no-streaming', str(args.apk.resolve())],
                                        'update-exact-previous-apk')
                else:
                    installed = None
                if installed is not None:
                    require_install_success(installed)
                receipt['package_after_install'] = inspect_package(package_command, package, args.apk_sha256)
                if receipt['package_after_install']['install_decision'] != 'skip-install':
                    raise RuntimeError('Installed base APK has not been verified exact')
                receipt['package_install_phase'].update(status='passed', host_end_ns=time.monotonic_ns())
                receipt['smoke'] = 'started'
                save()
                # This is a separately declared phase, never a reset of the
                # original600s failed app attempt or of this package allowance.
                phase_deadline = time.monotonic() + args.smoke_seconds
            else:
                command(device + ['install', '--no-streaming', str(args.apk.resolve())], 'install-apk')
            command(device + ['shell', 'pm', 'grant', package, 'android.permission.CAMERA'], 'grant-camera')
            command(device + ['shell', 'am', 'start', '-S', '-W', '-n', args.activity], 'start-app')
            command(device + ['shell', 'pidof', args.activity.split('/')[0]], 'app-pid')
            def publish_selftest(value):
                receipt['app_selftest'] = value
                save()
            app_result = collect_selftest(command, device, package, publish_selftest,
                                         include_original_flow=args.original_flow_selftest,
                                         include_authored_original_flow=args.authored_original_flow_selftest,
                                         generic_binding=generic_binding)
            command(device + ['logcat', '-d', '-t', '1500'], 'app-logcat')
            receipt['app_smoke'] = 'separate acquired-input and authored-Worker observations; consult per-lane statuses; physical accuracy unknown'
        else:
            receipt['app_smoke'] = 'not-executed; no x86_64 APK supplied'
        receipt['smoke'] = app_result['status'] if args.apk else 'passed'
        receipt['status'] = receipt['smoke']
    except BaseException as exc:
        receipt['status'] = 'failed'
        receipt['error'] = type(exc).__name__ + ': ' + str(exc)
        if receipt.get('package_install_phase', {}).get('status') == 'started':
            receipt['package_install_phase'].update(status='failed',
                host_end_ns=time.monotonic_ns(), failure=receipt['error'])
        if (args.package_install_seconds is not None and receipt['boot'] == 'passed'
                and receipt.get('package_after_install', {}).get('install_decision') != 'skip-install'):
            # This separate, declared failure-only60s interval cannot resume or
            # relabel the failed install. Stop its host client before observing
            # the still-running guest PackageManager/framework state.
            phase_deadline = time.monotonic() + 60
            diagnostics = {'status': 'started', 'failed_install_preserved': True,
                           'client_cleanup': [], 'guest_install_completion': 'unknown'}
            receipt['package_failure_diagnostics'] = diagnostics
            try:
                for child, role, _log in children:
                    if role in ('install-apk', 'install-verified-pushed-apk', 'update-exact-previous-apk'):
                        if child.poll() is None:
                            cleaned = cleanup_owned_group(child)
                            diagnostics['client_cleanup'].append({'role': role, **cleaned})
                            if cleaned['cleanup_failed_or_unknown']:
                                raise RuntimeError('Install-client cleanup failed/unknown')
                save()
                for label, argv in [
                    ('package-service', ['service', 'check', 'package']),
                    ('system-server', ['pidof', 'system_server']),
                    ('package-framework-log', ['logcat', '-d', '-t', '200', '-s',
                        'PackageManager:I', 'PackageInstaller:I', 'installd:I', 'artd:I', 'AndroidRuntime:E']),
                ]:
                    command(device + ['shell'] + argv, 'install-failure-' + label, allow_failure=True)
                diagnostics['status'] = 'observed-command-exits-consult-external-logs'
            except BaseException as diagnostic_failure:
                diagnostics.update(status='failed-or-partial',
                    error_type=type(diagnostic_failure).__name__, error=str(diagnostic_failure))
    finally:
        # All owned process groups receive KILL even if their leaders already exited.
        end = time.monotonic() + 15
        for p, _role, _log in reversed(children):
            try:
                os.killpg(p.pid, signal.SIGTERM)
            except ProcessLookupError:
                pass
        time.sleep(min(1, max(0, end - time.monotonic())))
        for p, _role, log in reversed(children):
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            try:
                p.wait(timeout=max(.01, end - time.monotonic()))
            except subprocess.TimeoutExpired:
                cleanup_error = 'Owned group leader did not exit before cleanup deadline'
            log.close()
        cleanup_error = reap_owned(end) or cleanup_error
        receipt['kernel_observation'] = kernel_summary(root / 'emulator.log')
        receipt['sources_unchanged'] = source_hashes() == receipt['sources_sha256']
        if not receipt['sources_unchanged']:
            receipt['status'] = 'failed'
        for record in receipt['commands']:
            if record['state'] == 'started':
                owned = next((p for p, role, _ in children if role == record['label']), None)
                record.update(state='aborted-during-phase', cleanup_exit=owned.poll() if owned else None)
        receipt['cleanup'] = {'error': cleanup_error,
                              'leaders': [{'pid': p.pid, 'role': role, 'exit': p.poll()}
                                          for p, role, _ in children]}
        if cleanup_error:
            receipt['status'] = 'failed'
        if args.retain_stopped_avd:
            receipt['stopped_avd_retention'] = {'status': 'deferred-to-outer-fd-lease',
                'allocated_limit_bytes': MAX_WRITABLE, 'ram_snapshot': False,
                'boot_or_restore_qualification': 'unknown'}
        receipt['sources_unchanged'] = source_hashes() == receipt['sources_sha256']
        if not receipt['sources_unchanged']:
            receipt['status'] = 'failed'
        receipt['memory_after'] = memory()
        receipt['owned_allocated_bytes'] = allocated(root)
        receipt['log_hashes'] = {p.name: digest(p) for p in root.glob('*.log')}
        save()
        for sig, handler in old_handler.items():
            signal.signal(sig, handler)
        print(json.dumps({'receipt': str(path), 'status': receipt['status'],
                          'post_write_elapsed_lower_bound_seconds': time.monotonic() - boot_start}), flush=True)
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    sys.exit(main())
