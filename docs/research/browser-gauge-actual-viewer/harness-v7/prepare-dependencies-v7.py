"""Link immutable dependency bodies from the released NEW browser copy only.

Historical manifests/output stay unchanged. ctime/nlink changes from adding own
links are recorded explicitly; no package manager/postinstall/cache runs.
"""
import time
START=time.monotonic()
import argparse,hashlib,json,os,resource,stat
from pathlib import Path
M=1024**2
resource.setrlimit(resource.RLIMIT_AS,(512*M,512*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(128*M,128*M));
p=argparse.ArgumentParser();p.add_argument('--root',required=True,type=Path);p.add_argument('--source',required=True,type=Path);p.add_argument('--manifest',required=True,type=Path);p.add_argument('--output',required=True,type=Path);p.add_argument('--source-released',action='store_true');p.add_argument('--cpu',required=True,type=int);p.add_argument('--other-bytes',required=True,type=int);p.add_argument('--deadline',required=True,type=float);a=p.parse_args();assert a.source_released;os.sched_setaffinity(0,{a.cpu});assert a.other_bytes>=0
root=a.root.resolve();source=a.source.resolve();assert str(root)=='/tmp/walkthu-browser-gauge-actual-viewer-v7b'and str(source)=='/tmp/walkthu-browser-gauge-actual-viewer-v6';assert not a.output.exists()and a.output.parent.resolve().is_relative_to(Path('/dev/shm'));a.output.mkdir(mode=0o700)
record_count=0;record_bytes=0;links=[];failure=None;log=(a.output/'dependencies.json').open('x');log.write('{"files":[\n')

def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def meta(p):
 s=Path(p).stat();return{k:getattr(s,k)for k in ['st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns','st_nlink']}
def guard():
 assert time.monotonic()<a.deadline,'shared source+links work deadline'
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 assert sum(int(s[k])for k in ['anon','shmem','kernel','file_dirty','file_writeback','unevictable'])+a.other_bytes+1024**3<15*1024**3
 assert not any(int(e[k])for k in ['oom','oom_kill','oom_group_kill'])
 for d,floor in [('/tmp',928*M),('/dev/shm',288*M),('/workspace',128*M)]:
  st=os.statvfs(d);assert st.f_bavail*st.f_frsize>=floor

try:
 guard();assert sum(int(x.split()[1])for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()if x.split()[0]in ['anon','shmem','kernel','file_dirty','file_writeback','unevictable'])+512*M+a.other_bytes+1024**3<15*1024**3;manifest_bytes=a.manifest.read_bytes();assert hashlib.sha256(manifest_bytes).hexdigest()=='aac6c6ee224df4cf4d3f8a33c4e52aefa1fb88871fe3b4aa998e0af12cda3b92','expected source manifest identity BEFORE links';old=json.loads(manifest_bytes);assert old['files'];expected={str(Path(x['target'])):x for x in old['files']};seen=set()
 for relative in ['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
  base=source/relative;target=root/relative;assert not target.exists();target.mkdir(parents=True)
  for directory,dirs,files in os.walk(base,followlinks=False):
   guard();directory=Path(directory);dest=root/directory.relative_to(source)
   for name in list(dirs):
    entry=directory/name
    if name in ['.vite','.vite-temp']:dirs.remove(name);continue
    if entry.is_symlink():dirs.remove(name)
    else:(dest/name).mkdir()
   symlink_dirs=[name for name in os.listdir(directory)if(directory/name).is_symlink()and(directory/name).is_dir()]
   for name in files+symlink_dirs:
    entry=directory/name;own=dest/name
    if own.exists()or own.is_symlink():continue
    if entry.is_symlink():
     resolved=entry.resolve(strict=True);assert resolved.is_relative_to(source),'external dependency alias'
     own.symlink_to(root/resolved.relative_to(source),target_is_directory=entry.is_dir());links.append({'path':str(own),'raw':os.readlink(own),'target':str(root/resolved.relative_to(source))});continue
    row=expected.get(str(entry));assert row is not None,'unrecorded installed file';before=meta(entry)
    assert sha(entry)==row['sha256']and before['st_size']==row['bytes']
    assert all(before[k]==row['stat'][k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])
    os.link(entry,own);after=meta(entry);assert after['st_nlink']==before['st_nlink']+1
    assert all(before[k]==after[k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])and sha(own)==row['sha256']
    row['_before_link']=(before['st_nlink'],before['st_ctime_ns']);record_count+=1;record_bytes+=row['bytes'];seen.add(str(entry))
 assert seen==set(expected),'complete64826 body closure'
 aliases={}
 for relative in ['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
  scope=root/relative/'@walkthrough';scope.mkdir(exist_ok=True)
  for name,own_relative in [('web','apps/web'),('mobile','apps/mobile'),('shared','packages/shared')]:
   alias=scope/name
   if alias.is_symlink():alias.unlink() # Own fresh alias only, never source aliases.
   assert not alias.exists();alias.symlink_to(root/own_relative,target_is_directory=True);aliases[str(alias)]=str(root/own_relative)
 links=[{'path':x['path'],'raw':os.readlink(x['path']),'target':str(Path(x['path']).resolve(strict=True))}for x in links]
 for x in links:assert Path(x['target']).is_relative_to(root)
 # Revalidate every new target and original body once after all expected
 # link-count/ctime changes. Preserve the historical manifest unchanged.
 for index,(original,old_row)in enumerate(expected.items()):
  if index%128==0:guard()
  target=root/Path(original).relative_to(source);current=meta(target)
  assert sha(target)==old_row['sha256']and sha(original)==old_row['sha256']
  assert meta(original)==current and all(current[k]==old_row['stat'][k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])
  original_nlink,original_ctime=old_row['_before_link']
  record={'target':str(target),'bytes':old_row['bytes'],'sha256':old_row['sha256'],'source_before_nlink':original_nlink,'source_before_ctime_ns':original_ctime,'stat':current}
  if index:log.write(',\n')
  log.write(json.dumps(record))
 guard()
except BaseException as e:failure=repr(e)
log.write('],"aliases":');json.dump(aliases if failure is None else{},log);log.write('}\n');log.flush();os.fsync(log.fileno());log.close()
(a.output/'dependency-links.json').write_text(json.dumps(links,indent=2)+'\n')
receipt={'status':'passed'if failure is None else'failed','failure':failure,'source':str(source),'root':str(root),'files':record_count,'bytes_shared':record_bytes,'symlinks':len(links),'source_manifest_sha256':sha(a.manifest),'dependency_manifest_sha256':sha(a.output/'dependencies.json'),'links_manifest_sha256':sha(a.output/'dependency-links.json'),'elapsed_s':time.monotonic()-START,'shared_work_elapsed_s':time.monotonic()-(a.deadline-175),'shared_work_deadline_monotonic':a.deadline,'limits':'No install/cache/old output write; Expected original new-copy ctime/nlink changed by hardlinks; EVERY recorded stat read after ALL links, including repeated-inode paths. Per-path before nlink/ctime retained; body/path/mtime/identity held. Not independent inodes or an immutable mount.'}
(a.output/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));raise SystemExit(0 if failure is None else 1)
