"""Read-only v20 body/alias/ref/process audit. Never moves or deletes any path."""
import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,re,resource,signal,stat,subprocess,sys
from pathlib import Path
from policy import GuardSchedule,metadata_stamp,body_facts,require_same_body_and_metadata,command_observation,fresh_admission
ROOT=Path('/workspace/scratch/indoor-runtime');HERE=Path(__file__).resolve().parent;M=1024**2
PROPOSAL_SHA='5a76aec3fd756cdf6903faa1af479bf3c44d99bcd0cdb1f433fa5716238f75c7'
DATA={'.csv','.json','.jsonl','.bin','.npz','.npy','.pdf','.png','.jpg','.jpeg','.heic','.rgb','.zip','.wasm','.so','.a','.o','.apk','.mp4'}
POLICY_SHA='8343c04b2707c41ecf3fc071a09d547890ef1148592cd287d7a8a8be88551f9c'
ACTIVE=[] # Filled only by explicit fresh root/owner capture, never an old static list.

def under(value,prefix):return value==prefix or value.startswith(prefix+'/')
def protected(rel,size):return size>=256*1024 or Path(rel).suffix.lower()in DATA
def reverse_blobs(root_index):
 result={}
 for p,(_,oid)in root_index.items():result.setdefault(oid,[]).append(p)
 return {oid:sorted(names)for oid,names in result.items()}
def path_mentions(data,paths):
 # Exact prefix boundary, not another checkout whose name merely starts alike.
 return [p for p in paths if re.search(re.escape(p.encode())+rb'(?=$|[/\x00\s"\'\),:;])',data)]
def scan_source(rel):
 p=Path(rel)
 if any(x in p.parts for x in ('results','node_modules','build','prepared','prepared-v2-current','vendor','fixtures','data','datasets')):return False
 if rel.startswith('docs/'):
  return any(rel.startswith('docs/research/'+x+'/')for x in ('indoor-current-app-gate-v19','indoor-final-gate-v18'))and p.suffix in('.py','.json','.mjs')
 if not any(rel.startswith(x+'/')for x in('apps','packages','scripts','experiments')):return False
 if p.suffix in('.ts','.tsx','.mts','.js','.mjs','.cjs','.py','.kt','.java','.cpp','.cc','.h','.hpp','.gradle','.cmake','.c'):return True
 return p.suffix=='.json'and any(x in p.name.lower()for x in('plan','freeze','binding','admission','manifest','source-inventory'))
def main():
 q=argparse.ArgumentParser(description=__doc__);q.add_argument('--source-sha256',required=True);q.add_argument('--output',required=True);q.add_argument('--fresh-capture',required=True);q.add_argument('--fresh-capture-sha256',required=True);a=q.parse_args()
 assert hashlib.sha256(Path(__file__).read_bytes()).hexdigest()==a.source_sha256
 raw=(HERE/'proposal.json').read_bytes();assert hashlib.sha256(raw).hexdigest()==PROPOSAL_SHA;proposal=json.loads(raw);paths=[x['path']for x in proposal['selected']]
 capture_raw=Path(a.fresh_capture).read_bytes();assert len(capture_raw)<=262144 and hashlib.sha256(capture_raw).hexdigest()==a.fresh_capture_sha256;capture=json.loads(capture_raw);ACTIVE[:]=fresh_admission(capture,proposal['selected'],time.time());joint_forecast=capture['joint_forecast_bytes']
 resource.setrlimit(resource.RLIMIT_AS,(128*M,128*M));resource.setrlimit(resource.RLIMIT_FSIZE,(16*M,16*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0));os.sched_setaffinity(0,{2});assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
 out=Path(a.output);assert str(out).startswith('/workspace/scratch/indoor-capacity-guest-v20-repair-external/')and not out.exists()and not any(x.is_symlink()for x in out.parents);out.mkdir(parents=True,mode=0o700)
 r={'schema':'walkthu-v20-readonly-fullguard/v2','status':'failed-or-unknown','source_sha256':a.source_sha256,'proposal_sha256':PROPOSAL_SHA,'actions':[],'external_actual_exit_and_wall_required':True,'no_reclamation_claim':True,'candidates':[],'groups':[],'samples':[],'git_commands':[],'fresh_capture_sha256':a.fresh_capture_sha256};base=None;last=0;child=None;manifest=None;schedule=GuardSchedule(START)
 def guard(force=False):
  nonlocal base,last
  if not schedule.due(force):return
  s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());oom={k:int(e[k])for k in ('oom','oom_kill','oom_group_kill')};used=sum(int(s[k])for k in ('anon','shmem','kernel'));free={p:os.statvfs(p).f_bavail*os.statvfs(p).f_frsize for p in ('/tmp','/workspace')}
  if base is None:base=oom
  assert not any(oom.values())and oom==base and used+joint_forecast<15*1024**3,'fresh-joint-forecast/OOM'
  assert free['/tmp']>=512*M and free['/workspace']>=128*M,'diskfloor'
  assert sum(x.stat().st_size for x in out.iterdir()if x.is_file())<=16*M,'output16MiB'
  now=time.monotonic()
  if now-last>=.5:r['samples'].append({'elapsed_s':now-START,'conservative_bytes':used,'joint_forecast_bytes':joint_forecast,'oom':oom,'free':free});last=now
  assert hashlib.sha256((HERE/'proposal.json').read_bytes()).hexdigest()==PROPOSAL_SHA
  assert hashlib.sha256(Path(__file__).read_bytes()).hexdigest()==a.source_sha256,'audit-source-drift'
  assert Path(a.fresh_capture).read_bytes()==capture_raw,'fresh-capture-byte-drift'
  assert hashlib.sha256((HERE/'policy.py').read_bytes()).hexdigest()==POLICY_SHA,'repair-policy-source-drift'
  schedule.complete();r['guard_schedule']=schedule.facts()
 def absent(g):
  try:os.killpg(g,0);return False
  except ProcessLookupError:return True
  except OSError:return 'UNKNOWN'
 def command(cwd,*args):
  nonlocal child
  guard(force=True);at=time.monotonic();argv=['git','--no-optional-locks','-C',str(cwd),*args];err=b'';b=b''
  child=subprocess.Popen(argv,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'});r['groups'].append(child.pid)
  try:
   while True:
    try:b,err=child.communicate(timeout=.5);break
    except subprocess.TimeoutExpired:guard();assert time.monotonic()-at<15,'git15'
   observation=command_observation(str(args[0]),argv,child.returncode,time.monotonic()-at,err)
   assert observation['status']=='observed-zero-within-cap','git-'+observation['status']
   assert absent(child.pid)is True,'git-group-residue';guard(force=True);return b
  finally:
   if child.poll()is None:os.killpg(child.pid,signal.SIGKILL);b,err=child.communicate(timeout=2)
   observation=command_observation(str(args[0]),argv,child.returncode,time.monotonic()-at,err)
   observation['group']=child.pid;r['git_commands'].append(observation)
   diagnostic=out/('git-'+str(len(r['git_commands'])).zfill(3)+'.stderr-prefix');diagnostic.write_bytes(err[:8192]);observation['stderr_prefix_file']=diagnostic.name
   child=None
 def tree(cwd):
  rows={}
  for item in command(cwd,'ls-tree','-r','-z','HEAD').split(b'\0'):
   if item:
    meta,name=item.split(b'\t',1);mode,kind,oid=meta.decode().split();assert kind=='blob';rows[os.fsdecode(name)]=(mode,oid)
  return rows
 def blob(f,oid):
  guard();s=f.lstat();stamp=metadata_stamp(s);assert s.st_uid==os.getuid()and stat.S_ISREG(s.st_mode)and s.st_nlink==1,'regular-independent-file'
  h=hashlib.sha1(('blob '+str(s.st_size)+'\0').encode());h2=hashlib.sha256()
  with f.open('rb')as stream:
   while b:=stream.read(512*1024):h.update(b);h2.update(b);guard()
  t=f.lstat();assert stamp==metadata_stamp(t)and h.hexdigest()==oid,'working-body-vs-Git-drift'
  return body_facts(s,h2.hexdigest())
 def process_refs():
  hits=[];unknown=[];zombies=0;checked=0
  for p in Path('/proc').glob('[0-9]*'):
   try:fields=(p/'stat').read_text().rsplit(') ',1)[1].split()
   except OSError:continue
   if fields[0]=='Z':zombies+=1;continue
   checked+=1;denied=[]
   def check(kind,value):
    for target in paths:
     if value==target or target+'/'in value or target+'\0'in value:hits.append({'pid':int(p.name),'start_ticks':fields[19],'kind':kind,'candidate':target})
   for key in ('cwd','exe'):
    try:check(key,os.readlink(p/key))
    except PermissionError:denied.append(key)
    except OSError:pass
   try:check('cmdline',(p/'cmdline').read_bytes().decode(errors='replace'))
   except PermissionError:denied.append('cmdline')
   except OSError:pass
   try:fds=list((p/'fd').iterdir())
   except PermissionError:denied.append('fd');fds=[]
   except OSError:fds=[]
   for fd in fds:
    try:check('fd',os.readlink(fd))
    except PermissionError:denied.append('fd')
    except OSError:pass
   try:
    for line in(p/'maps').read_text().splitlines():
     cols=line.split(maxsplit=5)
     if len(cols)==6:check('maps',cols[-1])
   except PermissionError:denied.append('maps')
   except OSError:pass
   if denied:
    try:unknown.append({'pid':int(p.name),'uid':p.stat().st_uid,'fields':sorted(set(denied))})
    except OSError:pass
  return {'matches':hits,'unreadable':unknown,'new_unreadable_holds':any(x['uid']!=0 or x['pid']not in(221,274)for x in unknown),'checked_live':checked,'zombies_not_live_readers':zombies,'global_absence_claimed':False}
 def current_plan_refs():
  roots=[Path(x)for x in ACTIVE]
  hits=[];unknown=[];count=0;total=0;ledger=hashlib.sha256()
  for w in roots:
   if not w.is_dir():unknown.append({'path':str(w),'reason':'active-source-root-not-materialized'});continue
   try:files=command(w,'ls-files','-z').split(b'\0')
   except Exception as e:unknown.append({'path':str(w),'reason':type(e).__name__});continue
   for rawname in files:
    if not rawname:continue
    rel=os.fsdecode(rawname)
    if not scan_source(rel):continue
    f=w/rel
    if not f.exists():continue # Sparse paths are not currently executable inputs.
    try:
     st=f.lstat();assert stat.S_ISREG(st.st_mode)and not f.is_symlink()and not any(x.is_symlink()for x in f.parents if x!=w and w in x.parents),'source-alias-unknown'
     assert st.st_size<=16*M,'source-file-scan-cap'
     data=f.read_bytes();guard();total+=len(data);assert total<=1024*M,'source-plan-scan-total-cap'
     digest=hashlib.sha256(data).hexdigest();ledger.update((str(f)+'\0'+digest+'\n').encode());count+=1
     found=path_mentions(data,paths)
     if found:hits.append({'path':str(f),'sha256':digest,'candidates':found,'classification':'requires-current-vs-historical-root-review'})
    except Exception as e:unknown.append({'path':str(f),'reason':str(e)[:100]})
  return {'hits':hits,'unknown':unknown,'scanned_files':count,'scanned_bytes':total,'inventory_sha256':ledger.hexdigest(),'scope':'tracked materialized source and named plan metadata in declared active roots; excludes results/raw/cache/fixtures, no global scan'}
 def aliases():
  observed={};inbound=[];scans=[]
  def add(p):
   s=p.lstat();target=str(p.resolve());row={'path':str(p),'link':os.readlink(p),'target':target,'device':s.st_dev,'inode':s.st_ino,'uid':s.st_uid,'mode':s.st_mode,'mtime_ns':s.st_mtime_ns};observed[str(p)]=row
   for c in paths:
    if under(target,c):inbound.append({**row,'candidate':c})
  for line in command(ROOT,'worktree','list','--porcelain').decode().splitlines():
   if line.startswith('worktree '):
    w=Path(line[9:])
    for rel in ('node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules'):
     p=w/rel
     if p.is_symlink():add(p)
     elif(p/'@walkthrough').is_dir()and not(p/'@walkthrough').is_symlink():
      for v in(p/'@walkthrough').iterdir():
       if v.is_symlink():add(v)
  refs={'external_source_alias_scan':capture['external_alias_scopes']} # Fresh scope, never silently reuse v15 scope definitions.
  for spec in refs['external_source_alias_scan']:
   stack=[(Path(spec['path']),0)];count=0
   while stack:
    p,depth=stack.pop()
    if p.is_symlink():items=[p]
    elif p.is_dir():items=list(p.iterdir())
    else:items=[]
    for v in items:
     count+=1;assert count<20000,'external-alias-scope-cap'
     if v.is_symlink():add(v)
     elif depth<spec['max_depth']and v.is_dir():stack.append((v,depth+1))
   scans.append({'path':spec['path'],'depth':spec['max_depth'],'entries':count})
  return {'aliases':sorted(observed.values(),key=lambda x:x['path']),'inbound':inbound,'external_scans':scans}
 try:
  guard(force=True);r['root_before']=command(ROOT,'rev-parse','HEAD').decode().strip();assert r['root_before']==capture['root_HEAD'],'fresh-root-HEAD-drift';assert command(ROOT,'rev-parse','--show-object-format').strip()==b'sha1';root_tree=tree(ROOT);root_blobs=reverse_blobs(root_tree);r['current_plan_references']=current_plan_refs();r['process_before']=process_refs();r['aliases_before']=aliases();protected_copies={};all_body=[]
  manifest=(out/'bodies.jsonl').open('x')
  for c in proposal['selected']:
   guard();p=Path(c['path']);entry={'path':str(p),'head':c['head'],'branch':c['branch'],'holds':[],'root_duplicate_missing_protected':[],'historical_code_without_current_root_duplicate':[],'materialized':0};r['candidates'].append(entry)
   try:
    assert p==p.resolve()and p.is_dir()and p.stat().st_uid==os.getuid(),'candidate-root'
    assert command(p,'rev-parse','HEAD').decode().strip()==c['head']and command(p,'symbolic-ref','HEAD').decode().strip()==c['branch']and command(ROOT,'rev-parse',c['branch']).decode().strip()==c['head'],'refs'
    status=command(p,'status','--porcelain','--ignored=matching','--untracked-files=all').decode().splitlines();assert status==c['status'],'clean-or-ignored-drift'
    sparse=command(p,'rev-parse','--git-path','info/sparse-checkout').decode().strip();sp=Path(sparse)
    if not sp.is_absolute():sp=p/sp
    entry['restore']={'argv':['git','-C',str(ROOT),'worktree','add',str(p),c['branch'].removeprefix('refs/heads/')],'sparse_patterns':None}
    if sp.exists():
     assert sp.is_file()and not sp.is_symlink()and sp.stat().st_size<=65536
     entry['restore']['sparse_patterns']=sp.read_text();entry['restore']['sparse_patterns_sha256']=hashlib.sha256(sp.read_bytes()).hexdigest()
    tracked=tree(p);entry['tracked_total']=len(tracked);allowed_alias={x['path']:x for x in c['status_member_metadata']};actual=[];dirs=[];aliases_seen=[];stack=[p]
    while stack:
     directory=stack.pop();ds=directory.lstat();dirs.append([str(directory.relative_to(p)),ds.st_dev,ds.st_ino,ds.st_mode,ds.st_mtime_ns,ds.st_uid])
     for e in os.scandir(directory):
      f=Path(e.path);rel=str(f.relative_to(p));s=f.lstat()
      if rel=='.git':continue
      if stat.S_ISLNK(s.st_mode):
       assert rel in allowed_alias and os.readlink(f)==allowed_alias[rel]['target']and not any(under(str(f.resolve()),v)for v in paths),'unexpected-or-inbound-alias';aliases_seen.append(rel);continue
      if stat.S_ISDIR(s.st_mode):stack.append(f);continue
      assert stat.S_ISREG(s.st_mode)and rel in tracked and tracked[rel][0]in('100644','100755'),'unexpected-nonsource-member';actual.append(rel)
    assert set(aliases_seen)==set(allowed_alias),'missing-outbound-alias'
    parents={'.'}
    for rel in actual+aliases_seen:parents.update(str(x)for x in Path(rel).parents)
    assert all(x[0]in parents for x in dirs),'unexpected-empty/cache-directory'
    entry['directory_inventory']=dirs
    for rel in sorted(actual):
     oid=tracked[rel][1];facts=blob(p/rel,oid);copies=root_blobs.get(oid,[]);copy=next((x for x in copies if(ROOT/x).is_file()and not(ROOT/x).is_symlink()and not any(v.is_symlink()for v in(ROOT/x).parents if v!=ROOT and ROOT in v.parents)),None)
     if copy is not None:
      if copy not in protected_copies:protected_copies[copy]=(oid,blob(ROOT/copy,oid))
      assert protected_copies[copy][1][1]==facts[1],'root-duplicate-sha'
     elif protected(rel,facts[0]):entry['root_duplicate_missing_protected'].append({'path':rel,'blob':oid,'bytes':facts[0]})
     else:entry['historical_code_without_current_root_duplicate'].append({'path':rel,'blob':oid,'bytes':facts[0]})
     manifest.write(json.dumps([str(p),rel,oid,*facts,copy],separators=(',',':'))+'\n');entry['materialized']+=1;all_body.append((p/rel,oid,facts))
    assert entry['materialized']==c['tracked_regular_files'],'materialized-denominator-drift'
    if entry['root_duplicate_missing_protected']:entry['holds'].append('protected-data-like-root-duplicate-missing')
    if entry['historical_code_without_current_root_duplicate']:entry['holds'].append('historical-source-integration-root-review-required')
    entry['source_bodies_verified']=True
   except(BaseException)as e:
    entry['holds'].append(type(e).__name__+':'+str(e)[:150]);guard()
   manifest.flush()
  manifest.close()
  # Actual independent postchecks: source bytes, root duplicate bytes, refs/status,
  # alias identities and readable process scopes, not just cached in-memory hashes.
  guard(force=True)
  for f,oid,first_facts in all_body:require_same_body_and_metadata(first_facts,blob(f,oid))
  guard(force=True)
  for rel,(oid,facts)in protected_copies.items():assert blob(ROOT/rel,oid)==facts,'root-post-drift'
  for c in proposal['selected']:
   p=Path(c['path']);entry=next(x for x in r['candidates']if x['path']==str(p))
   if 'directory_inventory'in entry:
    actual_dirs=[];stack=[p]
    while stack:
     d=stack.pop();st=d.lstat();actual_dirs.append([str(d.relative_to(p)),st.st_dev,st.st_ino,st.st_mode,st.st_mtime_ns,st.st_uid])
     for f in os.scandir(d):
      if f.is_dir(follow_symlinks=False):stack.append(Path(f.path))
    assert sorted(actual_dirs)==sorted(entry['directory_inventory']),'directory-post-drift'
   assert command(p,'rev-parse','HEAD').decode().strip()==c['head']and command(p,'symbolic-ref','HEAD').decode().strip()==c['branch']and command(ROOT,'rev-parse',c['branch']).decode().strip()==c['head'];assert command(p,'status','--porcelain','--ignored=matching','--untracked-files=all').decode().splitlines()==c['status']
  r['root_duplicates_verified']=len(protected_copies);r['source_body_pre_post_held']=True;r['root_body_pre_post_held']=True;r['process_after']=process_refs();r['aliases_after']=aliases();assert r['aliases_before']==r['aliases_after'],'alias-drift'
  r['root_after']=command(ROOT,'rev-parse','HEAD').decode().strip();r['root_HEAD_held']=r['root_before']==r['root_after'];r['status']='completed-readonly-audit-with-holds'if not r['root_HEAD_held']or r['current_plan_references']['hits']or r['current_plan_references']['unknown']or any(x['holds']for x in r['candidates'])or r['process_before']['matches']or r['process_before']['new_unreadable_holds']or r['process_after']['matches']or r['process_after']['new_unreadable_holds']or r['aliases_after']['inbound']else'completed-readonly-guards-no-action'
 except BaseException as e:r.update(error_class=type(e).__name__,error=str(e)[:220])
 finally:
  if manifest is not None and not manifest.closed:manifest.flush();manifest.close()
  if child is not None and child.poll()is None:os.killpg(child.pid,signal.SIGKILL);child.communicate(timeout=2)
  r['group_absence']={str(g):absent(g)for g in r['groups']};r['elapsed_before_receipt_s']=time.monotonic()-START
  if not all(x is True for x in r['group_absence'].values()):r['status']='failed-or-unknown'
  try:guard(force=True)
  except BaseException as e:r.update(status='failed-or-unknown',final_error=str(e)[:160])
  if(out/'bodies.jsonl').exists():
   h=hashlib.sha256()
   with(out/'bodies.jsonl').open('rb')as stream:
    while b:=stream.read(512*1024):h.update(b)
   r['manifest']={'bytes':(out/'bodies.jsonl').stat().st_size,'sha256':h.hexdigest()}
  (out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 try:
  guard(force=True);os.set_blocking(1,False);b=(json.dumps({'status':r['status'],'receipt':str(out/'receipt.json'),'sha256':hashlib.sha256((out/'receipt.json').read_bytes()).hexdigest(),'checked_elapsed_s':time.monotonic()-START,'actions':[]})+'\n').encode();assert os.write(1,b)==len(b);guard(force=True)
 except BaseException:return 1
 return 0 if r['status'].startswith('completed-readonly')else 1
if __name__=='__main__':raise SystemExit(main())
