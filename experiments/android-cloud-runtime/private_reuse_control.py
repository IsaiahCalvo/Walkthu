"""Real small namespace/RO-bind/sparse-seed control; never starts Android."""
import argparse
import errno
import hashlib
import json
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time

from reuse_avd import seed_private_volume


def inside(args):
    end = time.monotonic() + 50
    ids = {kind: Path('/proc/self/ns', kind).stat().st_ino for kind in ('user', 'mnt', 'net')}
    if ids == json.loads(args.parent_identity) or any(
            ids[kind] == json.loads(args.parent_identity)[kind] for kind in ids):
        raise ValueError('Actual new user/mount/network namespace required')
    interfaces = {line.split(':', 1)[0].strip() for line in
                  Path('/proc/net/dev').read_text().splitlines() if ':' in line}
    if interfaces != {'lo'}:
        raise ValueError('Actual loopback-only namespace required')
    source = args.source
    volume = source.parent / 'private-volume-control'
    volume.mkdir()
    for argv in [
        ['mount', '-t', 'tmpfs', '-o', 'size=8G,mode=0700', 'walkthu-tiny-reuse-control', str(volume)],
        ['mount', '--bind', str(source), str(source)],
        ['mount', '-o', 'remount,bind,ro', str(source)],
    ]:
        subprocess.run(argv, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                       timeout=max(.1, end - time.monotonic()))
    readonly_observed = False
    try:
        (source / 'must-not-be-created').write_text('authored control')
    except OSError as exc:
        readonly_observed = exc.errno == errno.EROFS
    if not readonly_observed:
        raise ValueError('Actual read-only source bind not established')
    result = seed_private_volume(source, args.sha256, volume / 'seeded', end)
    used = sum(x.lstat().st_blocks * 512 for x in volume.rglob('*'))
    if used > 16 * 1024 ** 2:
        raise ValueError('Tiny control allocated-byte cap')
    print(json.dumps({'status': 'passed-private-fixture-only', 'namespace_identity': ids,
        'readonly_bind_observed': readonly_observed, 'source_copy': result,
        'logical_mount_bytes': os.statvfs(volume).f_blocks * os.statvfs(volume).f_frsize,
        'actual_file_allocated_bytes': used, 'no_emulator_started': True}), flush=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--inside', action='store_true')
    parser.add_argument('--source', type=Path)
    parser.add_argument('--sha256')
    parser.add_argument('--parent-identity')
    parser.add_argument('--output', type=Path)
    args = parser.parse_args()
    if args.inside:
        inside(args)
        return
    if args.output is None or args.output.exists():
        raise ValueError('Fresh external receipt required')
    # Reuse the explicitly authored parser fixture. Its headers are NOT a valid
    # Android image, and no QEMU/check/boot claim follows from this control.
    from test_reuse_avd import ReuseControls
    fixture = ReuseControls()
    fixture.setUp()
    start = time.monotonic()
    p = None
    receipt = {'status': 'pending', 'no_emulator_started': True}
    sources = [Path(__file__), Path(__file__).with_name('reuse_avd.py'),
               Path(__file__).with_name('test_reuse_avd.py')]
    hashes = lambda: {x.name: hashlib.sha256(x.read_bytes()).hexdigest() for x in sources}
    receipt['sources_before'] = hashes()
    try:
        parent = {kind: Path('/proc/self/ns', kind).stat().st_ino for kind in ('user', 'mnt', 'net')}
        argv = ['unshare', '--user', '--map-root-user', '--mount', '--net', '--',
                sys.executable, str(Path(__file__).resolve()), '--inside', '--source', str(fixture.root),
                '--sha256', fixture.sha, '--parent-identity', json.dumps(parent)]
        p = subprocess.Popen(argv, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             start_new_session=True, env={**os.environ, 'PYTHONDONTWRITEBYTECODE': '1'})
        stdout, stderr = p.communicate(timeout=55)
        receipt.update(exit=p.returncode, child_stderr=stderr.decode(errors='replace')[:2048])
        if p.returncode:
            raise RuntimeError('Real private-volume control child failed')
        receipt['actual'] = json.loads(stdout)
        # The read-only bind must not make the host's source path read-only.
        # Touch only this authored fixture, then remove it before body audit.
        probe = fixture.root / 'parent-write-after-child-exit'
        probe.write_text('authored parent mount-isolation probe')
        probe.unlink()
        receipt['parent_source_writable_after_namespace_exit'] = True
        # Observe source manifest/body equality again in the unchanged parent
        # namespace, after the child mount namespace has actually exited.
        receipt['source_after_child_exit'] = fixture.audit()['status']
        receipt['status'] = 'passed'
    except BaseException as exc:
        receipt.update(status='failed', error_type=type(exc).__name__, error=str(exc))
        raise
    finally:
        if p is not None:
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            try:
                p.wait(timeout=5)
                receipt['child_terminal_exit'] = p.returncode
                try:
                    os.killpg(p.pid, 0)
                    receipt['group_absent'] = False
                except ProcessLookupError:
                    receipt['group_absent'] = True
            except BaseException as exc:
                receipt.update(status='failed', cleanup_error=type(exc).__name__)
        receipt['sources_after'] = hashes()
        if receipt['sources_after'] != receipt['sources_before'] or receipt.get('group_absent') is not True:
            receipt['status'] = 'failed'
        receipt['elapsed_seconds_lower_bound'] = time.monotonic() - start
        args.output.write_text(json.dumps(receipt, indent=2, sort_keys=True) + '\n')
        fixture.doCleanups()
    if receipt['status'] != 'passed':
        raise RuntimeError('Private-volume control final integrity failed')


if __name__ == '__main__':
    main()
