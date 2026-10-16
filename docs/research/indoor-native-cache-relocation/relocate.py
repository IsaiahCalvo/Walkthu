"""One authorized byte-independent generated-ELF relocation; no build or loader."""
import ctypes, hashlib, json, os, pathlib, signal, stat, subprocess, time, uuid
SOURCE = pathlib.Path('/tmp/walkthu-preserved-native-intermediates-2000/merged_native_libs/release/mergeReleaseNativeLibs/out/lib')
DEST = pathlib.Path('/workspace/scratch/walkthu-preserved-merged-native-libs-20261016')
PARENT_ALIAS = pathlib.Path('/workspace/scratch/indoor-native-apk/apps/mobile/android/app/build/intermediates')
LEDGER = pathlib.Path('/workspace/scratch/indoor-runtime/docs/research/indoor-final-integration/native-intermediates-preservation.json')
OUT = pathlib.Path('/tmp/walkthu-native-lib-relocation')
OUT.mkdir(exist_ok=True)
TOKEN = str(uuid.uuid4())
STAGING = DEST.with_name(DEST.name + '.copying-' + TOKEN)
SWAP = SOURCE.with_name('.lib-relocation-original-' + TOKEN)
CAP = 320 * 1024**2
RESERVE = 128 * 1024**2
START = time.monotonic()
result = {'schema': 'walkthu-independent-native-lib-relocation-v1', 'source': str(SOURCE), 'destination': str(DEST), 'original_backup': str(SWAP), 'cap_bytes': CAP, 'reserve_bytes': RESERVE, 'wall_cap_s': 180, 'cpu': 0, 'status': 'pending', 'phases': [], 'source_unlinks': 0}
exchanged = False
cleanup_started = False

def persist():
    path = OUT / 'receipt.json'
    temp = OUT / 'receipt.pending.json'
    with temp.open('w') as f:
        json.dump(result, f, indent=2); f.write('\n'); f.flush(); os.fsync(f.fileno())
    os.replace(temp, path)

def resources():
    m = dict((k, int(v)) for k, v in (line.split() for line in pathlib.Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()))
    e = dict((k, int(v)) for k, v in (line.split() for line in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines()))
    return {'overlay_free': free('/workspace'), 'tmp_free': free('/tmp'), 'memory_current': int(pathlib.Path('/sys/fs/cgroup/memory.current').read_text()), 'conservative_anon_shmem_kernel': sum(m.get(k, 0) for k in ['anon', 'shmem', 'kernel']), 'components': {k: m.get(k, 0) for k in ['anon', 'shmem', 'kernel', 'file']}, 'oom': e['oom'], 'oom_kill': e['oom_kill']}

def free(path):
    s = os.statvfs(path); return s.f_bavail * s.f_frsize

def check():
    if time.monotonic() - START > 175: raise RuntimeError('execution deadline')
    if free('/workspace') < RESERVE: raise RuntimeError('overlay reserve')

def identity(s):
    return {'mode': stat.S_IMODE(s.st_mode), 'mtime_ns': s.st_mtime_ns, 'size': s.st_size, 'inode': s.st_ino, 'device': s.st_dev, 'nlink': s.st_nlink}

def inventory(base):
    check(); entries = {}; dirs = {}
    if base.is_symlink() or not base.is_dir(): raise RuntimeError('inventory root must be actual directory')
    for b, names, files in os.walk(base, followlinks=False):
        path = pathlib.Path(b); ds = path.lstat()
        dirs[str(path.relative_to(base))] = {'mode': stat.S_IMODE(ds.st_mode), 'mtime_ns': ds.st_mtime_ns}
        for name in sorted(names + files):
            p = path / name; s = p.lstat()
            if stat.S_ISDIR(s.st_mode): continue
            if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1: raise RuntimeError('nonregular or linked source entry')
            digest = hashlib.sha256(); prefix = None
            with p.open('rb') as f:
                while True:
                    check(); data = f.read(1024 * 1024)
                    if not data: break
                    if prefix is None: prefix = data[:16].hex()
                    digest.update(data)
            after = p.lstat()
            if identity(s) != identity(after): raise RuntimeError('file changed during hashing')
            if prefix is None or not prefix.startswith('7f454c46'): raise RuntimeError('non-ELF entry')
            entries[str(p.relative_to(base))] = {**identity(s), 'sha256': digest.hexdigest(), 'prefix_hex': prefix}
    return {'files': dict(sorted(entries.items())), 'directories': dict(sorted(dirs.items())), 'bytes': sum(x['size'] for x in entries.values())}

def logical(inv):
    return {'files': {p: {k: v for k, v in d.items() if k not in ['inode', 'device', 'nlink']} for p, d in inv['files'].items()}, 'directories': inv['directories'], 'bytes': inv['bytes']}

def write_inventory(name, value):
    path = OUT / (name + '.json'); path.write_text(json.dumps(value, indent=2) + '\n')
    result[name + '_sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()

def scope():
    refs = []; unknown = []; scanned = 0
    prefixes = [str(SOURCE), str(DEST), str(STAGING), str(SWAP)]
    def matches(value): return any(value == x or value.startswith(x + '/') for x in prefixes)
    for p in pathlib.Path('/proc').glob('[0-9]*'):
        try:
            fields = (p / 'stat').read_text().split(') ')[1].split(); state = fields[0]; uid = p.stat().st_uid
        except (OSError, ValueError, IndexError): continue
        scanned += 1
        for leaf in ['cwd', 'exe']:
            try:
                v = os.readlink(p / leaf)
                if matches(v): refs.append({'pid': int(p.name), 'kind': leaf, 'target': v})
            except (FileNotFoundError, ProcessLookupError): pass
            except PermissionError:
                if state != 'Z': unknown.append({'pid': int(p.name), 'kind': leaf, 'uid': uid})
        try:
            for fd in (p / 'fd').iterdir():
                try:
                    v = os.readlink(fd)
                    if matches(v): refs.append({'pid': int(p.name), 'kind': 'fd', 'target': v})
                except (FileNotFoundError, ProcessLookupError): pass
                except PermissionError:
                    if state != 'Z': unknown.append({'pid': int(p.name), 'kind': 'fd-link', 'uid': uid})
        except (FileNotFoundError, ProcessLookupError): pass
        except PermissionError:
            if state != 'Z': unknown.append({'pid': int(p.name), 'kind': 'fd-directory', 'uid': uid})
        try:
            for line in (p / 'maps').read_text().splitlines():
                values = line.split(maxsplit=5)
                if len(values) == 6 and matches(values[5]): refs.append({'pid': int(p.name), 'kind': 'maps', 'target': values[5]})
        except (FileNotFoundError, ProcessLookupError): pass
        except PermissionError:
            if state != 'Z': unknown.append({'pid': int(p.name), 'kind': 'maps', 'uid': uid})
    return {'scanned_processes': scanned, 'references': refs, 'unreadable_live_checks': unknown, 'limit': 'UID0 infrastructure remains UNKNOWN; no global FD absence claim.'}

def phase(name):
    check(); result['phases'].append({'name': name, 'wall_s': time.monotonic() - START, 'resources': resources()}); persist()

def sync_dir(path):
    fd = os.open(path, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(fd)
    finally: os.close(fd)

def exchange():
    libc = ctypes.CDLL(None, use_errno=True)
    rename = libc.renameat2; rename.argtypes = [ctypes.c_int, ctypes.c_char_p, ctypes.c_int, ctypes.c_char_p, ctypes.c_uint]; rename.restype = ctypes.c_int
    if rename(-100, os.fsencode(SOURCE), -100, os.fsencode(SWAP), 2): raise OSError(ctypes.get_errno(), 'renameat2 RENAME_EXCHANGE')
    sync_dir(SOURCE.parent)

try:
    def deadline(_signum, _frame): raise TimeoutError('180s whole execution cap')
    signal.signal(signal.SIGALRM, deadline)
    signal.alarm(180)
    result['before'] = resources(); result['parent_alias_before'] = {'target': os.readlink(PARENT_ALIAS), **identity(PARENT_ALIAS.lstat())}
    result['historical_ledger_sha256'] = hashlib.sha256(LEDGER.read_bytes()).hexdigest()
    assert result['historical_ledger_sha256'] == '4a7276d4e1c90ea395b0a2eb8bf46d0f1119713c9546dc4ca8c7680548117aa6'
    assert result['parent_alias_before']['target'] == '/tmp/walkthu-preserved-native-intermediates-2000'
    assert not DEST.exists() and not DEST.is_symlink() and not STAGING.exists() and not SWAP.exists()
    assert result['before']['oom'] == 0 and result['before']['oom_kill'] == 0
    phase('source-prehash')
    before = inventory(SOURCE); write_inventory('source_before', before)
    assert len(before['files']) == 83 and before['bytes'] == 295528972 and before['bytes'] <= CAP
    assert free('/workspace') - sum((SOURCE / p).stat().st_blocks * 512 for p in before['files']) - 1024**2 >= RESERVE
    result['native_parent_aliases'] = []
    for line in subprocess.check_output(['git', 'worktree', 'list', '--porcelain'], text=True).splitlines():
        if not line.startswith('worktree '): continue
        wt = pathlib.Path(line[9:])
        for relative in ['apps/mobile/android/app/build', 'apps/mobile/android/app/build/intermediates', 'apps/mobile/android/app/build/intermediates/merged_native_libs', 'apps/mobile/android/app/build/intermediates/merged_native_libs/release/mergeReleaseNativeLibs/out/lib']:
            alias = wt / relative
            if alias.is_symlink():
                resolved = str(alias.resolve())
                if str(SOURCE).startswith(resolved + '/') or resolved == str(SOURCE) or resolved.startswith(str(SOURCE) + '/'):
                    result['native_parent_aliases'].append({'path': str(alias), 'link': os.readlink(alias), 'resolved': resolved})
    result['scope_before_copy'] = scope(); assert not result['scope_before_copy']['references']
    phase('independent-copy')
    STAGING.mkdir(mode=0o700)
    for name in before['directories']:
        if name != '.': (STAGING / name).mkdir(mode=0o700)
    for name, metadata in before['files'].items():
        check(); src = SOURCE / name; dst = STAGING / name
        if identity(src.lstat()) != {k: metadata[k] for k in identity(src.lstat())}: raise RuntimeError('source metadata changed before copy')
        with src.open('rb') as read, dst.open('xb') as write:
            while True:
                check(); data = read.read(1024 * 1024)
                if not data: break
                write.write(data)
            write.flush(); os.fsync(write.fileno())
        os.chmod(dst, metadata['mode']); os.utime(dst, ns=(src.stat().st_atime_ns, metadata['mtime_ns']))
        with dst.open('rb') as synced: os.fsync(synced.fileno())
    for name, metadata in reversed(list(before['directories'].items())):
        p = STAGING / name; os.chmod(p, metadata['mode']); os.utime(p, ns=(p.stat().st_atime_ns, metadata['mtime_ns'])); sync_dir(p)
    phase('source-rehash-destination-verify')
    source_after = inventory(SOURCE); copied = inventory(STAGING)
    write_inventory('source_after_copy', source_after); write_inventory('destination_before_cutover', copied)
    assert source_after == before and logical(copied) == logical(before)
    assert not {(v['device'], v['inode']) for v in before['files'].values()} & {(v['device'], v['inode']) for v in copied['files'].values()}
    assert all(v['nlink'] == 1 for v in copied['files'].values())
    os.rename(STAGING, DEST); sync_dir(DEST.parent)
    result['scope_before_cutover'] = scope(); assert not result['scope_before_cutover']['references']
    assert os.readlink(PARENT_ALIAS) == result['parent_alias_before']['target']
    phase('atomic-alias-exchange')
    os.symlink(str(DEST), SWAP); os.utime(SWAP, ns=(SOURCE.stat().st_atime_ns, SOURCE.stat().st_mtime_ns), follow_symlinks=False)
    exchange(); exchanged = True
    assert SOURCE.is_symlink() and os.readlink(SOURCE) == str(DEST)
    alias = inventory(SOURCE.resolve(strict=True)); original = inventory(SWAP)
    write_inventory('alias_after_cutover', alias); write_inventory('original_before_unlink', original)
    assert logical(alias) == logical(before) and original == before
    assert identity(PARENT_ALIAS.lstat()) == {k: result['parent_alias_before'][k] for k in identity(PARENT_ALIAS.lstat())}
    assert os.readlink(PARENT_ALIAS) == result['parent_alias_before']['target']
    result['verified_all_before_source_unlink'] = True
    phase('remove-verified-original-copy')
    cleanup_started = True
    for name, metadata in before['files'].items():
        p = SWAP / name
        assert identity(p.lstat()) == {k: metadata[k] for k in identity(p.lstat())}
        p.unlink(); result['source_unlinks'] += 1
    for name in reversed(list(before['directories'])): (SWAP / name).rmdir()
    sync_dir(SOURCE.parent)
    final = inventory(DEST); write_inventory('destination_final', final)
    assert logical(final) == logical(before)
    result['parent_alias_after'] = {'target': os.readlink(PARENT_ALIAS), **identity(PARENT_ALIAS.lstat())}
    assert result['parent_alias_after'] == result['parent_alias_before']
    result['status'] = 'passed'; result['old_path_symlink_target'] = os.readlink(SOURCE); result['original_backup_absent'] = not SWAP.exists()
except BaseException as error:
    result['status'] = 'failed'; result['error'] = repr(error)
    if exchanged and not cleanup_started:
        try: exchange(); result['rollback_to_original'] = True
        except BaseException as rollback: result['rollback_error'] = repr(rollback)
    result['original_source_retained_or_verified_destination'] = SOURCE.exists() or DEST.exists()
finally:
    signal.alarm(0)
    result['after'] = resources(); result['elapsed_s_before_final_receipt'] = time.monotonic() - START
    result['within_cap_lower_bound'] = result['elapsed_s_before_final_receipt'] <= 180
    persist()
    terminal = {'status': result['status'], 'post_receipt_wall_s': time.monotonic() - START, 'source_symlink': SOURCE.is_symlink(), 'destination_exists': DEST.is_dir(), 'receipt_sha256': hashlib.sha256((OUT / 'receipt.json').read_bytes()).hexdigest(), 'within_cap_actual_post_receipt': time.monotonic() - START <= 180}
    print(json.dumps(terminal), flush=True)
