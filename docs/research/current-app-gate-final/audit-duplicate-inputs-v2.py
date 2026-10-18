"""SOURCE-ONLY until frozen/root-reviewed: fresh read-only body audit, 90s.

Qualifies duplicate-input disposal after ONE exact timed-postcheck attempt.
Never changes that historical wrapper failure or reruns application commands.
"""
import time
START=time.monotonic()
import argparse,hashlib,json,os,resource,signal,stat,subprocess
from pathlib import Path
M=1024**2;G=1024**3
q=argparse.ArgumentParser();q.add_argument('--plan',type=Path,required=True);q.add_argument('--sha256',required=True);a=q.parse_args()
raw=a.plan.read_bytes();assert hashlib.sha256(raw).hexdigest()==a.sha256
p=json.loads(raw);assert p['schema']=='walkthu-duplicate-input-fresh-audit/v2'and p['release']is True
assert p['bounds']=={'completeSeconds':90,'workSeconds':85,'ownBytes':512*M,'otherBytes':128*M,'insideBytes':G,'outputBytes':16*M}
root=Path(p['root']['path']);main=Path('/workspace/scratch/indoor-runtime');out=Path(p['output'])
assert str(root)=='/dev/shm/walkthu-current-app-full-source-v1'and out.is_relative_to('/dev/shm')and not out.is_relative_to(root)and not out.exists()
def sha(path):
 with Path(path).open('rb')as stream:return hashlib.file_digest(stream,'sha256').hexdigest()
def pin(row):assert sha(row['path'])==row['sha256'],row['path'];return json.loads(Path(row['path']).read_bytes())
assert str(Path(__file__).resolve())==p['tools']['runner']['path']and sha(__file__)==p['tools']['runner']['sha256']
def identity(s):return{k:getattr(s,k)for k in ['st_dev','st_ino']}
def stable(s):return tuple(getattr(s,k)for k in ['st_dev','st_ino','st_size','st_mode','st_mtime_ns','st_ctime_ns','st_nlink'])
def interrupted(sig,_):raise InterruptedError('signal'+str(sig))
signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
samples=[];failure=None;sourceCount=installedCount=aliasCount=0;sourceBytes=installedBytes=0;bodyHeld=False
def observe(stage):
 mem=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());ev=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
 r={'stage':stage,'elapsedSeconds':time.monotonic()-START,'memoryCurrent':int(Path('/sys/fs/cgroup/memory.current').read_text()),'memoryStat':{k:int(mem[k])for k in ['anon','shmem','kernel','file','file_dirty','file_writeback']},'conservative':sum(int(mem[k])for k in ['anon','shmem','kernel']),'pythonPeakRss':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024,'oom':{k:int(ev[k])for k in ['oom','oom_kill','oom_group_kill']},'free':{d:os.statvfs(d).f_bavail*os.statvfs(d).f_frsize for d in ['/tmp','/workspace','/dev/shm']}}
 samples.append(r);assert r['conservative']+128*M+G<15*G and r['pythonPeakRss']<512*M and not any(r['oom'].values())
 assert r['free']['/tmp']>=512*M and r['free']['/workspace']>=128*M and r['free']['/dev/shm']>=512*M
 assert time.monotonic()-START<85 and len(samples)<4000
 assert identity(os.lstat(root))==p['root']['identity']and stat.S_ISDIR(os.lstat(root).st_mode)
 return r
def table():
 result={}
 for d in Path('/proc').glob('[0-9]*'):
  try:
   f=(d/'stat').read_text().rsplit(') ',1)[1].split();result[int(d.name)]={'start':f[19],'group':int(f[2])}
  except FileNotFoundError:pass
 return result
def absent():
 t=table()
 assert all(int(row['pid'])not in t or t[int(row['pid'])]['start']!=str(row['startTicks'])for row in p['epochs'])
 assert all(not any(row['group']==int(g)for row in t.values())for g in p['groups'])
def git(path,*args):return subprocess.check_output(['git',*args],cwd=path,text=True,timeout=10).strip()
def source_status():
 expected='b8fc9a7dedd9f487f62b8964e0ecba7fa74d233c';assert git(root,'rev-parse','HEAD')==git(main,'rev-parse','HEAD')==expected
 assert git(root,'rev-parse','HEAD^{tree}')==git(main,'rev-parse','HEAD^{tree}')=='24da5c38216325cce57eabc0c95e41fb09117284'
 assert not git(main,'status','--porcelain','--untracked-files=all')
 allowed={'?? docs/research/indoor-final-integration/isolated-shm-full-current'+s for s in ['.json','.claim','.log']}
 assert set(git(root,'-c','core.quotepath=false','status','--porcelain','--untracked-files=all').splitlines())<=allowed
def parent_fd(path):
 path=Path(path);assert path.is_absolute()and '..'not in path.parts;fd=os.open('/',os.O_RDONLY|os.O_DIRECTORY)
 try:
  for part in path.parts[1:-1]:
   nextfd=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);os.close(fd);fd=nextfd
  return fd,path.name
 except BaseException:os.close(fd);raise
def body(path,row,expected):
 directory,name=parent_fd(path);fd=None
 try:
  fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW,dir_fd=directory);before=os.fstat(fd)
  assert stat.S_ISREG(before.st_mode)and before.st_size==row['bytes']and all(getattr(before,k)==v for k,v in expected.items()),str(path)
  with os.fdopen(os.dup(fd),'rb')as stream:assert hashlib.file_digest(stream,'sha256').hexdigest()==row['sha256'],str(path)
  assert stable(os.fstat(fd))==stable(before)and identity(os.stat(name,dir_fd=directory,follow_symlinks=False))==identity(before)
 finally:
  if fd is not None:os.close(fd)
  os.close(directory)
def exact_attempt():
 assert p['failedWrapper']['sha256']=='5081b12aef52076b13406dc630c6815b7c3b153b7fee265035380ef6fd061119'
 assert p['coreReceipt']['sha256']=='09684853d10a4800061049828ff6284693a9a7b7bf7c219a5da58bf8e6aefbb3'
 assert p['wholeTerminal']['sha256']=='8b37693f61495e3b6635871fb16f30469496cce5eb76599ecee51362c4651d3e'
 wrapper=pin(p['failedWrapper']);core=pin(p['coreReceipt']);terminal=pin(p['wholeTerminal'])
 assert wrapper['status']=='failed'and wrapper['failure']=="postcheck: AssertionError('outer postcheck30s')"and wrapper['actual_exit']==0 and wrapper['source_pre_post_held']is True and wrapper['postcheck_elapsed_s']==51.201618115999736
 assert wrapper['core_receipt']==core and core['passed']is True and core['full_verification']is True and core['stage']=='full'and core['exit_code']==0 and all(core['phase_within_caps'].values())
 assert not wrapper['interruptions']and not wrapper['remaining_owned']and all(wrapper['known_pid_absence'].values())and all(wrapper['known_group_absence'].values())
 assert terminal['actualToolExit']==1 and terminal['wholeBashSeconds']==1577.24 and terminal['ownerEpochsAbsent']is True and terminal['ownerGroupsAbsent']is True
 epochs={int(row['pid']):str(row['startTicks'])for row in p['epochs']}
 assert all(epochs.get(int(pid))==str(row['start_ticks'])for pid,row in wrapper['known_pid_epochs'].items())
 assert all(epochs.get(int(row['pid']))==str(row['startTicks'])for row in terminal['chain'])
 assert set(map(int,p['groups'])) >= {int(g)for g in wrapper['known_group_absence']}|{int(row['pgid'])for row in terminal['chain']}
 return wrapper

initial=observe('admission');assert initial['conservative']+512*M+128*M+G<15*G
wrapper=exact_attempt();absent();source_status();out.mkdir(mode=0o700)
print(json.dumps({'actualFreshAuditStarted':True,'pid':os.getpid(),'planSha256':a.sha256,'historicalWrapperStatus':'failed'}),flush=True)
try:
 originalPlan=pin(p['originalPlan']);assert p['originalPlan']['sha256']=='9fa1b91a8ec4ae0ff55b1610af068ab323b1526033f8cfe6e0c5892de4162b6b'
 for tool in originalPlan['tools'].values():assert sha(tool['path'])==tool['sha256']
 prep=pin(p['copyReceipt']);assert prep['status']=='passed'
 assert p['sourceManifest']['sha256']==prep['sourceManifestSha256']and p['installedManifest']['sha256']==prep['dependencyManifestSha256']
 sources=pin(p['sourceManifest']);installed=pin(p['installedManifest'])
 for collection,label in [(sources,'source'),(installed['files'],'installed')]:
  for i,row in enumerate(collection):
   if i%128==0:observe(label)
   target=Path(row['target']);source=Path(row['source']);assert target.is_relative_to(root)
   assert source.is_relative_to(main)if label=='source'else source.is_relative_to('/tmp/walkthu-browser-gauge-actual-viewer')
   assert {k:row['stat'][k]for k in ['st_dev','st_ino']}!={k:row['sourceBeforeAfter'][k]for k in ['st_dev','st_ino']}
   body(source,row,{k:row['sourceBeforeAfter'][k]for k in ['st_dev','st_ino']});body(target,row,row['stat'])
   if label=='source':sourceCount+=1;sourceBytes+=row['bytes']
   else:installedCount+=1;installedBytes+=row['bytes']
 for alias,target in installed['aliases'].items():
  assert Path(alias).is_symlink()and Path(alias).is_relative_to(root)and Path(target).is_relative_to(root)and str(Path(alias).resolve(strict=True))==str(Path(target).resolve(strict=True));aliasCount+=1
 assert sourceCount==13370 and installedCount==64826 and aliasCount==82
 source_status();exact_attempt();absent();bodyHeld=True;observe('completed-body-audit')
except BaseException as e:failure=repr(e)
receipt={'schema':'walkthu-duplicate-input-fresh-audit-result/v2','status':'passed'if failure is None else'failed','failure':failure,'planSha256':a.sha256,'historicalWholeWrapperStatus':'failed','historicalWrapperSha256':p['failedWrapper']['sha256'],'applicationCoreStatus':'passed','sourcePrePostHeldNow':bodyHeld,'sourceBodies':sourceCount,'sourceBytes':sourceBytes,'installedBodies':installedCount,'installedBytes':installedBytes,'aliases':aliasCount,'root':p['root'],'samples':samples,'elapsedSeconds':time.monotonic()-START,'limits':['New read-only exact-body audit only; historical outer qualification remains failed and the unmodified application command is not rerun.','Every original/copied source and installed regular body, copied metadata and internal alias checked; no deletion/install/version/config mutation.','Resource/proc observations are best effort and a complete independent outer Bash result is still required.']}
with(out/'receipt.json').open('x')as stream:json.dump(receipt,stream,indent=2);stream.write('\n');stream.flush();os.fsync(stream.fileno())
observe('after-receipt-publication');assert time.monotonic()-START<90 and(out/'receipt.json').stat().st_size<16*M
print(json.dumps({k:v for k,v in receipt.items()if k not in ['samples','limits']}),flush=True)
raise SystemExit(0 if failure is None else 1)
