"""Sparse forensic copy after owned emulator processes stop; never a VM/boot PASS."""
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import time

MIB = 1024 ** 2
MAX_ALLOCATED = 1024 * MIB
MAX_LOGICAL = 16 * 1024 * MIB


def _stopped(processes):
    # Callers must supply their actual Popen owners, not a JS/boolean close claim.
    if not processes or any(not isinstance(p, subprocess.Popen) or p.poll() is None
                            for p in processes):
        raise ValueError('Actual owned process terminal observations required')


def retain_stopped_avd(source, destination, processes, identity, deadline):
    """Retain every regular top-level AVD file after cleanup, excluding stale lock files.

    No snapshot/RAM state is claimed. A future restore must verify the same immutable
    SDK/image identity, copy disk-image members only, regenerate launch/config paths,
    and independently prove real Android boot. Related key images must stay together.
    """
    _stopped(processes)
    source, destination = Path(source), Path(destination)
    if source.is_symlink() or not source.is_dir() or destination.exists():
        raise ValueError('Owned regular source and fresh destination required')
    if not identity or any(not isinstance(k, str) or not isinstance(v, str) or len(v) > 256
                           for k, v in identity.items()):
        raise ValueError('Bounded immutable tool/image identity strings required')
    entries = sorted(source.iterdir())
    if len(entries) > 128:
        raise ValueError('AVD member count exceeds bound')
    files = []
    ignored = []
    for path in entries:
        info = path.lstat()
        if stat.S_ISLNK(info.st_mode):
            raise ValueError('AVD symlink is not a retained disk image')
        if path.name.endswith('.lock'):
            ignored.append(path.name)
            continue
        if not stat.S_ISREG(info.st_mode):
            raise ValueError('Unknown nested/special AVD member; no partial checkpoint claim')
        files.append((path, info))
    if not any(path.name.startswith('userdata') and path.name.endswith(('.img', '.qcow2'))
               for path, _ in files):
        raise ValueError('No userdata disk image')
    if (sum(info.st_blocks * 512 for _, info in files) > MAX_ALLOCATED
            or sum(info.st_size for _, info in files) > MAX_LOGICAL):
        raise ValueError('Stopped AVD source exceeds declared allocated/logical limits')
    destination.mkdir(mode=0o700)
    result = {'schema': 'walkthu-stopped-avd-files/v1', 'status': 'pending',
              'source_identity': dict(identity), 'files': [], 'ignored_locks': ignored,
              'ram_snapshot': False, 'boot_or_restore_qualification': 'unknown',
              'native_camera_or_pose_qualification': 'unknown',
              'writer_scope': 'supplied actual owned process terminal observations; unrelated writers not certified'}
    manifest = destination / 'retention.json'
    def save():
        manifest.write_text(json.dumps(result, indent=2) + '\n')
    def check():
        _stopped(processes)
        if time.monotonic() >= deadline:
            raise TimeoutError('Stopped AVD retention deadline')
        allocated = sum(p.stat().st_blocks * 512 for p in destination.iterdir() if p.is_file())
        if allocated > MAX_ALLOCATED:
            raise ValueError('Retained files exceed allocated cap; partial output retained')
        space = os.statvfs(destination)
        if space.f_bavail * space.f_frsize < 128 * MIB:
            raise ValueError('Retained files reached owned filesystem reserve')
    save()
    try:
        for path, initial in files:
            check()
            target = destination / path.name
            digest = hashlib.sha256()
            with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as src:
                opened = os.fstat(src.fileno())
                if (opened.st_dev, opened.st_ino, opened.st_size, opened.st_mtime_ns) != (
                        initial.st_dev, initial.st_ino, initial.st_size, initial.st_mtime_ns):
                    raise ValueError('AVD source changed before copy')
                with target.open('xb') as dst:
                    while True:
                        check()
                        block = src.read(MIB)
                        if not block:
                            break
                        digest.update(block)
                        if block == bytes(len(block)):
                            dst.seek(len(block), os.SEEK_CUR)
                        else:
                            dst.write(block)
                    dst.truncate(opened.st_size)
                check()
                final = os.fstat(src.fileno())
                if (final.st_size, final.st_mtime_ns) != (opened.st_size, opened.st_mtime_ns):
                    raise ValueError('AVD source changed during copy')
            actual = hashlib.sha256()
            with target.open('rb') as verify:
                while True:
                    check()
                    block = verify.read(MIB)
                    if not block:
                        break
                    actual.update(block)
            if actual.digest() != digest.digest() or target.stat().st_size != initial.st_size:
                raise ValueError('Stopped AVD copy mismatch')
            result['files'].append({'name': path.name, 'bytes': initial.st_size,
                'sha256': actual.hexdigest(), 'allocated_bytes': target.stat().st_blocks * 512,
                'role': 'disk-image' if path.name.endswith(('.img', '.qcow2')) else 'metadata-do-not-launch'})
            save()
        result['status'] = 'files-retained-unqualified'
        save()
        return result
    except BaseException as failure:
        result.update(status='failed-partial-retained', error_type=type(failure).__name__)
        save()
        raise
