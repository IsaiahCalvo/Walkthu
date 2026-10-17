"""Normal-rename Next output ownership; never deletes old or failed output."""
import hashlib
import json
import os
from pathlib import Path
import stat


WORKSPACE_ADMISSION_BYTES = 419430400  # 224MiB Next + 48MiB other/temp + 128MiB live floor.


def require_workspace_admission(free_bytes):
    if type(free_bytes) is not int or free_bytes < WORKSPACE_ADMISSION_BYTES:
        raise RuntimeError('Prospective workspace output allowance requires419430400 bytes')


def identity(path):
    s = Path(path).lstat()
    value = {key: getattr(s, 'st_' + key) for key in ['dev', 'ino', 'mode', 'mtime_ns']}
    if stat.S_ISLNK(s.st_mode):
        value['link_text'] = os.readlink(path)
    return value


def inventory(path):
    """No symlink traversal; stream content, retain only identities/digests."""
    root = Path(path)
    if not root.is_dir() or root.is_symlink():
        raise RuntimeError('Preserved target must be a real directory')
    rows, logical, allocated = [], 0, 0
    for parent, dirs, files in os.walk(root, followlinks=False):
        for name in sorted(dirs + files):
            item = Path(parent) / name
            s = item.lstat()
            row = {'path': str(item.relative_to(root)), **identity(item), 'size': s.st_size}
            allocated += s.st_blocks * 512
            if stat.S_ISREG(s.st_mode):
                h = hashlib.sha256()
                with item.open('rb') as stream:
                    for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                        h.update(chunk)
                if identity(item) != {k: row[k] for k in ['dev', 'ino', 'mode', 'mtime_ns']}:
                    raise RuntimeError('Preserved file changed while hashing')
                row['sha256'] = h.hexdigest()
                logical += s.st_size
            elif not (stat.S_ISDIR(s.st_mode) or stat.S_ISLNK(s.st_mode)):
                raise RuntimeError('Unsupported preserved output member')
            rows.append(row)
    encoded = json.dumps(sorted(rows, key=lambda row: row['path']), sort_keys=True, separators=(',', ':')).encode()
    return {'root_identity': identity(root), 'entries': len(rows), 'logical_bytes': logical,
            'allocated_bytes': allocated, 'inventory_sha256': hashlib.sha256(encoded).hexdigest()}


def snapshot(link):
    link = Path(link)
    if not link.is_symlink():
        raise RuntimeError('Expected existing original Next symlink')
    target = link.resolve(strict=True)
    return {'link_identity': identity(link), 'target': str(target), 'target_inventory': inventory(target)}


class NextBinding:
    def __init__(self, link, retained, expected):
        self.link = Path(link)
        self.retained = Path(retained)
        self.expected = expected
        self.saved = self.retained / 'original.next'
        self.failed = self.retained / 'failed-attempt.next'
        self.fresh_identity = None
        self.moved = False
        self.finished = False

    def begin(self):
        if self.retained.exists() or self.retained.is_symlink():
            raise RuntimeError('Retention path must be fresh')
        if self.link.parent.stat().st_dev != self.retained.parent.stat().st_dev:
            raise RuntimeError('Cutover must stay on the same workspace filesystem')
        if snapshot(self.link) != self.expected:
            raise RuntimeError('Original alias/target changed before cutover')
        self.retained.mkdir(mode=0o700)
        os.rename(self.link, self.saved)
        self.moved = True
        try:
            if identity(self.saved) != self.expected['link_identity']:
                raise RuntimeError('Rename did not preserve original alias identity')
            self.link.mkdir(mode=0o700)
            self.fresh_identity = identity(self.link)
        except Exception:
            if not os.path.lexists(self.link):
                os.rename(self.saved, self.link)
                self.moved = False
            raise
        return {'state': 'fresh-real-next-owned', 'fresh_identity': self.fresh_identity,
                'retained_original_alias': str(self.saved), 'expected': self.expected}

    def finish(self, passed, cleanup_confirmed):
        if self.finished and (passed or not self.moved):
            raise RuntimeError('Next binding already finalized')
        if not self.moved:
            return {'state': 'not-cut-over'}
        if not cleanup_confirmed:
            raise RuntimeError('Cannot change output binding before owned cleanup')
        current = identity(self.link)
        # Next legitimately changes directory mtime. Ownership uses inode/device/type.
        if any(current[k] != self.fresh_identity[k] for k in ['dev', 'ino']) or not stat.S_ISDIR(current['mode']):
            raise RuntimeError('Fresh Next output owner changed; refuse overwrite')
        if identity(self.saved) != self.expected['link_identity']:
            raise RuntimeError('Retained alias changed; refuse overwrite')
        target_verified = inventory(Path(self.expected['target'])) == self.expected['target_inventory']
        passed = passed and target_verified
        if passed:
            self.finished = True
            return {'state': 'success-fresh-next-retained', 'fresh_output': str(self.link),
                    'original_alias': str(self.saved), 'preserved_target_verified': True}
        if os.path.lexists(self.failed):
            raise RuntimeError('Failed output retention destination exists')
        os.rename(self.link, self.failed)
        os.rename(self.saved, self.link)
        self.finished = True
        self.moved = False
        if identity(self.link) != self.expected['link_identity']:
            raise RuntimeError('Restored alias/target verification failed')
        return {'state': 'failed-output-retained-original-restored', 'failed_output': str(self.failed),
                'restored_alias': str(self.link), 'preserved_target_verified': target_verified}
