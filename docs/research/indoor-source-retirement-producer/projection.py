"""Exact tracked-source projection. No tree walking, sparse operation or directory removal.

Only explicit root-approved manifests may be used live. Linux atomic capture avoids
unlinking a replacement name: unexpected captures are restored or retained, never deleted.
"""
import ctypes, hashlib, json, os, stat, subprocess, time
from pathlib import Path

BLOCKED = {'node_modules', '.next', 'build', 'dist', 'results', 'raw', 'cache', '.cache', '.git', 'vendor'}
EXTENSIONS = {'.py', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.txt', '.yml', '.yaml', '.toml', '.kt', '.java', '.xml', '.gradle', '.kts', '.c', '.cc', '.cpp', '.h', '.hpp', '.sh', '.css', '.html', '.csv', '.cmake', '.properties', '.sql'}
NAMES = {'AGENTS.md', 'LICENSE', 'NOTICE', 'CMakeLists.txt', '.gitignore', '.npmrc', '.nvmrc', '.prettierignore'}
MAX_FILE = 1024 * 1024
LIBC = ctypes.CDLL(None, use_errno=True)
LIBC.renameat2.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]
LIBC.renameat2.restype = ctypes.c_int


def digest(body): return hashlib.sha256(body).hexdigest()
def blob(body): return hashlib.sha1(b'blob ' + str(len(body)).encode() + b'\0' + body).hexdigest()
def stamp(s):
    return {k: getattr(s, 'st_' + k) for k in ('dev', 'ino', 'mode', 'nlink', 'uid', 'gid', 'size', 'mtime_ns', 'ctime_ns')}


def rename_new(src_fd, src, dst_fd, dst):
    if LIBC.renameat2(src_fd, os.fsencode(src), dst_fd, os.fsencode(dst), 1):
        raise OSError(ctypes.get_errno(), 'atomic-no-replace-rename')


def git(root, *args, limit=16 * 1024 * 1024, input_bytes=None):
    env = {k: v for k, v in os.environ.items() if not k.startswith('GIT_')}
    env.update(GIT_OPTIONAL_LOCKS='0', GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL='/dev/null')
    started = time.monotonic()
    result = subprocess.run(['git', '-C', str(root), '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', *args], stdout=subprocess.PIPE, stderr=subprocess.PIPE, env=env, timeout=10, input=input_bytes)
    if time.monotonic() - started >= 10 or result.returncode or len(result.stdout) > limit:
        raise ValueError('bounded-git-refusal')
    return result.stdout


def git_state(root):
    root = Path(root)
    head = git(root, 'rev-parse', 'HEAD').decode().strip()
    ref = git(root, 'symbolic-ref', '--quiet', 'HEAD').decode().strip()
    if git(root, 'rev-parse', ref).decode().strip() != head: raise ValueError('recoverable-ref')
    index = Path(git(root, 'rev-parse', '--path-format=absolute', '--git-path', 'index').decode().strip())
    body = index.read_bytes()
    if len(body) > 16 * 1024 * 1024: raise ValueError('index-cap')
    tracked = {}
    for row in git(root, 'ls-files', '--stage', '-z').split(b'\0'):
        if not row: continue
        info, name = row.split(b'\t', 1); mode, oid, stage = info.decode().split()
        if stage == '0': tracked[os.fsdecode(name)] = {'mode': mode, 'oid': oid}
    return {'head': head, 'ref': ref, 'index_sha256': digest(body), 'tracked': tracked}


def relative(name):
    p = Path(name)
    if p.is_absolute() or not p.parts or any(x in ('', '.', '..') or x in BLOCKED for x in p.parts): raise ValueError('unsafe-or-protected-path')
    if p.suffix not in EXTENSIONS and p.name not in NAMES: raise ValueError('unclassified-source')
    return p


def parent_fd(root, name):
    p = relative(name)
    if Path(root).resolve() != Path(root).absolute(): raise ValueError('root-alias-refused')
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for part in p.parts[:-1]:
            nxt = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd); fd = nxt
        return fd, p.name
    except BaseException:
        os.close(fd); raise


def read_at(fd, name):
    owned = os.open(name, os.O_RDONLY | os.O_NOFOLLOW, dir_fd=fd)
    try:
        before = os.fstat(owned)
        if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size > MAX_FILE: raise ValueError('ordinary-single-link-small-source')
        chunks = []; total = 0
        while True:
            piece = os.read(owned, 65536)
            if not piece: break
            chunks.append(piece); total += len(piece)
            if total > MAX_FILE: raise ValueError('source-cap')
        body = b''.join(chunks)
        if stamp(before) != stamp(os.fstat(owned)): raise ValueError('source-read-drift')
        body.decode('utf-8', errors='strict')
        if b'\0' in body: raise ValueError('binary-source')
        return body, before
    finally: os.close(owned)


def observe(root, name):
    fd, leaf = parent_fd(root, name)
    try:
        body, s = read_at(fd, leaf)
        return {'path': name, 'sha256': digest(body), 'blob_oid': blob(body), 'metadata': stamp(s), 'allocated_bytes': s.st_blocks * 512}
    finally: os.close(fd)


def qualify(root, duplicate_root, names, clearances):
    """Read only explicit names; caller obtains those from reviewed tracked mapping."""
    if clearances != {'current_and_prospective': 'CLEAR', 'live_action_authorized': False}: raise ValueError('fresh-owner-capture-required')
    before = git_state(root); rows = []
    for name in names:
        row = observe(root, name); ordinary = before['tracked'].get(name)
        if ordinary is None or ordinary['mode'] not in ('100644', '100755') or ordinary['oid'] != row['blob_oid']: raise ValueError('tracked-clean-ordinary-source')
        duplicate = observe(duplicate_root, name)
        if duplicate['sha256'] != row['sha256'] or duplicate['blob_oid'] != row['blob_oid']: raise ValueError('independent-source-copy-mismatch')
        rows.append(row)
    checks = git(root, 'cat-file', '--batch-check', input_bytes=''.join(r['blob_oid'] + '\n' for r in rows).encode()).decode().splitlines()
    if len(checks) != len(rows): raise ValueError('recoverable-object-count')
    for row, check in zip(rows, checks):
        if check != row['blob_oid'] + ' blob ' + str(row['metadata']['size']): raise ValueError('recoverable-source-object')
    if before != git_state(root): raise ValueError('git-state-drift')
    if len({r['path'] for r in rows}) != len(rows): raise ValueError('duplicate-whitelist-path')
    return {'schema': 'walkthu-exact-source-projection/v1', 'root': str(Path(root).absolute()), 'duplicate_root': str(Path(duplicate_root).absolute()), 'git': before, 'files': rows, 'allocated_source_bytes': sum(r['allocated_bytes'] for r in rows), 'owner_capture': clearances, 'retirement_authorized': False}


def same(row, actual):
    if row != actual: raise ValueError('source-body-or-inode-ctime-drift')


def rollback(manifest, removed, stage):
    """Byte/mode/mtime exact restore; recreated inode/ctime are explicitly new."""
    root = manifest['root']; state = git_state(root)
    if state != manifest['git']: raise ValueError('rollback-ref-or-index-drift')
    by_name = {row['path']: row for row in manifest['files']}; restored = []
    sf = os.open(stage, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        for i, name in enumerate(removed):
            row = by_name[name]; body = git(root, 'cat-file', 'blob', row['blob_oid'], limit=MAX_FILE)
            if digest(body) != row['sha256'] or blob(body) != row['blob_oid']: raise ValueError('rollback-git-body')
            temp = 'restore-' + str(i); fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=sf)
            try:
                with os.fdopen(fd, 'wb', closefd=False) as out: out.write(body); out.flush(); os.fsync(fd)
                os.fchmod(fd, stat.S_IMODE(row['metadata']['mode'])); os.utime(fd, ns=(row['metadata']['mtime_ns'], row['metadata']['mtime_ns']))
            finally: os.close(fd)
            pf, leaf = parent_fd(root, name)
            try: rename_new(sf, temp, pf, leaf)
            finally: os.close(pf)
            restored.append(name)
    finally: os.close(sf)
    return {'restored': restored, 'bytes_mode_mtime_exact': True, 'inode_and_ctime_recreated': True}


def project(manifest, approved_sha256, stage, minimum_bytes, guard, hook=lambda *_: None):
    """Library-only live boundary: exact manifest approval + external resource/lease guard.

    No broad action CLI exists. Stage must be a fresh owned empty directory on the
    same filesystem. Unexpected captures remain retained if conflict prevents restore.
    """
    raw = json.dumps(manifest, sort_keys=True, separators=(',', ':')).encode()
    if digest(raw) != approved_sha256 or manifest['retirement_authorized'] is not True: raise ValueError('exact-root-approved-manifest-required')
    if type(minimum_bytes) is not int or minimum_bytes < 1 or manifest['allocated_source_bytes'] < minimum_bytes: raise ValueError('qualified-capacity-target')
    guard(); root = manifest['root']
    if git_state(root) != manifest['git']: raise ValueError('git-precondition')
    for row in manifest['files']: same(row, observe(root, row['path'])); guard()
    stage = Path(stage).absolute()
    if stage.parent.resolve() != stage.parent: raise ValueError('stage-parent-alias')
    if stage.parent.stat().st_dev != os.stat(root, follow_symlinks=False).st_dev: raise ValueError('same-filesystem-atomic-stage-required')
    stage.mkdir(mode=0o700, parents=False, exist_ok=False)
    sf = os.open(stage, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    removed = []; captures = []
    try:
        for i, row in enumerate(manifest['files']):
            guard(); hook('before-capture', row['path']); pf, leaf = parent_fd(root, row['path']); captured = str(i)
            try:
                same(row, observe(root, row['path']))
                rename_new(pf, leaf, sf, captured); captures.append(captured)
                try:
                    hook('after-capture', stage / captured)
                    body, s = read_at(sf, captured)
                    # rename changes ctime; every other captured identity fact must match.
                    actual = stamp(s); expected = row['metadata'].copy(); actual.pop('ctime_ns'); expected.pop('ctime_ns')
                    if actual != expected or digest(body) != row['sha256']: raise ValueError('captured-source-changed')
                    guard(); os.unlink(captured, dir_fd=sf); captures.remove(captured); removed.append(row['path'])
                except BaseException:
                    rename_new(sf, captured, pf, leaf); captures.remove(captured)
                    raise
            finally: os.close(pf)
        guard()
        if git_state(root) != manifest['git']: raise ValueError('git-postcondition')
        return {'status': 'projected', 'removed': removed, 'retained_captures': captures, 'actual_gain_not_inferred_from_nominal': True}
    except BaseException as exc:
        outcome = {'status': 'failed', 'error_class': type(exc).__name__, 'removed': removed[:], 'retained_captures': captures[:]}
        try: outcome['rollback'] = rollback(manifest, removed, stage)
        except BaseException as recovery: outcome['rollback_error_class'] = type(recovery).__name__
        return outcome
    finally: os.close(sf)
