"""Preserve real generated shared/dist by same-filesystem rename; never delete output."""
import os
from pathlib import Path
import stat
from next_binding import identity, inventory


def snapshot_directory(path):
    path = Path(path)
    if path.is_symlink() or not path.is_dir():
        raise RuntimeError('Expected existing real shared/dist directory')
    return inventory(path)


class SharedDistBinding:
    def __init__(self, directory, retained, expected):
        self.directory = Path(directory)
        self.retained = Path(retained)
        self.expected = expected
        self.saved = self.retained / 'original.dist'
        self.failed = self.retained / 'failed-attempt.dist'
        self.fresh_identity = None
        self.moved = False
        self.finished = False

    def begin(self):
        if os.path.lexists(self.retained):
            raise RuntimeError('Shared dist retention path must be fresh')
        if self.directory.parent.stat().st_dev != self.retained.parent.stat().st_dev:
            raise RuntimeError('Shared dist cutover must stay on same filesystem')
        if snapshot_directory(self.directory) != self.expected:
            raise RuntimeError('Original shared dist changed before cutover')
        self.retained.mkdir(mode=0o700)
        os.rename(self.directory, self.saved)
        self.moved = True
        try:
            if identity(self.saved) != self.expected['root_identity']:
                raise RuntimeError('Shared dist rename changed directory identity')
            self.directory.mkdir(mode=0o700)
            self.fresh_identity = identity(self.directory)
        except Exception:
            if not os.path.lexists(self.directory):
                os.rename(self.saved, self.directory)
                self.moved = False
            raise
        return {'state': 'fresh-real-shared-dist-owned', 'fresh_identity': self.fresh_identity,
                'retained_original': str(self.saved), 'expected': self.expected}

    def finish(self, passed, cleanup_confirmed):
        if self.finished and (passed or not self.moved):
            raise RuntimeError('Shared dist binding already finalized')
        if not self.moved:
            return {'state': 'not-cut-over'}
        if not cleanup_confirmed:
            raise RuntimeError('Cannot finalize shared dist before owned cleanup')
        current = identity(self.directory)
        if (any(current[k] != self.fresh_identity[k] for k in ['dev', 'ino'])
                or not stat.S_ISDIR(current['mode'])):
            raise RuntimeError('Fresh shared dist owner changed; refuse overwrite')
        if identity(self.saved) != self.expected['root_identity']:
            raise RuntimeError('Retained shared dist directory identity changed')
        verified = snapshot_directory(self.saved) == self.expected
        if passed and verified:
            self.finished = True
            return {'state': 'success-fresh-dist-retained', 'fresh_output': str(self.directory),
                    'original_directory': str(self.saved), 'preserved_target_verified': True}
        if os.path.lexists(self.failed):
            raise RuntimeError('Failed shared dist destination exists')
        os.rename(self.directory, self.failed)
        os.rename(self.saved, self.directory)
        self.finished = True
        self.moved = False
        if identity(self.directory) != self.expected['root_identity']:
            raise RuntimeError('Restored shared dist identity differs')
        return {'state': 'failed-output-retained-original-restored', 'failed_output': str(self.failed),
                'restored_directory': str(self.directory), 'preserved_target_verified': verified}


def snapshot_build_info(path):
    import hashlib
    path = Path(path)
    before = path.lstat()
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1:
        raise RuntimeError('Build info must be an independent regular file')
    with path.open('rb') as stream:
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
    expected = identity(path)
    if (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) != (
            path.stat().st_dev, path.stat().st_ino, path.stat().st_size,
            path.stat().st_mtime_ns, path.stat().st_ctime_ns):
        raise RuntimeError('Build info changed during snapshot')
    return {'identity': expected, 'bytes': before.st_size, 'sha256': digest}


class BuildInfoBinding:
    """Exactly the web tsconfig.tsbuildinfo cache, with an owned fresh regular file."""
    def __init__(self, path, retained, expected):
        self.path, self.retained, self.expected = Path(path), Path(retained), expected
        self.saved = self.retained/'original.tsbuildinfo'
        self.failed = self.retained/'failed-attempt.tsbuildinfo'
        self.moved = self.finished = False
        self.fresh_identity = None

    def begin(self):
        if os.path.lexists(self.retained): raise RuntimeError('Build info retention must be fresh')
        if self.path.parent.stat().st_dev != self.retained.parent.stat().st_dev:
            raise RuntimeError('Build info rename must remain on same filesystem')
        if snapshot_build_info(self.path) != self.expected:
            raise RuntimeError('Original build info changed before cutover')
        self.retained.mkdir(mode=0o700); os.rename(self.path, self.saved); self.moved = True
        try:
            with self.path.open('xb'): pass
            self.fresh_identity = identity(self.path)
        except Exception:
            if not os.path.lexists(self.path):
                os.rename(self.saved, self.path); self.moved = False
            raise
        return {'state':'fresh-regular-build-info-owned','fresh_identity':self.fresh_identity,
                'retained_original':str(self.saved),'expected':self.expected}

    def finish(self, passed, cleanup_confirmed):
        if self.finished and (passed or not self.moved): raise RuntimeError('Build info already finalized')
        if not self.moved: return {'state':'not-cut-over'}
        if not cleanup_confirmed: raise RuntimeError('Build info cleanup must be confirmed')
        current = self.path.lstat()
        if (current.st_dev != self.fresh_identity['dev'] or current.st_ino != self.fresh_identity['ino']
                or not stat.S_ISREG(current.st_mode) or current.st_nlink != 1):
            raise RuntimeError('Fresh build info owner changed; refuse overwrite')
        if identity(self.saved) != self.expected['identity']:
            raise RuntimeError('Retained build info identity changed')
        verified = snapshot_build_info(self.saved) == self.expected
        if passed and verified:
            self.finished = True
            return {'state':'success-fresh-build-info-retained','fresh_output':str(self.path),
                    'retained_original':str(self.saved),'preserved_target_verified':True}
        if os.path.lexists(self.failed): raise RuntimeError('Failed build info destination exists')
        os.rename(self.path, self.failed); os.rename(self.saved, self.path)
        self.moved = False; self.finished = True
        if identity(self.path) != self.expected['identity']: raise RuntimeError('Build info restore identity differs')
        return {'state':'failed-output-retained-original-restored','failed_output':str(self.failed),
                'restored_file':str(self.path),'preserved_target_verified':verified}
