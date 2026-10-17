"""Bounded single actual-viewer regression or two-leaf lint; no browser/build."""
import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,resource,signal,subprocess,sys
from pathlib import Path
M=1024**2
def stop_requested(_signum,_frame):raise TimeoutError('owned-outer-TERM')
signal.signal(signal.SIGTERM,stop_requested)

def sha(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def main():
 q=argparse.ArgumentParser();q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);a=q.parse_args();pb=Path(a.plan).read_bytes();assert hashlib.sha256(pb).hexdigest()==a.sha256;p=json.loads(pb)
 os.sched_setaffinity(0,{1});resource.setrlimit(resource.RLIMIT_FSIZE,(16*M,16*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0));assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
 out=Path(p['output']);assert not out.exists()and str(out).startswith('/workspace/scratch/page-link-entry-navigation-external/')and not any(x.is_symlink()for x in out.parents)
 def memory():
  s=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());return sum(int(s[k])for k in('anon','shmem','kernel')),{k:int(e[k])for k in('oom','oom_kill','oom_group_kill')}
 used,initial=memory();assert not any(initial.values())and used+2048*M<15*1024**3
 assert all(os.statvfs(f).f_bavail*os.statvfs(f).f_frsize>=b for f,b in(('/tmp',512*M),('/workspace',128*M)))
 out.mkdir(parents=True,mode=0o700);(out/'tmp').mkdir();(out/'node-cache').mkdir()
 r={'schema':'walkthu-page-link-entry-focused-actual/v1','phase':p['phase'],'status':'failed','plan_sha256':a.sha256,'source_commit':p['source_commit'],'commands':[],'samples':[],'groups':[],'tracked_owned':{},'source_pre_held':False,'source_post_held':False,'browser_or_build':False,'dynamic_loaded_dependency_closure':'UNKNOWN beyond explicit installed package/tool pins'};child=None
 def process_table():
  result={}
  for d in Path('/proc').glob('[0-9]*'):
   try:f=(d/'stat').read_text().rsplit(') ',1)[1].split();result[int(d.name)]={'state':f[0],'parent':int(f[1]),'group':int(f[2]),'start':f[19],'rss':int(f[21])*os.sysconf('SC_PAGE_SIZE')}
   except FileNotFoundError:pass
  return result
 def owned():
  table=process_table();selected={k:v for k,v in table.items()if v['parent']==os.getpid()or str(k)in r['tracked_owned']and r['tracked_owned'][str(k)]==v['start']or v['group']in r['groups']}
  changed=True
  while changed:
   changed=False
   for k,v in table.items():
    if k not in selected and v['parent']in selected:selected[k]=v;changed=True
  for k,v in selected.items():r['tracked_owned'][str(k)]=v['start']
  return selected
 def absent(g):
  try:os.killpg(g,0);return False
  except ProcessLookupError:return True
  except OSError:return 'UNKNOWN'
 def guard():
  used,events=memory();free={f:os.statvfs(f).f_bavail*os.statvfs(f).f_frsize for f in('/tmp','/workspace')};rss=int(Path('/proc/self/statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')+sum(v['rss']for v in owned().values())
  row={'elapsed_s':time.monotonic()-START,'conservative_bytes':used,'joint_future_bytes':2048*M,'oom':events,'free':free,'sampled_owned_rss':rss};r['samples'].append(row)
  assert row['elapsed_s']<118 and events==initial and not any(events.values())and used+2048*M<15*1024**3,'whole-or-OOM-or-joint-forecast'
  assert free['/tmp']>=512*M and free['/workspace']>=128*M and rss<=512*M,'disk-or-owned-RSS'
  assert sum(x.stat().st_size for x in out.rglob('*')if x.is_file())<=16*M,'owned-output16MiB'
  assert Path(a.plan).read_bytes()==pb,'used-plan-drift'
 def sources():
  for name,pin in p['pins'].items():
   f=Path(name);assert str(f.resolve(strict=True))==pin['realpath']and f.stat().st_size==pin['bytes']and sha(f)==pin['sha256'],'source-pin-drift:'+name
  for v in p['aliases']:f=Path(v['path']);s=f.lstat();assert f.is_symlink()and [s.st_dev,s.st_ino,os.readlink(f)]==v['identity'],'alias-drift'
 def execute(label,args,cap,cwd):
  nonlocal child
  guard();at=time.monotonic();rec={'label':label,'argv':args,'cap_s':cap};r['commands'].append(rec)
  env={k:v for k,v in os.environ.items()if k not in('NODE_OPTIONS','NODE_PATH','LD_PRELOAD','LD_LIBRARY_PATH','NODE_COMPILE_CACHE','TMPDIR','TMP','TEMP')};env.update(TMPDIR=str(out/'tmp'),TMP=str(out/'tmp'),TEMP=str(out/'tmp'),NODE_COMPILE_CACHE=str(out/'node-cache'),NO_COLOR='1',GIT_OPTIONAL_LOCKS='0')
  with(out/(label+'.stdout')).open('xb')as stdout,(out/(label+'.stderr')).open('xb')as stderr:
   child=subprocess.Popen(args,cwd=cwd,env=env,stdout=stdout,stderr=stderr,start_new_session=True);r['groups'].append(child.pid);rec['pid']=child.pid;rec['start_ticks']=process_table()[child.pid]['start']
   while True:
    try:code=child.wait(timeout=.5);break
    except subprocess.TimeoutExpired:guard();assert time.monotonic()-at<cap,'phase-cap'
  rec.update(actual_exit=code,observed_wall_s=time.monotonic()-at);assert rec['observed_wall_s']<cap,'observed-late-completion';guard()
  return code
 try:
  guard();sources();r['source_pre_held']=True
  assert execute('source-HEAD',['git','--no-optional-locks','-C',p['source_root'],'rev-parse','HEAD'],10,p['source_root'])==0
  assert(out/'source-HEAD.stdout').read_text().strip()==p['source_commit'],'wrong-checkout'
  argv=[x.replace('{OUT}',str(out))for x in p['argv']];code=execute(p['phase'],argv,100,p['cwd'])
  if p['phase']!='lint':
   report=json.loads((out/'result.json').read_bytes());selected=[c for f in report['testResults']for c in f['assertionResults']if c.get('status')in('passed','failed')];assert len(selected)==1 and selected[0]['title']==p['test_name'],'exact-one-selected-case'
   case=selected[0];r.update(selected_case={'title':case['title'],'status':case['status']},unselected_cases=report.get('numPendingTests'))
   if p['phase']=='red':
    failure='\n'.join(case.get('failureMessages',[]));assert code==1 and case['status']=='failed'and 'data-arrived'in failure and '"true"'in failure and '"false"'in failure,'RED-not-the-specific-arrival-assertion';r['expected_assertion_failure_observed']=True
   else:assert code==0 and case['status']=='passed'and report['numFailedTests']==0,'GREEN-not-pass'
  else:assert code==0,'lint-failed'
  sources();r['source_post_held']=True;r['status']='passed-expected-RED'if p['phase']=='red'else'passed-focused-only'
 except BaseException as e:r.update(error_class=type(e).__name__,error=str(e)[:220])
 finally:
  # Only signalled groups containing current recorded/adopted owned identities may be stopped.
  for sig in(signal.SIGTERM,signal.SIGKILL):
   current=owned()
   for g in r['groups']:
    if any(v['group']==g for v in current.values()):
     try:os.killpg(g,sig)
     except ProcessLookupError:pass
   if child is not None:
    try:child.wait(timeout=.5)
    except subprocess.TimeoutExpired:pass
   end=time.monotonic()+.5
   while time.monotonic()<end:
    try:
     while os.waitpid(-1,os.WNOHANG)[0]>0:pass
    except ChildProcessError:pass
    if not owned():break
    time.sleep(.05)
  r['remaining_owned']=owned();r['group_absence']={str(g):absent(g)for g in r['groups']}
  if r['remaining_owned']or not all(v is True for v in r['group_absence'].values()):r['status']='failed'
  try:sources();guard();r['source_post_held']=True
  except BaseException as e:r.update(status='failed',final_error=str(e)[:160])
  r['elapsed_before_receipt_s']=time.monotonic()-START;(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
 try:
  guard();os.set_blocking(1,False);data=(json.dumps({'status':r['status'],'receipt':str(out/'receipt.json'),'sha256':sha(out/'receipt.json'),'checked_elapsed_s':time.monotonic()-START})+'\n').encode();assert os.write(1,data)==len(data);guard()
 except BaseException:return 1
 return 0 if r['status'].startswith('passed-')else 1
if __name__=='__main__':raise SystemExit(main())
