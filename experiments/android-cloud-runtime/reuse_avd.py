"""Verify and clone a quarantined stopped AVD without launching Android.

QCOW2 structure/hash checks are not an ext4, Android boot or application result.
The original forensic copy is never opened for writing. Reuse needs its own
runtime admission; this utility never sets restoration_ready to true.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import struct
import time

MIB = 1024 ** 2
PAIRS = (('userdata-qemu.img.qcow2', 'userdata-qemu.img'),
         ('encryptionkey.img.qcow2', 'encryptionkey.img'),
         ('cache.img.qcow2', 'cache.img'))
DISKS = tuple(name for pair in PAIRS for name in pair)


def relative_name(value):
    if not isinstance(value, str) or not value or len(value) > 512 or '\\' in value:
        raise ValueError('Invalid bounded member name')
    p = PurePosixPath(value)
    if p.is_absolute() or any(x in ('', '.', '..') for x in value.split('/')):
        raise ValueError('Member must be a canonical relative path')
    return p


def open_regular(root, name):
    parts = relative_name(name).parts
    parent = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for part in parts[:-1]:
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW,
                            dir_fd=parent)
            os.close(parent)
            parent = child
        fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW, dir_fd=parent)
    finally:
        os.close(parent)
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        os.close(fd)
        raise ValueError('Expected regular file')
    return os.fdopen(fd, 'rb')


def stamp(s):
    return (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns, s.st_ctime_ns)


def body_hash(root, name, deadline, guard=None):
    with open_regular(root, name) as f:
        before = os.fstat(f.fileno())
        h = hashlib.sha256()
        while True:
            if guard is not None:
                guard()
            if time.monotonic() >= deadline:
                raise TimeoutError('Stopped image verification deadline')
            b = f.read(MIB)
            if not b:
                break
            h.update(b)
        if stamp(os.fstat(f.fileno())) != stamp(before):
            raise ValueError('Image changed while reading')
        return h.hexdigest(), before


def image_header(root, name):
    with open_regular(root, name) as f:
        size = os.fstat(f.fileno()).st_size
        b = f.read(104)
        if b[:4] != b'QFI\xfb':
            return {'format': 'raw', 'virtual_bytes': size, 'backing': None}
        if len(b) < 72:
            raise ValueError('Truncated QCOW2 header')
        version = struct.unpack_from('>I', b, 4)[0]
        offset, length, cluster_bits, virtual = struct.unpack_from('>QIIQ', b, 8)
        encryption = struct.unpack_from('>I', b, 32)[0]
        snapshots = struct.unpack_from('>I', b, 60)[0]
        if version not in (2, 3) or not 9 <= cluster_bits <= 21 or not 0 < virtual <= 16 * 1024 ** 3:
            raise ValueError('Unsupported QCOW2 version/size/cluster geometry')
        if encryption or snapshots:
            raise ValueError('Unsupported QCOW2 encryption/snapshots')
        if version == 3:
            if len(b) < 104 or struct.unpack_from('>I', b, 100)[0] < 104:
                raise ValueError('Truncated QCOW2 v3 header')
            # Includes dirty/corrupt/external-data/compression/extended-L2 bits.
            if struct.unpack_from('>Q', b, 72)[0] != 0:
                raise ValueError('Unsupported/dirty/corrupt QCOW2 feature')
        backing = None
        if bool(offset) != bool(length) or length > 512 or offset + length > size:
            raise ValueError('Invalid QCOW2 backing range')
        if length:
            if offset < (104 if version == 3 else 72):
                raise ValueError('Backing overlaps QCOW2 header')
            f.seek(offset)
            backing = f.read(length).decode('utf-8', errors='strict')
            if len(relative_name(backing).parts) != 1:
                raise ValueError('Only same-directory QCOW2 peers supported')
        return {'format': 'qcow2', 'version': version, 'virtual_bytes': virtual,
                'backing': backing, 'incompatible_features': 0}


def audit(quarantine, expected_sha256, deadline, guard=None):
    quarantine = Path(quarantine)
    if (quarantine.is_symlink() or not quarantine.is_dir()
            or quarantine.absolute() != quarantine.resolve()):
        raise ValueError('Regular quarantine directory required')
    if not re.fullmatch('[0-9a-f]{64}', expected_sha256):
        raise ValueError('Explicit immutable manifest SHA256 required')
    with open_regular(quarantine, 'quarantine.json') as f:
        b = f.read(MIB + 1)
    if len(b) > MIB or hashlib.sha256(b).hexdigest() != expected_sha256:
        raise ValueError('Quarantine manifest identity changed')
    manifest = json.loads(b)
    if (manifest.get('schema') != 'walkthu-stopped-avd-quarantine/v1'
            or manifest.get('status') != 'files-quarantined-unqualified'
            or manifest.get('inventory_complete') is not True
            or manifest.get('restoration_ready') is not False
            or manifest.get('ram_snapshot') is not False
            or manifest.get('untrusted_members') != []):
        raise ValueError('Complete unqualified regular quarantine required')
    records = manifest.get('copied_regular_files')
    if not isinstance(records, list) or not 1 <= len(records) <= 256:
        raise ValueError('Bounded copied file list required')
    files = quarantine / 'files'
    if files.is_symlink() or not files.is_dir():
        raise ValueError('Regular copied-files directory required')
    expected = {}
    for r in records:
        name = str(relative_name(r['name']))
        if name in expected or type(r['bytes']) is not int or not 0 <= r['bytes'] <= 16 * 1024 ** 3:
            raise ValueError('Duplicate/invalid copied file')
        if not isinstance(r['sha256'], str) or not re.fullmatch('[0-9a-f]{64}', r['sha256']):
            raise ValueError('Invalid copied file hash')
        expected[name] = r
    observed = []
    observed_members = 0
    def inspect(directory, depth=0):
        nonlocal observed_members
        if depth > 8:
            raise ValueError('Copied directory depth limit')
        for p in directory.iterdir():
            observed_members += 1
            if observed_members > 256 or time.monotonic() >= deadline:
                raise ValueError('Copied tree count/time limit')
            s = p.lstat()
            if stat.S_ISDIR(s.st_mode):
                inspect(p, depth + 1)
            elif stat.S_ISREG(s.st_mode):
                observed.append(p.relative_to(files).as_posix())
            else:
                raise ValueError('Copied tree contains symlink/special member')
    inspect(files)
    if set(observed) != set(expected):
        raise ValueError('Copied file inventory mismatch')
    allocated = 0
    for name, r in expected.items():
        h, s = body_hash(files, name, deadline, guard)
        if h != r['sha256'] or s.st_size != r['bytes']:
            raise ValueError('Copied body hash/size mismatch')
        allocated += s.st_blocks * 512
    if allocated > 1024 * MIB or sum(r['bytes'] for r in records) > 16 * 1024 ** 3:
        raise ValueError('Quarantined file budget exceeded')
    if not set(DISKS) <= set(expected):
        raise ValueError('All userdata, key and cache peers required together')
    headers = {name: image_header(files, name) for name in DISKS}
    for top, base in PAIRS:
        if headers[top]['format'] != 'qcow2' or headers[top]['backing'] != base:
            raise ValueError('Top disk must use exact relative peer backing')
        if headers[base]['backing'] is not None:
            raise ValueError('Unexpected deeper/cyclic base chain')
        if headers[top]['virtual_bytes'] != headers[base]['virtual_bytes']:
            raise ValueError('Backing virtual size differs')
    with open_regular(quarantine, 'quarantine.json') as f:
        if hashlib.sha256(f.read(MIB + 1)).hexdigest() != expected_sha256:
            raise ValueError('Manifest changed during verification')
    clone_allocated = sum((files / name).stat().st_blocks * 512 for name in DISKS)
    return {'status': 'forensic-files-and-peer-chain-verified',
            'manifest_sha256': expected_sha256, 'verified_regular_files': len(records),
            'verified_logical_bytes': sum(r['bytes'] for r in records),
            'verified_allocated_bytes': allocated, 'disk_headers': headers,
            'disk_clone_allocated_bytes': clone_allocated,
            'clone_required_free_bytes': clone_allocated + 4 * MIB + 512 * MIB,
            'restoration_ready': False, 'filesystem_consistency': 'unknown',
            'android_boot': 'unknown', 'package_manager_readiness': 'unknown',
            'records': expected}


def clone_disks(quarantine, destination, verified, deadline, guard=None):
    """Full sparse disk clone only; no stale locks/config paths or emulator launch."""
    source, destination = Path(quarantine) / 'files', Path(destination)
    if destination.exists() or destination.is_symlink():
        raise ValueError('Fresh destination required')
    space = os.statvfs(destination.parent)
    if space.f_bavail * space.f_frsize < verified['clone_required_free_bytes']:
        raise ValueError('Full clone plus 512MiB reserve does not fit')
    destination.mkdir(mode=0o700)
    for name in DISKS:
        h = hashlib.sha256()
        with open_regular(source, name) as src, (destination / name).open('xb') as dst:
            initial = os.fstat(src.fileno())
            while True:
                if guard is not None:
                    guard()
                if time.monotonic() >= deadline:
                    raise TimeoutError('Clone deadline; partial clone retained')
                space = os.statvfs(destination)
                used = sum(p.lstat().st_blocks * 512 for p in destination.iterdir())
                if space.f_bavail * space.f_frsize < 512 * MIB or used > 1024 * MIB:
                    raise ValueError('Clone allocation/reserve guard; partial retained')
                block = src.read(MIB)
                if not block:
                    break
                h.update(block)
                for offset in range(0, len(block), 4096):
                    page = block[offset:offset + 4096]
                    if page == bytes(len(page)):
                        dst.seek(len(page), os.SEEK_CUR)
                    else:
                        dst.write(page)
            dst.truncate(initial.st_size)
            if stamp(os.fstat(src.fileno())) != stamp(initial):
                raise ValueError('Source changed during clone')
        if h.hexdigest() != verified['records'][name]['sha256']:
            raise ValueError('Source hash changed after admission')
        copied, _ = body_hash(destination, name, deadline, guard)
        if copied != h.hexdigest():
            raise ValueError('Clone verification mismatch')
    return {'status': 'paired-disks-cloned-unqualified', 'copied_files': len(DISKS),
            'restoration_ready': False, 'ram_snapshot': False}


def seed_private_volume(quarantine, expected_sha256, destination, deadline, guard=None):
    """Copy inside a caller-owned private mount, then reverify original bodies.

    The caller must establish/observe its private mount and read-only source bind;
    this function never mounts anything or treats its destination as booted.
    """
    before = audit(quarantine, expected_sha256, deadline, guard)
    copied = clone_disks(quarantine, destination, before, deadline, guard)
    after = audit(quarantine, expected_sha256, deadline, guard)
    return {'status': 'private-volume-seeded-unqualified', 'copy': copied,
            'source_bodies_before_after_equal': before['records'] == after['records'],
            'manifest_sha256': expected_sha256, 'restoration_ready': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--quarantine', type=Path, required=True)
    parser.add_argument('--expected-manifest-sha256', required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--seconds', type=float, default=120)
    parser.add_argument('--clone-to', type=Path)
    args = parser.parse_args()
    if not 0 < args.seconds <= 120 or args.output.exists():
        raise ValueError('Bounded one-shot/fresh output required')
    start = time.monotonic()
    result = {'status': 'pending', 'restoration_ready': False}
    try:
        result = audit(args.quarantine, args.expected_manifest_sha256, start + args.seconds)
        if args.clone_to:
            result['clone'] = clone_disks(args.quarantine, args.clone_to, result, start + args.seconds)
    except BaseException as exc:
        result.update(status='failed', error_type=type(exc).__name__, error=str(exc))
        raise
    finally:
        result['elapsed_seconds_lower_bound'] = time.monotonic() - start
        args.output.write_text(json.dumps(result, indent=2, sort_keys=True) + '\n')
