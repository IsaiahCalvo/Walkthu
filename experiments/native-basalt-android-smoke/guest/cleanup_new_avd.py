#!/usr/bin/env python3
"""MIT. Normal cleanup ONLY of a completed new workspace AVD, retaining raw logs.

Source prepared, unexecuted. No removal occurs until exact run receipts, source
identity, owned group absence and required external raw retention are established.
All metadata is hashed from the same bytes parsed. Unknown evidence preserves disks.
"""
import argparse
import hashlib
import json
import os
import pathlib
import signal
import stat
import time


def load_exact(path, expected):
    body = path.read_bytes()
    if len(body) > 4 * 1024 ** 2 or hashlib.sha256(body).hexdigest() != expected:
        raise ValueError('exact-bounded-completion-metadata-required')
    return json.loads(body), body


def group_absent(pid):
    if type(pid) is not int or pid <= 1:
        raise ValueError('owned-positive-process-group-required')
    try:
        os.killpg(pid, 0)
        return False
    except ProcessLookupError:
        return True


def old_process_absent(identity):
    pid, ticks = identity.get('pid'), identity.get('start_ticks')
    if type(pid) is not int or pid <= 1 or not isinstance(ticks, str) or not ticks.isascii() or not ticks.isdecimal():
        raise ValueError('exact-recorded-process-start-identity-required')
    try:
        raw = (pathlib.Path('/proc') / str(pid) / 'stat').read_text()
    except FileNotFoundError:
        return True
    return raw[raw.rfind(')') + 2:].split()[19] != ticks


def stamp(value):
    return value.st_dev, value.st_ino, value.st_size, value.st_mtime_ns, value.st_ctime_ns


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['run-root', 'outer-sha256', 'receipt-sha256', 'expected-run-id', 'output']:
        parser.add_argument('--' + name, required=True)
    parser.add_argument('--seconds', type=int, default=30)
    args = parser.parse_args()
    if not 1 <= args.seconds <= 120:
        raise ValueError('finite-root-declared-cleanup-cap')
    started = time.monotonic()
    deadline = started + args.seconds
    def guard():
        if time.monotonic() >= deadline:
            raise TimeoutError('owned-cleanup-whole-cap')
    def interrupted(*_):
        raise RuntimeError('owned-cleanup-interrupted')
    for sig in [signal.SIGTERM, signal.SIGINT]: signal.signal(sig, interrupted)
    root = pathlib.Path(args.run_root).absolute()
    if root != root.resolve() or root.name != args.expected_run_id:
        raise ValueError('canonical-exact-new-run-required')
    if not str(root.parent).startswith('/workspace/scratch/native-basalt-android-smoke-guest-'):
        raise ValueError('owned-new-workspace-prefix-required')
    outer, outer_bytes = load_exact(root / 'outer.json', args.outer_sha256)
    receipt, receipt_bytes = load_exact(root / 'receipt.json', args.receipt_sha256)
    identity = outer['new_workspace_identity']
    current = root.stat()
    if (identity.get('run_root') != str(root) or identity.get('run_id') != args.expected_run_id
            or identity.get('device') != current.st_dev or identity.get('inode') != current.st_ino
            or identity.get('owner_uid') != os.getuid() or current.st_uid != os.getuid()
            or identity.get('cleanup_relative_path') != 'avd'
            or identity.get('method') != 'NEW-workspace-independent-six-file-sparse-copy'):
        raise ValueError('recorded-new-root-ownership-mismatch')
    if (outer.get('status') not in ['passed', 'failed'] or receipt.get('status') not in ['passed', 'failed']
            or outer.get('sources_unchanged') is not True or receipt.get('sources_unchanged') is not True
            or outer.get('adopted_cleanup_error') is not None or receipt.get('cleanup', {}).get('error') is not None
            or outer.get('inner_group_cleanup', {}).get('cleanup_failed_or_unknown') is not False
            or receipt.get('original_source_post_guest', {}).get('status') != 'forensic-files-and-peer-chain-verified'):
        raise ValueError('completed-source-and-process-cleanup-evidence-required')
    leaders = receipt['cleanup']['leaders']
    inner = outer.get('inner_runtime_process_group', {})
    if (inner.get('PID_namespace') != 'same-host-PID-namespace-user-mount-net-only'
            or inner.get('process_group') != inner.get('pid')
            or not old_process_absent(inner) or not group_absent(inner['process_group'])
            or not old_process_absent(outer.get('outer_runtime_process', {}))):
        raise ValueError('exact-outer-and-inner-runtime-absence-required')
    if any(type(p.get('exit')) is not int or not group_absent(p['pid']) for p in leaders):
        raise ValueError('all-owned-process-groups-must-be-absent')
    retained = {}
    def body_hash(path):
        h = hashlib.sha256()
        with path.open('rb') as stream:
            before = os.fstat(stream.fileno())
            while True:
                guard()
                block = stream.read(1024 ** 2)
                if not block: break
                h.update(block)
            if stamp(os.fstat(stream.fileno())) != stamp(before):
                raise ValueError('file-changed-during-retention-inventory')
        return h.hexdigest()
    for name, expected in receipt.get('log_hashes', {}).items():
        if pathlib.PurePosixPath(name).name != name:
            raise ValueError('safe-retained-log-name')
        path = root / name
        if path.is_symlink() or not path.is_file() or body_hash(path) != expected:
            raise ValueError('retained-log-digest-mismatch')
        retained[name] = {'sha256': expected, 'bytes': path.stat().st_size}
    raw = receipt.get('raw_retention', {})
    if raw.get('new_disk_cleanup_eligible') is not True:
        raise ValueError('raw-retention-incomplete-preserve-new-disks')
    if raw.get('status') == 'saved-exact-private-journal':
        journal = retained.get('native-private-journal.log')
        if (journal is None or journal['sha256'] != raw.get('host_sha256')
                or journal['bytes'] != raw.get('observed_bytes') or raw.get('guest_hash_verified') is not True):
            raise ValueError('exact-journal-external-retention-required')
        logcat = raw.get('logcat', {})
        saved_logcat = retained.get('native-private-logcat.log')
        if (logcat.get('status') != 'saved-exact-bounded-logcat' or logcat.get('exit') != 0
                or saved_logcat is None or saved_logcat['sha256'] != logcat.get('sha256')
                or saved_logcat['bytes'] != logcat.get('bytes') or saved_logcat['bytes'] <= 0):
            raise ValueError('independent-bounded-logcat-retention-required')
    elif raw.get('status') != 'instrumentation-not-attempted':
        raise ValueError('unknown-retention-state')
    avd = root / 'avd'
    if avd.is_symlink() or not avd.is_dir() or receipt.get('avd_storage', {}).get('path') != str(avd):
        raise ValueError('only-owned-recorded-AVD-subdirectory')
    files = []
    directories = []
    for path in avd.rglob('*'):
        guard()
        value = path.lstat()
        relative = path.relative_to(root).as_posix()
        if value.st_dev != current.st_dev or value.st_uid != os.getuid():
            raise ValueError('foreign-filesystem-or-owner-in-new-AVD')
        if stat.S_ISREG(value.st_mode) and value.st_nlink == 1:
            files.append({'path': relative, 'sha256': body_hash(path), 'bytes': value.st_size,
                          'allocated_bytes': value.st_blocks * 512, 'stamp': list(stamp(value))})
        elif stat.S_ISDIR(value.st_mode):
            directories.append(relative)
        else:
            raise ValueError('symlink-special-or-hardlink-preserve-new-AVD')
    output = pathlib.Path(args.output).absolute()
    if output != output.resolve() or output.parent != root or output.exists() or output.is_relative_to(avd):
        raise ValueError('fresh-sibling-cleanup-proof-required')
    inventory = {'schema': 'walkthu-new-workspace-AVD-cleanup/v1', 'status': 'inventoried-not-yet-removed',
                 'run_id': args.expected_run_id, 'root_identity': identity, 'outer_sha256': args.outer_sha256,
                 'receipt_sha256': args.receipt_sha256, 'retained': retained, 'only_deletion_root': 'avd',
                 'files': files, 'directories': directories, 'removed': [],
                 'existing_SDK_AVD_quarantine_cache_or_raw_source_in_scope': False,
                 'foreign_process_FD_visibility': 'not-claimed; exact-owned-groups-absent-and-new0700-root-scope',
                 'raw_contents_in_receipt': False}
    with output.open('x') as stream: stream.write(json.dumps(inventory, sort_keys=True, indent=2) + '\n')
    try:
        # Recheck source metadata and retained raw logs immediately before any unlink.
        if (root / 'outer.json').read_bytes() != outer_bytes or (root / 'receipt.json').read_bytes() != receipt_bytes:
            raise ValueError('completion-metadata-changed')
        if any(not group_absent(p['pid']) for p in leaders):
            raise ValueError('owned-group-reappeared')
        if (not old_process_absent(inner) or not group_absent(inner['process_group'])
                or not old_process_absent(outer['outer_runtime_process'])):
            raise ValueError('outer-or-inner-runtime-reappeared')
        for item in files:
            guard()
            path = root / item['path']
            if list(stamp(path.lstat())) != item['stamp'] or path.is_symlink():
                raise ValueError('new-AVD-file-identity-changed')
        for item in files:
            guard()
            path = root / item['path']
            if list(stamp(path.lstat())) != item['stamp'] or path.is_symlink():
                raise ValueError('new-AVD-file-identity-changed-before-unlink')
            path.unlink()
            inventory['removed'].append(item['path'])
        for name in sorted(directories, key=lambda p: p.count('/'), reverse=True): (root / name).rmdir()
        avd.rmdir()
        inventory['status'] = 'removed-only-owned-new-AVD-retained-raw-logs'
    except BaseException as error:
        inventory.update(status='failed-or-partial-new-only-cleanup', failure_class=type(error).__name__)
    inventory['elapsed_s_lower_bound'] = time.monotonic() - started
    output.write_text(json.dumps(inventory, sort_keys=True, indent=2) + '\n')
    guard()
    print(json.dumps({'status': inventory['status'], 'removed_files': len(inventory['removed']),
                      'retained_logs': len(retained), 'actual_exit0_required': True}))
    return 0 if inventory['status'] == 'removed-only-owned-new-AVD-retained-raw-logs' else 1


if __name__ == '__main__':
    raise SystemExit(main())
