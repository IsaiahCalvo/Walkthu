"""Materialize exact tracked current source and shared immutable dependency bodies.

Run only after the NEW browser checkout's runtime and postguards are terminal.
Hardlinks intentionally share inodes; expected ctime/nlink changes are recorded.
Original historical manifests are not rewritten. No package manager is run.
"""
import time
START=time.monotonic()
import argparse,hashlib,json,os,shutil,stat,subprocess
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--root',required=True,type=Path);p.add_argument('--main',required=True,type=Path);p.add_argument('--browser',required=True,type=Path);p.add_argument('--dependencies',required=True,type=Path);p.add_argument('--browser-released',action='store_true');p.add_argument('--output',required=True,type=Path);a=p.parse_args();assert a.browser_released and not a.output.exists();root=a.root.resolve();main=a.main.resolve();browser=a.browser.resolve();assert all(x.is_relative_to('/tmp')for x in [root,browser,a.output.resolve()]);a.output.mkdir(mode=0o700)
records=[];source=[];symlinks={};omitted=[];failure=None
M=1024**2

def sha(path):
 with Path(path).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def meta(path):
 s=Path(path).stat();return{k:getattr(s,k)for k in ['st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns','st_nlink']}
def limits():
 assert time.monotonic()-START<175,'materialization work175s'
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 assert not any(int(e[k])for k in ['oom','oom_kill','oom_group_kill'])and sum(int(s[k])for k in ['anon','shmem','kernel'])<15*1024**3
 for d,floor in [('/tmp',512*M),('/workspace',128*M)]:
  v=os.statvfs(d);assert v.f_bavail*v.f_frsize>=floor

def git(path,*args):return subprocess.check_output(['git',*args],cwd=path,text=True,timeout=15).strip()
try:
 limits();assert git(root,'rev-parse','HEAD')==git(main,'rev-parse','HEAD')
 assert not git(main,'status','--porcelain','--untracked-files=all')
 # The freshly added --no-checkout worktree has only Git metadata. Populate its
 # normal index; every body is selected from current main's tracked file list.
 assert not any(x.name!='.git'for x in root.iterdir())
 subprocess.run(['git','read-tree','HEAD'],cwd=root,check=True,timeout=15)
 for i,relative in enumerate(git(main,'ls-files').splitlines()):
  if i%128==0:limits()
  src=main/relative;dst=root/relative;candidate=browser/relative;dst.parent.mkdir(parents=True,exist_ok=True)
  if src.is_symlink():
   dst.symlink_to(os.readlink(src));assert dst.resolve(strict=True).is_relative_to(root);symlinks[str(dst)]=str(dst.resolve(strict=True));continue
  expected=sha(src);link=candidate.is_file()and not candidate.is_symlink()and sha(candidate)==expected
  selected=candidate if link else src;before=meta(selected)
  if link:os.link(selected,dst)
  else:shutil.copy2(selected,dst)
  assert sha(dst)==expected and sha(src)==expected
  after=meta(selected);own=meta(dst)
  assert all(before[k]==after[k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])
  if link:assert own['st_ino']==after['st_ino']and after['st_nlink']==before['st_nlink']+1
  source.append({'relative':relative,'selected':str(selected),'target':str(dst),'sha256':expected,'bytes':own['st_size'],'hardlinked':link,'sourceBefore':before,'sourceAfterLink':after})
 manifest=json.loads(a.dependencies.read_bytes());assert manifest['files']
 # Recreate exact dependency directory structure and internal symlink text, while
 # excluding generated caches. All ordinary installed files remain present.
 allowed=['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']
 expected={str(Path(r['target'])):r for r in manifest['files']}
 seen=set()
 for relative in allowed:
  base=browser/relative;target=root/relative;assert not target.exists();target.mkdir(parents=True)
  for directory,dirs,files in os.walk(base,followlinks=False):
   limits();directory=Path(directory);dest=root/directory.relative_to(browser)
   for name in list(dirs):
    entry=directory/name
    if name in ['.vite','.vite-temp']:
     omitted.append(str(entry));dirs.remove(name);continue
    if entry.is_symlink():dirs.remove(name)
    else:(dest/name).mkdir()
   for name in files+ [name for name in os.listdir(directory)if(directory/name).is_symlink()and(directory/name).is_dir()]:
    entry=directory/name;own=dest/name
    if own.exists()or own.is_symlink():continue
    if entry.is_symlink():
     resolved=entry.resolve(strict=True);assert resolved.is_relative_to(browser),'external browser dependency alias'
     own.symlink_to(root/resolved.relative_to(browser),target_is_directory=entry.is_dir());symlinks[str(own)]=str(root/resolved.relative_to(browser));continue
    row=expected.get(str(entry));assert row is not None,'unrecorded installed regular body '+str(entry)
    before=meta(entry);assert sha(entry)==row['sha256'];os.link(entry,own);after=meta(entry);assert sha(own)==row['sha256']
    assert all(before[k]==after[k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])and after['st_nlink']==before['st_nlink']+1
    records.append({'source':str(entry),'target':str(own),'bytes':after['st_size'],'sha256':row['sha256'],'sourceBefore':before,'sourceAfterLink':after,'stat':{k:v for k,v in after.items()if k!='st_nlink'}});seen.add(str(entry))
 assert seen==set(expected),'dependency inventory coverage'
 aliases={}
 for relative in allowed:
  scope=root/relative/'@walkthrough';scope.mkdir(exist_ok=True)
  for name,directory in [('web','apps/web'),('mobile','apps/mobile'),('shared','packages/shared')]:
   alias=scope/name
   if alias.is_symlink():alias.unlink() # Only a fresh own alias, never browser paths.
   assert not alias.exists();alias.symlink_to(root/directory,target_is_directory=True);aliases[str(alias)]=str(root/directory);symlinks[str(alias)]=str(root/directory)
 for alias,target in symlinks.items():assert str(Path(alias).resolve(strict=True))==str(Path(target).resolve(strict=True))and Path(alias).resolve().is_relative_to(root)
 for row in records:assert sha(row['source'])==row['sha256']and sha(row['target'])==row['sha256']
 for row in source:assert sha(row['target'])==row['sha256']and sha(row['selected'])==row['sha256']
 assert not git(root,'status','--porcelain','--untracked-files=all');limits()
except BaseException as e:failure=repr(e)
(a.output/'dependencies.json').write_text(json.dumps({'files':records,'aliases':symlinks,'omitted_generated_caches':omitted},indent=2)+'\n')
(a.output/'source-materialization.json').write_text(json.dumps(source,indent=2)+'\n')
receipt={'schema':'walkthu-current-source-hardlink-materialization/v1','status':'passed'if failure is None else'failed','failure':failure,'sourceHead':git(root,'rev-parse','HEAD'),'browserHead':git(browser,'rev-parse','HEAD'),'sourceBodies':len(source),'sameHashLinkedSourceBodies':sum(x['hardlinked']for x in source),'sourceBytes':sum(x['bytes']for x in source),'installedRegularBodies':len(records),'installedBytesShared':sum(x['bytes']for x in records),'dependencyManifestSha256':sha(a.output/'dependencies.json'),'sourceManifestSha256':sha(a.output/'source-materialization.json'),'originalBrowserManifestSha256':sha(a.dependencies),'elapsedSeconds':time.monotonic()-START,'limits':['Same-inode links intentionally share bodies; expected ctime/nlink changes are recorded per source, old manifests unchanged.','Installed/source bodies were checked; no independent inode or immutable-mount claim.','No install/postinstall/config or source edits, no existing output or protected old path retirement.']}
(a.output/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt),flush=True);raise SystemExit(0 if failure is None else 1)
