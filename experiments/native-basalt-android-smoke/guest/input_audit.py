#!/usr/bin/env python3
"""MIT. Child-free read-only input audit; NEVER exec runtime, copy or start Android.

Two separately admitted modes: disks hashes the six original disk files and
counts nonzero4KiB pages; sdk verifies the full registered SDK/tool/source closure.
Sparse counts forecast bytes, not an observed destination allocation or capacity.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import stat
import time

DISKS = ('cache.img', 'cache.img.qcow2', 'encryptionkey.img',
         'encryptionkey.img.qcow2', 'userdata-qemu.img', 'userdata-qemu.img.qcow2')
PAGE = 4096
MIB = 1024 ** 2


def stamp(s):
    return [s.st_dev, s.st_ino, s.st_mode, s.st_nlink, s.st_size,
            s.st_mtime_ns, s.st_ctime_ns, s.st_blocks]


def regular(path):
    path = Path(path)
    if path.absolute() != path.resolve() or not stat.S_ISREG(path.lstat().st_mode):
        raise ValueError('canonical-regular-input-required')
    return path


def read_checked(path, expected, maximum=2 * MIB):
    path = regular(path)
    with path.open('rb') as source:
        before = stamp(os.fstat(source.fileno()))
        raw = source.read(maximum + 1)
        after = stamp(os.fstat(source.fileno()))
    if (len(raw) > maximum or hashlib.sha256(raw).hexdigest() != expected
            or before != after or after != stamp(path.stat())):
        raise ValueError('small-input-mismatch-or-changed')
    return raw


def inspect_file(path, expected, expected_bytes, guard, sparse=False):
    path = regular(path)
    digest = hashlib.sha256()
    count = nonzero = pages = 0
    with path.open('rb') as source:
        before = stamp(os.fstat(source.fileno()))
        while True:
            guard()
            body = source.read(MIB)
            if not body:
                break
            count += len(body)
            if expected_bytes is not None and count > expected_bytes:
                raise ValueError('input-size-exceeded')
            digest.update(body)
            if sparse:
                for offset in range(0, len(body), PAGE):
                    part = body[offset:offset + PAGE]
                    pages += 1
                    if part != bytes(len(part)):
                        nonzero += 1
        after = stamp(os.fstat(source.fileno()))
    if (digest.hexdigest() != expected or count != before[4]
            or expected_bytes is not None and count != expected_bytes
            or before != after or after != stamp(path.stat())):
        raise ValueError('body-identity-or-source-stamp-mismatch')
    result = {'path': str(path), 'sha256': digest.hexdigest(), 'bytes_read': count,
              'stamp_before_after': before, 'source_allocated_bytes': before[-1] * 512}
    if sparse:
        result.update(nonzero_4KiB_pages=nonzero, scanned_4KiB_pages=pages,
                      nonzero_4KiB_rounded_bytes=nonzero * PAGE)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--draft', type=Path, required=True)
    parser.add_argument('--draft-sha256', required=True)
    parser.add_argument('--mode', choices=('disks', 'sdk'), required=True)
    parser.add_argument('--cpu', type=int, required=True)
    parser.add_argument('--seconds', type=int, choices=range(1, 91), required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    os.sched_setaffinity(0, {args.cpu})
    resource.setrlimit(resource.RLIMIT_AS, (256 * MIB, 256 * MIB))
    started = time.monotonic()
    deadline = started + args.seconds
    baseline = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    receipt = {'schema': 'walkthu-native-smoke-read-only-input-audit/v1',
               'status': 'pending', 'mode': args.mode, 'cpu': args.cpu,
               'seconds_cap': args.seconds, 'virtual_memory_cap_bytes': 256 * MIB,
               'draft_sha256': args.draft_sha256, 'files': [],
               'children_launched': 0, 'disk_copy_or_Android_executed': False,
               'new_destination_allocation_observed': False}
    # Only NEW small output is written; no source file is ever opened writable.
    output = args.output.absolute()
    if output != output.resolve() or output.exists():
        raise ValueError('fresh-canonical-output-required')
    output.parent.mkdir(parents=True, exist_ok=True)

    def guard():
        if time.monotonic() >= deadline:
            raise TimeoutError('bounded-read-deadline')
        events = dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        if any(int(events[k]) != int(baseline[k]) for k in ('oom', 'oom_kill', 'oom_group_kill')):
            raise RuntimeError('OOM-counter-changed')
        memory = dict((k, int(v)) for k, v in (line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()))
        if sum(memory[k] for k in ('anon', 'shmem', 'kernel')) >= 15 * 1024 ** 3:
            raise RuntimeError('shared15GiB-stop')

    try:
        draft_raw = read_checked(args.draft, args.draft_sha256)
        plan = json.loads(draft_raw)['admission_plan']
        if args.mode == 'disks':
            reuse = plan['reuse_checkpoint']
            manifest_path = Path(reuse['manifest_path'])
            manifest_raw = read_checked(manifest_path, reuse['manifest_sha256'])
            manifest = json.loads(manifest_raw)
            if (manifest['schema'] != 'walkthu-stopped-avd-quarantine/v1'
                    or manifest['status'] != 'files-quarantined-unqualified'
                    or manifest['inventory_complete'] is not True
                    or manifest['untrusted_members'] != []):
                raise ValueError('exact-unqualified-quarantine-required')
            records = {entry['name']: entry for entry in manifest['copied_regular_files']}
            for name in DISKS:
                entry = records[name]
                receipt['files'].append(inspect_file(manifest_path.parent / 'files' / name,
                    entry['sha256'], entry['bytes'], guard, True))
            read_checked(manifest_path, reuse['manifest_sha256'])
            receipt['nonzero_4KiB_copy_forecast_bytes'] = sum(f['nonzero_4KiB_rounded_bytes'] for f in receipt['files'])
            receipt['forecast_metadata_margin_bytes'] = 4 * MIB
            receipt['growth_reserve_bytes'] = 256 * MIB
            receipt['workspace_floor_bytes'] = 128 * MIB
            receipt['workspace_forecast_required_bytes'] = receipt['nonzero_4KiB_copy_forecast_bytes'] + 388 * MIB
            receipt['sparse_forecast_scope'] = 'same existing4KiB-zero-skip algorithm; no destination allocation or guaranteed future growth'
        else:
            sdkroot = Path('/tmp/walkthu-android-cloud-runtime')
            registered = {entry['path']: entry for entry in plan['sdk_files']}
            observed = set()
            for path in (sdkroot / 'sdk').rglob('*'):
                guard()
                if path.is_symlink() or not (path.is_file() or path.is_dir()):
                    raise ValueError('SDK-link-or-special-file')
                if path.is_file():
                    observed.add(path.relative_to(sdkroot).as_posix())
            if observed != set(registered):
                raise ValueError('SDK-closure-mismatch')
            for name, entry in registered.items():
                if not name.startswith('sdk/') or '..' in Path(name).parts:
                    raise ValueError('unsafe-SDK-name')
                receipt['files'].append(inspect_file(sdkroot / name, entry['sha256'], entry['bytes'], guard))
            for name, expected in plan['tools_sha256'].items():
                receipt['files'].append(inspect_file(Path(name), expected, None, guard))
            for name, expected in plan['source_files_sha256'].items():
                if Path(name).name != name:
                    raise ValueError('source-sibling-required')
                receipt['files'].append(inspect_file(Path(plan['source_directory']) / name, expected, None, guard))
            apk = plan['apk']
            receipt['files'].append(inspect_file(Path(apk['path']), apk['sha256'], apk['bytes'], guard))
            reuse = plan['reuse_checkpoint']
            read_checked(Path(reuse['manifest_path']), reuse['manifest_sha256'])
        read_checked(args.draft, args.draft_sha256)
        guard()
        receipt['status'] = 'passed-read-only-input-checks-no-execution'
    except BaseException as error:
        receipt.update(status='failed', error_type=type(error).__name__, error=str(error))
        raise
    finally:
        receipt.update(elapsed_s_lower_bound=time.monotonic() - started,
                       verified_body_bytes=sum(f['bytes_read'] for f in receipt['files']),
                       read_accounting_scope='completed verified bodies only; metadata rereads additional; failed partial reads unknown',
                       events_before=baseline,
                       events_after=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines()),
                       workspace_available_bytes=os.statvfs('/workspace').f_bavail * os.statvfs('/workspace').f_frsize,
                       tmp_available_bytes=os.statvfs('/tmp').f_bavail * os.statvfs('/tmp').f_frsize)
        with output.open('x') as destination:
            destination.write(json.dumps(receipt, sort_keys=True, indent=2) + '\n')
    print(json.dumps({'status': receipt['status'], 'files': len(receipt['files']),
                      'verified_body_bytes': receipt['verified_body_bytes']}))


if __name__ == '__main__':
    main()
