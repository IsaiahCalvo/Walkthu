"""Restore the two checksummed public replay files without changing logical bytes."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import time


def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def main():
    start = time.monotonic()
    here = Path(__file__).resolve().parent
    out = here / 'public-raw-restoration.json'
    if out.exists():
        raise RuntimeError('Retain the previous receipt; no repeat or overwrite')
    rows = [json.loads((here / name).read_text()) for name in
            ('public-replay-relocation.json', 'public-prefix-relocation.json')]
    before = {p: shutil.disk_usage(p).free for p in ('/tmp', '/workspace')}
    if before['/tmp'] - sum(r['bytes'] for r in rows) < 512 * 1024 * 1024:
        raise RuntimeError('Restoration would violate the existing tmp reserve')
    result = []
    for row in rows:
        target, retained = Path(row['source_logical_path']), Path(row['retained_bytes_path'])
        if not target.is_symlink() or target.resolve(strict=True) != retained:
            raise RuntimeError('Expected exact logical alias')
        original = retained.stat()
        if not stat.S_ISREG(original.st_mode) or original.st_size != row['bytes'] or sha(retained) != row['sha256']:
            raise RuntimeError('Retained public file identity differs')
        pending = target.with_name('raw.restore-pending')
        with retained.open('rb') as source, pending.open('xb') as dest:
            shutil.copyfileobj(source, dest, 1024 * 1024)
            dest.flush()
            os.fsync(dest.fileno())
        shutil.copystat(retained, pending)
        if sha(pending) != row['sha256'] or pending.stat().st_size != original.st_size:
            raise RuntimeError('Restored copy mismatch; both files retained')
        if not target.is_symlink() or target.resolve(strict=True) != retained:
            raise RuntimeError('Logical alias changed during copy; both files retained')
        os.replace(pending, target)
        directory = os.open(target.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
        restored = target.stat()
        if (target.is_symlink() or sha(target) != row['sha256'] or
                restored.st_size != original.st_size or
                stat.S_IMODE(restored.st_mode) != stat.S_IMODE(original.st_mode) or
                restored.st_mtime_ns != original.st_mtime_ns):
            raise RuntimeError('Final restored identity differs; retained copy kept')
        # Only the redundant, independently verified copy is removed.
        if retained.stat().st_ino != original.st_ino or sha(retained) != row['sha256']:
            raise RuntimeError('Retained copy changed; do not unlink')
        retained.unlink()
        result.append({'source_logical_path': str(target), 'bytes': restored.st_size,
                       'sha256': row['sha256'], 'mode_and_mtime_preserved': True,
                       'restored_regular_file': True, 'redundant_copy_removed_after_verification': True})
    receipt = {'schema': 'walkthu-public-raw-restoration/v1', 'status': 'completed',
               'files': result, 'before_free_bytes': before,
               'after_free_bytes': {p: shutil.disk_usage(p).free for p in before},
               'elapsed_s': time.monotonic() - start,
               'raw_published_to_git': False, 'source_plan_or_trace_contents_changed': False}
    with out.open('x') as stream:
        json.dump(receipt, stream, indent=2)
        stream.write('\n')
    print(json.dumps({'status': 'completed', 'files': len(result), 'bytes': sum(r['bytes'] for r in result),
                      'receipt_sha256': sha(out), 'elapsed_s': receipt['elapsed_s']}))


if __name__ == '__main__':
    main()
