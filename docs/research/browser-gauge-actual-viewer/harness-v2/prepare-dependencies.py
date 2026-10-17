"""Copy explicitly installed dependencies into a new isolated full-source checkout.

No package manager, downloads, original-output changes, or hardlinks. Preserve
each copied body and its source digest externally; exclude only generated Vite
caches. The React Native WebView installed alias is dereferenced into an owned
copy because Turbopack cannot resolve packages outside its root.
"""
import time
START = time.monotonic()
import argparse, hashlib, json, os, shutil, stat, subprocess
from pathlib import Path

q = argparse.ArgumentParser()
q.add_argument('--root', required=True, type=Path)
q.add_argument('--installed', required=True, type=Path)
q.add_argument('--output', required=True, type=Path)
a = q.parse_args()
assert a.root.is_dir() and not a.output.exists()
a.output.mkdir(mode=0o700)
records = []
omitted = []
M = 1024**2

def sha(p):
    with Path(p).open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()

def limits():
    assert time.monotonic() - START < 115, 'copy work cap115s'
    s = dict(x.split() for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    e = dict(x.split() for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    assert not any(int(e[k]) for k in ('oom','oom_kill','oom_group_kill'))
    assert sum(int(s[k]) for k in ('anon','shmem','kernel')) < 15*1024**3
    for p, floor in [('/tmp',512*M),('/workspace',128*M)]:
        v = os.statvfs(p); assert v.f_bavail*v.f_frsize >= floor

def copy_file(src, dst):
    if len(records) % 128 == 0: limits()
    before = Path(src).stat()
    shutil.copy2(src, dst)
    source = sha(src); target = sha(dst)
    after = Path(src).stat(); own = Path(dst).stat()
    assert (before.st_ino,before.st_size,before.st_mtime_ns,before.st_ctime_ns)==(after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns)
    assert source == target and (before.st_dev,before.st_ino)!=(own.st_dev,own.st_ino)
    records.append({'source':str(src),'target':str(dst),'bytes':own.st_size,'sha256':target,
                    'stat':{k:getattr(own,k) for k in ('st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns')}})
    return str(dst)

def ignore(src, names):
    refused = set(names) & {'.vite','.vite-temp'}
    omitted.extend(str(Path(src)/n) for n in refused)
    return refused

result = {'schema':'walkthu-isolated-installed-copy/v1','status':'pending'}
(a.output/'receipt.json').write_text(json.dumps(result)+'\n')
try:
    for relative in ['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
        limits(); target = a.root/relative; assert not target.exists()
        shutil.copytree(a.installed/relative,target,symlinks=True,copy_function=copy_file,ignore=ignore)
    webview = a.root/'node_modules/react-native-webview'
    assert webview.is_symlink()
    original = webview.resolve(strict=True)
    assert original == Path('/workspace/scratch/indoor-native-apk/node_modules/react-native-webview')
    webview.unlink()  # Only this fresh copy's own symlink; original is untouched.
    shutil.copytree(original,webview,symlinks=True,copy_function=copy_file,ignore=ignore)
    aliases = {}
    for relative in ['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
        base = a.root/relative
        scope = base/'@walkthrough'
        scope.mkdir(exist_ok=True)
        for name,directory in [('web','apps/web'),('mobile','apps/mobile'),('shared','packages/shared')]:
            p = scope/name
            if p.is_symlink(): p.unlink()
            assert not p.exists()
            p.symlink_to(a.root/directory,target_is_directory=True)
            aliases[str(p)] = str(p.resolve(strict=True))
        for directory,dirs,files in os.walk(base,followlinks=False):
            for name in dirs+files:
                p = Path(directory)/name
                if p.is_symlink():
                    resolved = p.resolve(strict=True)
                    assert resolved.is_relative_to(a.root), ('external installed alias',str(p),str(resolved))
    limits()
    manifest = {'files':records,'aliases':aliases,'omitted_generated_caches':omitted}
    (a.output/'dependencies.json').write_text(json.dumps(manifest,indent=2)+'\n')
    result.update(status='passed',regular_files=len(records),bytes=sum(r['bytes'] for r in records),manifest_sha256=sha(a.output/'dependencies.json'),aliases=aliases,omitted_generated_cache_count=len(omitted))
except BaseException as e:
    result.update(status='failed',failure=repr(e),copied_regular_files=len(records))
    (a.output/'partial-files.json').write_text(json.dumps(records,indent=2)+'\n')
result['elapsed_s'] = time.monotonic()-START
(a.output/'receipt.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
raise SystemExit(0 if result['status']=='passed' else 1)
