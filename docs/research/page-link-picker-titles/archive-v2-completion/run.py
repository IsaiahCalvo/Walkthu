import time
START=time.monotonic()
import hashlib,json,os,resource,shutil,stat,sys
from pathlib import Path
S=Path('/tmp/walkthu-page-link-title-check-d949a5e8-v2');D=Path('/workspace/scratch/walkthu-page-link-title-check-d949a5e8-v2-preserved');O=Path('/workspace/scratch/indoor-page-link-picker-titles/docs/research/page-link-picker-titles/archive-v2-completion');O.mkdir();M=1024**2
os.sched_setaffinity(0,{1});resource.setrlimit(resource.RLIMIT_AS,(128*M,128*M));resource.setrlimit(resource.RLIMIT_CPU,(25,25));resource.setrlimit(resource.RLIMIT_FSIZE,(8*M,8*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
r={'schema':'walkthu-private-check-directory-archive/v1','status':'failed-or-unknown','source':str(S),'destination':str(D),'global_infrastructure_handles':'UNKNOWN; only readable current UID-owned references scoped','old_global_caches_touched':False,'samples':[]};baseline=None

def guard():
 global baseline
 assert time.monotonic()-START<30,'whole30'
 st=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());ev=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());oom={k:int(ev[k])for k in ('oom','oom_kill','oom_group_kill')};used=sum(int(st[k])for k in ('anon','shmem','kernel'));free={x:os.statvfs(x).f_bavail*os.statvfs(x).f_frsize for x in ('/tmp','/workspace')}
 if baseline is None:baseline=oom
 assert not any(oom.values())and oom==baseline and used+256*M<15*1024**3,'memory/OOM'
 assert free['/workspace']>=128*M,'workspace128'
 r['samples'].append({'elapsed_s':time.monotonic()-START,'conservative_bytes':used,'oom':oom,'free':free})
 return free

def inventory(p):
 rows=[]
 for f in sorted([p,*p.rglob('*')]):
  s=f.lstat();assert s.st_uid==os.getuid()and not stat.S_ISLNK(s.st_mode),'owner/no-alias';rel=str(f.relative_to(p));item={'path':rel,'mode':stat.S_IMODE(s.st_mode),'mtime_ns':s.st_mtime_ns,'uid':s.st_uid,'bytes':s.st_size,'allocated_bytes':s.st_blocks*512}
  if stat.S_ISDIR(s.st_mode):item['kind']='directory'
  else:
   assert stat.S_ISREG(s.st_mode)and s.st_nlink==1,'regular/singlelink';item['kind']='regular';hh=hashlib.sha256()
   with f.open('rb')as stream:
    while b:=stream.read(512*1024):hh.update(b)
   item['sha256']=hh.hexdigest()
  rows.append(item)
  if len(rows)%128==0:guard()
 return rows

def same(a,b):
 return [{k:v for k,v in x.items()if k!='allocated_bytes'and not(x['kind']=='directory'and k=='bytes')}for x in a]==[{k:v for k,v in x.items()if k!='allocated_bytes'and not(x['kind']=='directory'and k=='bytes')}for x in b]

def scoped_refs():
 hits=[];unknown=[];zombies=0
 for p in Path('/proc').glob('[0-9]*'):
  try:uid=p.stat().st_uid
  except FileNotFoundError:continue
  if uid!=os.getuid():continue
  try:
   state=(p/'stat').read_text().rsplit(') ',1)[1].split()[0]
   if state=='Z':zombies+=1;continue
   links=[p/'cwd',p/'exe',*list((p/'fd').iterdir())]
   for f in links:
    try:target=os.readlink(f)
    except FileNotFoundError:continue
    if target==str(S)or target.startswith(str(S)+'/'):hits.append({'pid':int(p.name),'kind':f.name})
   text=(p/'maps').read_text()
   if str(S)in text:hits.append({'pid':int(p.name),'kind':'maps'})
  except (PermissionError,OSError)as e:
   if p.exists():unknown.append({'pid':int(p.name),'error':type(e).__name__})
 assert not hits and not unknown,'owned-reference-or-unknown'
 return {'matches':hits,'unreadable_owned':unknown,'zombie_owned_dead_nonreaders':zombies,'infrastructure_UID0':'UNKNOWN/not an absence claim'}

try:
 r['free_before']=guard();assert S==S.resolve()and D==D.resolve()and D.is_dir()and not D.is_symlink()
 for g in (463239,463290,463392):
  try:os.killpg(g,0);raise AssertionError('old-owned-group-present')
  except ProcessLookupError:pass
 r['owned_groups_absent']=[463239,463290,463392];r['current_reference_scope']=scoped_refs();a=inventory(S)
 assert {x['path']for x in a if'/'not in x['path']}=={'.','plan.json','run.py','receipt.json','one-authored-picker-test.txt','two-file-eslint.txt','node-compile-cache'},'unexpected-top-member'
 assert len(a)==2352 and sum(x['kind']=='regular'for x in a)==2349,'unexpected-member-count'
 old=O.parent/'archive-v2-final';raw=(old/'receipt.json').read_bytes();assert hashlib.sha256(raw).hexdigest()=='522f74e1213b6c2a8bc9691784512b56a4fbfc661cf23ed3c4091553a14d55e0';rb=(old/'source-before.json').read_bytes();assert hashlib.sha256(rb).hexdigest()=='50abecd1b1d3179a783369a15287fcdea45d34713bf7a1f8805960fb153301cf';assert same(a,json.loads(rb)),'original-source-drift';r['prior_failed_receipt_sha256']=hashlib.sha256(raw).hexdigest();r['existing_destination_created_by_bound_previous_copy']=True;(O/'source-before.json').write_text(json.dumps(a,indent=2)+'\n');guard();b=inventory(D);(O/'destination-verified.json').write_text(json.dumps(b,indent=2)+'\n');assert same(a,b),'independent-destination'
 (O/'destination-verified.json').write_text(json.dumps(b,indent=2)+'\n');c=inventory(S);assert same(a,c),'source-drift';r['reference_scope_before_remove']=scoped_refs();guard();r['all_files_verified']=2349;r['independent_copy_verified']=True
 shutil.rmtree(S);assert not S.exists()and not S.is_symlink();r['source_absent']=True;r['destination_complete']=same(b,inventory(D));assert r['destination_complete'];r['free_after']=guard();r['tmp_actual_free_gain_bytes']=r['free_after']['/tmp']-r['free_before']['/tmp'];r['workspace_actual_free_change_bytes']=r['free_after']['/workspace']-r['free_before']['/workspace'];r['status']='passed-independent-private-archive'
except BaseException as e:r.update(error_class=type(e).__name__,error=str(e)[:200])
finally:
 r['elapsed_before_receipt_s']=time.monotonic()-START
 for n in ('source-before.json','destination-verified.json'):
  if(O/n).exists():r[n]={'bytes':(O/n).stat().st_size,'sha256':hashlib.sha256((O/n).read_bytes()).hexdigest()}
 (O/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
try:
 guard();os.set_blocking(1,False);b=(json.dumps({'status':r['status'],'receipt':str(O/'receipt.json'),'sha256':hashlib.sha256((O/'receipt.json').read_bytes()).hexdigest(),'checked_elapsed_s':time.monotonic()-START})+'\n').encode();assert os.write(1,b)==len(b);guard()
except BaseException:sys.exit(1)
sys.exit(0 if r['status']=='passed-independent-private-archive'else 1)
