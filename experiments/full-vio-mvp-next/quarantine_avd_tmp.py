"""Forensic regular-file quarantine after the last guest process exits.

Unknown links/special members are described, never opened. Nothing here authorizes
restoring or launching any retained file. Raw metadata stays in the owned prefix.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import stat
import time

from namespace_lease import identity

MIB = 1024 ** 2


def namespace_fence(expected):
    if identity() != expected:
        raise ValueError('Quarantine namespace identity mismatch')
    interfaces = {x.split(':', 1)[0].strip()
                  for x in Path('/proc/net/dev').read_text().splitlines() if ':' in x}
    if interfaces != {'lo'}:
        raise ValueError('Quarantine must retain isolated loopback-only network namespace')
    own = os.getpid()
    inaccessible = 0
    for process in Path('/proc').iterdir():
        if not process.name.isdecimal() or int(process.name) == own:
            continue
        try:
            if process.joinpath('ns/mnt').stat().st_ino == expected['mnt']['ino']:
                raise ValueError('Another process still owns this mount namespace')
        except (FileNotFoundError, ProcessLookupError):
            pass
        except PermissionError:
            # Entering the child user namespace does not grant ptrace permission
            # over unrelated host owners (including host PID1). This is forensic
            # quarantine, never a global no-writer or restoration qualification.
            inaccessible += 1
    return {'observable_other_same_mount_processes': 0,
            'inaccessible_process_namespaces': inaccessible,
            'global_writer_absence': 'unknown',
            'owned_guest_cleanup': 'separately required from outer subreaper receipt'}


from forensic_destination import new_tmp_destination

def quarantine(source, destination, expected, deadline, allocated_cap=1024 * MIB):
    source, destination = Path(source), new_tmp_destination(destination)
    fence = namespace_fence(expected)
    if not 1 <= allocated_cap <= 1024 * MIB:
        raise ValueError('Invalid allocated limit')
    if source.is_symlink() or not source.is_dir() or destination.exists():
        raise ValueError('Regular owned source and fresh quarantine required')
    destination.mkdir(mode=0o700)
    result = {'schema': 'walkthu-stopped-avd-quarantine/v1', 'status': 'pending',
              'restoration_ready': False, 'ram_snapshot': False,
              'actual_uid': os.getuid(), 'actual_euid': os.geteuid(),
              'process_observation': fence,
              'namespace_identity': expected, 'inventory_complete': False,
              'members': [], 'copied_regular_files': [], 'untrusted_members': [],
              'allocated_cap_bytes': allocated_cap, 'allocated_bytes': 0}
    manifest = destination / 'quarantine.json'
    cgroup = Path('/sys/fs/cgroup')
    oom_before = dict(x.split() for x in (cgroup / 'memory.events').read_text().splitlines())

    def save():
        temporary = manifest.with_suffix('.tmp')
        temporary.write_text(json.dumps(result, indent=2) + '\n')
        temporary.replace(manifest)

    def check():
        if time.monotonic() >= deadline:
            raise TimeoutError('Quarantine deadline')
        available = os.statvfs(destination)
        if available.f_bavail * available.f_frsize < 512 * MIB:
            raise ValueError('NEW-tmp-forensic-copy-reached512MiB-floor')
        workspace_space = os.statvfs('/workspace')
        if workspace_space.f_bavail * workspace_space.f_frsize < 128 * MIB:
            raise ValueError('workspace128MiB-floor-during-tmp-forensic-copy')
        # Include the inventory, partial files and directory allocation, not just
        # completed copied data. This is a whole-quarantine allocation bound.
        allocated = destination.stat().st_blocks * 512 + sum(
            p.lstat().st_blocks * 512 for p in destination.rglob('*'))
        if allocated > allocated_cap:
            raise ValueError('Quarantine allocation exceeded limit')
        memory = dict((k, int(v)) for k, v in
                      (x.split() for x in (cgroup / 'memory.stat').read_text().splitlines()))
        events = dict(x.split() for x in (cgroup / 'memory.events').read_text().splitlines())
        estimate = sum(memory[k] for k in ('anon', 'shmem', 'kernel'))
        result['last_resource_observation'] = {'conservative_bytes': estimate,
            'scope': 'shared anon+shmem+kernel estimate, not a quota or exclusive RSS'}
        if estimate > 15 * 1024 ** 3 or any(int(events[k]) > int(oom_before[k])
                for k in ('oom', 'oom_kill', 'oom_group_kill')):
            raise ValueError('Quarantine shared memory/OOM guard')

    def inspect(directory, depth=0):
        check()
        if depth > 8:
            raise ValueError('Quarantine depth limit')
        for member in sorted(directory.iterdir()):
            check()
            if len(result['members']) >= 256:
                raise ValueError('Quarantine member limit')
            s = member.lstat()
            kind = ('regular' if stat.S_ISREG(s.st_mode) else 'directory' if stat.S_ISDIR(s.st_mode)
                    else 'symlink' if stat.S_ISLNK(s.st_mode) else 'special')
            record = {'name': member.relative_to(source).as_posix(), 'kind': kind,
                      'mode': stat.S_IFMT(s.st_mode), 'bytes': s.st_size,
                      'allocated_bytes': s.st_blocks * 512,
                      'dev': s.st_dev, 'ino': s.st_ino, 'mtime_ns': s.st_mtime_ns}
            if kind == 'symlink':
                record['link_text_sha256'] = hashlib.sha256(os.fsencode(os.readlink(member))).hexdigest()
            result['members'].append(record)
            save()  # Record exact member/type BEFORE any validation rejection or copy.
            if kind == 'directory':
                inspect(member, depth + 1)
            elif kind != 'regular':
                result['untrusted_members'].append(record['name'])

    save()
    try:
        inspect(source)
        result['inventory_complete'] = True
        save()
        regular = [x for x in result['members'] if x['kind'] == 'regular']
        if (sum(x['allocated_bytes'] for x in regular) > allocated_cap
                or sum(x['bytes'] for x in regular) > 16 * 1024 * MIB):
            raise ValueError('Quarantine file-byte limit')
        available = os.statvfs(destination)
        # A complete observed inventory precedes this storage rejection. Avoid
        # filling the parent with a predictably incomplete second disk copy;
        # the outer finite FD lease still owns the private source afterwards.
        estimated_copy = sum(x['allocated_bytes'] for x in regular) + MIB
        if available.f_bavail * available.f_frsize < estimated_copy + 512 * MIB:
            result['copy_storage_admission'] = {'status': 'insufficient-parent-space',
                'estimated_copy_allocated_bytes': estimated_copy,
                'parent_free_bytes': available.f_bavail * available.f_frsize,
                'required_reserve_bytes': 512 * MIB}
            save()
            raise ValueError('Complete inventory retained; full quarantine copy plus reserve does not fit')
        if not any(x['name'].startswith('userdata') and x['name'].endswith(('.img', '.qcow2'))
                   for x in regular):
            raise ValueError('No top-level userdata disk image')
        for entry in regular:
            check()
            namespace_fence(expected)
            relative = Path(entry['name'])
            parent_fd = os.open(source, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            try:
                for part in relative.parts[:-1]:
                    next_fd = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW,
                                      dir_fd=parent_fd)
                    os.close(parent_fd)
                    parent_fd = next_fd
                fd = os.open(relative.name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=parent_fd)
            finally:
                os.close(parent_fd)
            target = destination / 'files' / relative
            target.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
            digest = hashlib.sha256()
            with os.fdopen(fd, 'rb') as src, target.open('xb') as dst:
                before = os.fstat(src.fileno())
                if (not stat.S_ISREG(before.st_mode) or
                    (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) !=
                    (entry['dev'], entry['ino'], entry['bytes'], entry['mtime_ns'])):
                    raise ValueError('Source member changed before copy')
                while True:
                    check()
                    block = src.read(MIB)
                    if not block:
                        break
                    digest.update(block)
                    if block == bytes(len(block)):
                        dst.seek(len(block), os.SEEK_CUR)
                    else:
                        # Preserve sparse page granularity: one nonzero byte in
                        # a MiB must not allocate an entire MiB in quarantine.
                        for offset in range(0, len(block), 4096):
                            page = block[offset:offset + 4096]
                            if page == bytes(len(page)):
                                dst.seek(len(page), os.SEEK_CUR)
                            else:
                                dst.write(page)
                    if dst.tell() > entry['bytes']:
                        raise ValueError('Source grew during copy')
                dst.truncate(before.st_size)
                after = os.fstat(src.fileno())
                if (after.st_size, after.st_mtime_ns) != (before.st_size, before.st_mtime_ns):
                    raise ValueError('Source changed during copy')
            copied_hash = hashlib.sha256()
            with target.open('rb') as verify:
                while True:
                    check()
                    block = verify.read(MIB)
                    if not block:
                        break
                    copied_hash.update(block)
            if copied_hash.digest() != digest.digest():
                raise ValueError('Quarantine verification mismatch')
            result['allocated_bytes'] = destination.stat().st_blocks * 512 + sum(
                p.lstat().st_blocks * 512 for p in destination.rglob('*'))
            if result['allocated_bytes'] > allocated_cap:
                raise ValueError('Copied allocation exceeded limit')
            result['copied_regular_files'].append({'name': entry['name'], 'bytes': entry['bytes'],
                'sha256': copied_hash.hexdigest(), 'allocated_bytes': target.stat().st_blocks * 512})
            save()
        result['status'] = 'files-quarantined-unqualified'
        namespace_fence(expected)
        save()
        return result
    except BaseException as failure:
        result.update(status='failed-partial-quarantine', error_type=type(failure).__name__,
                      error=str(failure))
        save()
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--owned-run-root', type=Path, required=True)
    parser.add_argument('--forensic-destination', type=Path, required=True)
    parser.add_argument('--expected-namespaces', required=True)
    parser.add_argument('--seconds', type=float, default=120)
    parser.add_argument('--allocated-cap', type=int, default=1024 * MIB)
    args = parser.parse_args()
    if not 0 < args.seconds <= 120:
        raise ValueError('Invalid quarantine allowance')
    root = args.owned_run_root
    if root.is_symlink() or not root.is_dir():
        raise ValueError('Owned run root required')
    result = quarantine(root / 'avd/WalkthuCloud35.avd', args.forensic_destination,
                        json.loads(args.expected_namespaces), time.monotonic() + args.seconds,
                        args.allocated_cap)
    print(json.dumps({'status': result['status'], 'restoration_ready': False,
                      'copied_regular_files': len(result['copied_regular_files'])}), flush=True)
