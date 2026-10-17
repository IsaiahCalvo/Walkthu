#!/usr/bin/env python3
"""Root-authorized ordinary removal of five unpinned frozen completed source worktrees."""
import hashlib,json,os,subprocess,time
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/indoor-runtime')
PROPOSAL=HERE/'capacity-v3.json'
EXPECTED='6493a5ef91a4db47a3641a237a95f61ae1f0f7dd657a5ca12f50c11201bf08d0'
RECEIPT=HERE/'retirement-v3.json'
def git(path,*args):
 return subprocess.check_output(['git','-C',str(path),*args],text=True).strip()
def space():
 return {p:os.statvfs(p).f_bavail*os.statvfs(p).f_frsize for p in ['/workspace','/tmp']}
def instant():return time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
def references(candidate):
 matches=[];unknown=[];zombies=0
 for pid in os.listdir('/proc'):
  if not pid.isdigit():continue
  base='/proc/'+pid
  try:state=Path(base+'/stat').read_text().rsplit(')',1)[1].split()[0]
  except OSError:continue
  if state=='Z':zombies+=1;continue
  denied=[]
  for key in ['cwd','exe']:
   try:t=os.readlink(base+'/'+key)
   except PermissionError:denied.append(key);continue
   except OSError:continue
   if t==candidate or t.startswith(candidate+'/'):matches.append({'pid':int(pid),'kind':key,'path':t})
  try:fds=os.listdir(base+'/fd')
  except PermissionError:denied.append('fd');fds=[]
  except OSError:fds=[]
  for fd in fds:
   try:t=os.readlink(base+'/fd/'+fd)
   except OSError:continue
   if t==candidate or t.startswith(candidate+'/'):matches.append({'pid':int(pid),'kind':'fd:'+fd,'path':t})
  try:
   for line in Path(base+'/maps').read_text().splitlines():
    if candidate+'/' in line:matches.append({'pid':int(pid),'kind':'maps','path':line.split(maxsplit=5)[-1]})
  except PermissionError:denied.append('maps')
  except OSError:pass
  if denied:
   try:uid=os.stat(base).st_uid
   except OSError:continue
   unknown.append({'pid':int(pid),'uid':uid,'state':state,'fields':denied})
 aliases=[]
 for line in git(ROOT,'worktree','list','--porcelain').splitlines():
  if not line.startswith('worktree '):continue
  worktree=line[9:]
  if worktree==candidate:continue
  for rel in ['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
   p=Path(worktree)/rel
   if p.is_symlink():items=[p]
   elif p.is_dir()and(p/'@walkthrough').is_dir()and not(p/'@walkthrough').is_symlink():items=[x for x in(p/'@walkthrough').iterdir()if x.is_symlink()]
   else:items=[]
   for x in items:
    target=os.path.realpath(x)
    if target==candidate or target.startswith(candidate+'/'):aliases.append({'path':str(x),'target':target})
 source_alias_metadata=[]
 for src in ['/workspace/scratch/basalt-vio-incremental-external/port','/workspace/scratch/basalt-vio-wasm-external/port','/workspace/scratch/basalt-browser-frontend-external/port','/workspace/scratch/basalt-browser-frontend-external/detector-port','/workspace/scratch/basalt-runtime-external/source']:
  pending=[(src,0)];count=0;depth_limit=0 if src.endswith('/source')else 6
  while pending:
   directory,depth=pending.pop()
   if os.path.islink(directory):
    target=os.path.realpath(directory)
    if target==candidate or target.startswith(candidate+'/'):aliases.append({'path':directory,'target':target})
    continue
   if not os.path.isdir(directory):continue
   for item in os.scandir(directory):
    count+=1
    if count>20000:raise RuntimeError('bounded-source-alias-scan-exhausted: HOLD')
    if item.is_symlink():
     target=os.path.realpath(item.path)
     if target==candidate or target.startswith(candidate+'/'):aliases.append({'path':item.path,'target':target})
    elif depth<depth_limit and item.is_dir(follow_symlinks=False):pending.append((item.path,depth+1))
  source_alias_metadata.append({'path':src,'entries':count,'max_depth':depth_limit})
 scan=subprocess.run(['git','-C',str(ROOT),'grep','-l','-F',candidate,'HEAD','--','scripts','experiments','apps','packages','docs/research/indoor-final-gate-v12','docs/research/generic-native-apk-build',':!**/results/**',':!**/*.jsonl',':!**/*.log'],capture_output=True,text=True)
 if scan.returncode not in [0,1]:raise RuntimeError('source reference scan failed')
 return {'time_utc':instant(),'readable_process_matches':matches,'unreadable_processes':unknown,'zombies_skipped':zombies,'known_inbound_aliases':aliases,'source_alias_metadata':source_alias_metadata,'root_source_reference_matches':scan.stdout.splitlines(),'global_no_reference_claim':False}
def identity(path):
 s=os.stat(path);return {'realpath':os.path.realpath(path),'device':s.st_dev,'inode':s.st_ino,'mode':s.st_mode,'size':s.st_size,'mtime_ns':s.st_mtime_ns}
def save():
 with RECEIPT.open('w')as f:json.dump(receipt,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
raw=PROPOSAL.read_bytes();assert hashlib.sha256(raw).hexdigest()==EXPECTED
proposal=json.loads(raw)
assert not RECEIPT.exists(),'one-shot receipt already exists'
receipt={'schema':'walkthu-ordinary-source-worktree-retirement-v3','status':'started','started_utc':instant(),'proposal_sha256':EXPECTED,'root_head':git(ROOT,'rev-parse','HEAD'),'authorization':'Root explicitly authorized exactly five selected normal retirements; all five lanes cleared current/planned pins. Incremental, basalt-wasm and camera-metadata-priors explicitly held. UID0 infrastructure unknown accepted explicitly.','spaces_before':space(),'entries':[],'limits':['No force/prune/cache deletion/raw relocation; normal git worktree remove only.','Known alias and readable process checks are bounded; unreadable infrastructure references remain UNKNOWN.','External source/cache symlink targets retained; tracked historical artifacts remain in Git and root-equivalent history.','Observed free-space delta includes unrelated concurrent filesystem activity; no unattributed reclaim claim.']}
receipt['held_before']=[{'path':'/workspace/scratch/'+name,'head':git('/workspace/scratch/'+name,'rev-parse','HEAD'),'branch':git('/workspace/scratch/'+name,'symbolic-ref','HEAD')}for name in ['indoor-basalt-vio-incremental','indoor-basalt-wasm','indoor-camera-metadata-priors']]
save()
started=time.monotonic()
try:
 for t in proposal['candidates']:
  p=t['path'];entry={'path':p,'branch':t['branch'],'head':t['head'],'started_utc':instant(),'spaces_before':space()};receipt['entries'].append(entry);save()
  assert git(p,'rev-parse','HEAD')==t['head']
  assert git(p,'symbolic-ref','HEAD')==t['branch']
  assert git(ROOT,'rev-parse',t['branch'])==t['head']
  entry['clean_status']=git(p,'status','--porcelain','--untracked-files=all');assert not entry['clean_status']
  ignored=git(p,'ls-files','--others','--ignored','--exclude-standard','--directory').splitlines();assert ignored==t['ignored']
  targets=[]
  for rel in ignored:
   q=Path(p)/rel;assert q.is_symlink(),'real ignored data: HOLD'
   targets.append({'path':str(q),'link':os.readlink(q),'target_before':identity(q)})
  entry['ignored_symlinks']=targets
  for item in t['integration']:
   assert any(subprocess.run(['git','-C',str(ROOT),'merge-base','--is-ancestor',h,'HEAD'],capture_output=True).returncode==0 for h in item['root_equivalents'])
  entry['references']=references(p)
  assert not any(entry['references'][k]for k in ['readable_process_matches','known_inbound_aliases','root_source_reference_matches']),'active reference: HOLD'
  assert all(x['uid']==0 and x['pid']in[221,274]for x in entry['references']['unreadable_processes']),'unexpected unreadable scope: HOLD'
  entry['command']=['git','-C',str(ROOT),'worktree','remove',p];save()
  result=subprocess.run(entry['command'],capture_output=True,text=True,timeout=60)
  entry.update(exit_code=result.returncode,stdout=result.stdout,stderr=result.stderr,ended_utc=instant(),spaces_after=space());save()
  assert result.returncode==0,'normal Git refused; no force/retry'
  assert not os.path.lexists(p)
  entry['retained_branch_head']=git(ROOT,'rev-parse',t['branch']);assert entry['retained_branch_head']==t['head']
  entry['worktree_registered_after']=any(line=='worktree '+p for line in git(ROOT,'worktree','list','--porcelain').splitlines());assert not entry['worktree_registered_after']
  for target in targets:
   target['target_after']=identity(target['target_before']['realpath']);assert target['target_before']==target['target_after']
  entry['observed_overlay_delta_bytes']=entry['spaces_after']['/workspace']-entry['spaces_before']['/workspace'];entry['status']='removed-normally-ref-retained-targets-unchanged';save()
 receipt['held_after']=[{'path':x['path'],'present':Path(x['path']).is_dir(),'head':git(x['path'],'rev-parse','HEAD'),'ref':git(ROOT,'rev-parse',x['branch'])}for x in receipt['held_before']]
 assert all(after['present']and after['head']==before['head']and after['ref']==before['head']for before,after in zip(receipt['held_before'],receipt['held_after']))
 receipt['status']='completed'
except Exception as error:
 receipt['status']='failed-or-held';receipt['error']=str(error)
finally:
 receipt['ended_utc']=instant();receipt['elapsed_s']=time.monotonic()-started;receipt['spaces_after']=space();receipt['observed_overlay_delta_bytes']=receipt['spaces_after']['/workspace']-receipt['spaces_before']['/workspace'];save()
print(json.dumps({'status':receipt['status'],'elapsed_s':receipt['elapsed_s'],'observed_overlay_delta_bytes':receipt['observed_overlay_delta_bytes'],'spaces_after':receipt['spaces_after'],'entries':[{'path':x['path'],'status':x.get('status'),'exit_code':x.get('exit_code')}for x in receipt['entries']]},indent=2))
raise SystemExit(0 if receipt['status']=='completed'else 1)
