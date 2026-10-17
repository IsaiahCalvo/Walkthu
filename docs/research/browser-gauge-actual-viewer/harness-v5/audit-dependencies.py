"""Read-only recovery audit after unpublished complete link materialization.

Original failed helper/output are retained; this does not turn them into a pass.
Stream fresh metadata rows so the same512MiB bound does not need a giant string.
"""
import time
START=time.monotonic()
import json,hashlib,os,resource
from pathlib import Path
M=1024**2
resource.setrlimit(resource.RLIMIT_AS,(512*M,512*M));resource.setrlimit(resource.RLIMIT_FSIZE,(128*M,128*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{3})
root=Path('/tmp/walkthu-browser-gauge-actual-viewer-v5');source=Path('/tmp/walkthu-browser-gauge-actual-viewer');old_path=Path('/tmp/walkthu-browser-gauge-dependencies/dependencies.json');out=Path('/tmp/walkthu-browser-gauge-v5-dependency-audit');assert not out.exists();out.mkdir(mode=0o700)
def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def meta(p):
 s=p.stat();return{k:getattr(s,k)for k in ['st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns','st_nlink']}
def guard():
 assert time.monotonic()-START<175
 s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 assert sum(int(s[k])for k in ['anon','shmem','kernel'])+1024**3<15*1024**3
 assert not any(int(e[k])for k in ['oom','oom_kill','oom_group_kill'])
 for d,floor in [('/tmp',672*M),('/workspace',128*M)]:
  v=os.statvfs(d);assert v.f_bavail*v.f_frsize>=floor
count=0;total=0;links=[];failure=None
try:
 guard();old=json.loads(old_path.read_bytes());expected={str(root/Path(x['target']).relative_to(source)):x for x in old['files']};observed=set()
 for rel in ['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
  for base,dirs,files in os.walk(root/rel,followlinks=False):
   for n in dirs+files:
    p=Path(base)/n
    if p.is_symlink():
     target=p.resolve(strict=True);assert target.is_relative_to(root);links.append({'path':str(p),'raw':os.readlink(p),'target':str(target)})
    elif p.is_file():observed.add(str(p))
 assert observed==set(expected)and len(observed)==64826 and len(links)==82
 aliases={str(root/Path(k).relative_to(source)):str(root/Path(v).relative_to(source))for k,v in old['aliases'].items()}
 for k,v in aliases.items():assert str(Path(k).resolve(strict=True))==v
 with(out/'dependencies.json').open('x')as f:
  f.write('{"files":[\n')
  for i,(target,row)in enumerate(expected.items()):
   if i%128==0:guard()
   p=Path(target);original=Path(row['target']);before=meta(p);original_before=meta(original)
   assert not p.is_symlink()and all(before[k]==row['stat'][k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])
   assert all(before[k]==original_before[k]for k in ['st_dev','st_ino','st_size','st_mtime_ns'])and before['st_nlink']>=2
   assert sha(p)==row['sha256']and sha(original)==row['sha256']and meta(p)==before and meta(original)==original_before
   record={'source':str(original),'target':target,'bytes':row['bytes'],'sha256':row['sha256'],'stat':before,'shared_inode_observation':'later read-only audit; original failed link-helper source-before metadata unpublished'}
   if i:f.write(',\n')
   json.dump(record,f);count+=1;total+=row['bytes']
  f.write('],"aliases":');json.dump(aliases,f);f.write('}\n');f.flush();os.fsync(f.fileno())
 with(out/'dependency-links.json').open('x')as f:json.dump(links,f,indent=2);f.write('\n')
 guard()
except BaseException as e:failure=repr(e)
receipt={'schema':'walkthu-v5-later-readonly-dependency-audit/v1','status':'passed'if failure is None else'failed','failure':failure,'files':count,'bytes_shared':total,'symlinks':len(links),'elapsed_s':time.monotonic()-START,'original_manifest_sha256':sha(old_path),'dependencies_sha256':sha(out/'dependencies.json')if(out/'dependencies.json').exists()else None,'links_sha256':sha(out/'dependency-links.json')if(out/'dependency-links.json').exists()else None,'original_preparation_status':'FAILED/unpublished; MemoryError under512MiB during whole JSON serialization; no original pass substituted','semantics':'All current target/source bodies and original immutable identity subset checked; same inode intentional, expected earlier ctime/nlink changes not independent-inode evidence; this later audit freezes current full identity for future runtime.'}
with(out/'receipt.json').open('x')as f:json.dump(receipt,f,indent=2);f.write('\n')
print(json.dumps(receipt));raise SystemExit(0 if failure is None else 1)
