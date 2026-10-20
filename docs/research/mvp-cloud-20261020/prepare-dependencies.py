"""Copy the existing installed graph into a NEW ordinary TMP checkout.

No install, output alias, app/config edit, or old-path cleanup. Full file-level
evidence stays external; only its checksum and aggregate counts belong in Git.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import time

START = time.monotonic()
q = argparse.ArgumentParser()
q.add_argument('--source', type=Path, required=True)
q.add_argument('--root', type=Path, required=True)
q.add_argument('--output', type=Path, required=True)
a = q.parse_args()
source, root, out = a.source.resolve(), a.root.resolve(), a.output
assert source == Path('/workspace/Walkthu')
assert root == Path('/tmp/walkthu-mvp-delivery-20261020')
assert out.is_relative_to('/tmp') and not out.exists()
assert not (root / 'apps/web/.next').exists()
out.mkdir(parents=True, mode=0o700)
scopes = ['node_modules', 'apps/web/node_modules', 'apps/mobile/node_modules',
          'packages/shared/node_modules']
fields = ('st_dev', 'st_ino', 'st_size', 'st_mtime_ns', 'st_ctime_ns', 'st_nlink')


def sha(path):
    with Path(path).open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def metadata(path):
    s = Path(path).stat()
    return {name: getattr(s, name) for name in fields}


def budget():
    assert time.monotonic() - START < 240, 'preparation deadline'
    s = dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    used = sum(int(s[name]) for name in ('anon', 'shmem', 'kernel', 'file_dirty',
                                       'file_writeback', 'unevictable'))
    assert used + 1024 ** 3 < 15 * 1024 ** 3
    assert os.statvfs('/tmp').f_bavail * os.statvfs('/tmp').f_frsize > 512 * 1024 ** 2


rows, aliases, omitted = [], {}, []
head = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()
assert not subprocess.check_output(['git', 'status', '--porcelain'], cwd=root, text=True)
failure = None
try:
    for relative in scopes:
        src, dst = source / relative, root / relative
        assert src.is_dir() and not src.is_symlink() and not dst.exists()

        def ignore(directory, names):
            skipped = [name for name in names if name in ('.vite', '.vite-temp')]
            omitted.extend(str(Path(directory) / name) for name in skipped)
            return skipped

        budget()
        shutil.copytree(src, dst, symlinks=True, ignore=ignore)
        for directory, dirs, files in os.walk(src, followlinks=False):
            dirs[:] = [name for name in dirs if name not in ('.vite', '.vite-temp')]
            budget()
            for name in dirs + files:
                original = Path(directory) / name
                copied = root / original.relative_to(source)
                s = original.lstat()
                if stat.S_ISLNK(s.st_mode):
                    resolved = original.resolve(strict=True)
                    assert resolved.is_relative_to(source), 'external dependency alias'
                    target = root / resolved.relative_to(source)
                    assert copied.is_symlink() and os.readlink(copied) == os.readlink(original)
                    copied.unlink()  # Only this fresh copied alias, never the original.
                    copied.symlink_to(os.path.relpath(target, copied.parent))
                    aliases[str(copied)] = str(target)
                elif stat.S_ISREG(s.st_mode):
                    before = metadata(original)
                    digest = sha(original)
                    assert digest == sha(copied) and metadata(original) == before
                    rows.append({'source': str(original), 'target': str(copied),
                                 'bytes': before['st_size'], 'sha256': digest,
                                 'stat': metadata(copied)})
                else:
                    assert stat.S_ISDIR(s.st_mode), 'unexpected installed special file'
    for alias, target in aliases.items():
        assert Path(alias).resolve(strict=True) == Path(target).resolve(strict=True)
        assert Path(alias).resolve(strict=True).is_relative_to(root)
    assert not subprocess.check_output(['git', 'status', '--porcelain'], cwd=root, text=True)
except BaseException as error:
    failure = repr(error)
manifest = out / 'dependencies.json'
manifest.write_text(json.dumps({'files': rows, 'aliases': aliases,
                                'omitted_generated_caches': omitted}, separators=(',', ':')) + '\n')
receipt = {'schema': 'walkthu-ordinary-cloud-input-preparation/v1',
           'status': 'passed' if failure is None else 'failed', 'failure': failure,
           'sourceHead': head, 'installedFiles': len(rows), 'aliases': len(aliases),
           'logicalBytesCopied': sum(row['bytes'] for row in rows),
           'dependencyManifest': str(manifest), 'dependencyManifestSha256': sha(manifest),
           'sourceHelperSha256': sha(Path(__file__)), 'elapsedSeconds': time.monotonic() - START,
           'limits': ['Existing installed bytes copied and checked; no package installation.',
                      'Copied aliases resolve inside the new checkout; .next is ordinary and initially absent.',
                      'Source OS/stdlib and future generated outputs are not attested by this manifest.',
                      'No build, browser replay or physical tracking qualification from preparation.']}
(out / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt), flush=True)
raise SystemExit(0 if failure is None else 1)
