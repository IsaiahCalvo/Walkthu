#!/usr/bin/env python3
"""One bounded source-control attempt. No Expo, export, device or backend execution."""
import argparse,ctypes,hashlib,importlib.util,json,os,pathlib,re,signal,subprocess,sys,time,uuid
START=time.monotonic()
LIMIT=15*1024**3

def sha(path):
 h=hashlib.sha256()
 with pathlib.Path(path).open('rb') as f:
  while chunk:=f.read(1024*1024):h.update(chunk)
 return h.hexdigest()

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--plan',required=True);parser.add_argument('--expected-plan-sha256',required=True);parser.add_argument('--minor-reserve-bytes',type=int,required=True);args=parser.parse_args()
 raw=pathlib.Path(args.plan).read_bytes();assert hashlib.sha256(raw).hexdigest()==args.expected_plan_sha256,'plan-sha'
 plan=json.loads(raw);assert args.minor_reserve_bytes>=0,'minor-reserve'
 sys.path.insert(0,str(pathlib.Path(plan['owner_helpers']).parent))
 spec=importlib.util.spec_from_file_location('reviewed_owner_supervisor',plan['owner_helpers']);helpers=importlib.util.module_from_spec(spec);spec.loader.exec_module(helpers)
 out=pathlib.Path(plan['output_root'])/str(uuid.uuid4());out.mkdir(parents=True);private=out/'private';private.mkdir()
 receipt={'schema':'walkthu-go-local-feature-check/v1','status':'failed','id':out.name,'plan_sha256':args.expected_plan_sha256,'counts':None,'remaining_owned':None,'group_absence':None,'device_or_expo_execution':False,'backend_or_pose_qualification':False}
 groups=[];tracked={};initial=None;child=None;peak=0;shared_peak=0
 def budget(final=False):
  if time.monotonic()-START>=plan['whole_s'if final else'work_s']:raise TimeoutError('whole-cap'if final else'work-cap')
 def owned():
  rows=helpers.processes();selected={p:v for p,v in rows.items()if p!=os.getpid()and ((p in tracked and tracked[p]==v['start'])or v['ppid']==os.getpid()or v['group']in groups)}
  changed=True
  while changed:
   changed=False
   for p,v in rows.items():
    if p not in selected and v['ppid']in selected:selected[p]=v;changed=True
  for p,v in selected.items():tracked[p]=v['start']
  return rows,selected
 def reap():
  while True:
   try:
    p,_,_=os.wait4(-1,os.WNOHANG)
    if not p:break
   except ChildProcessError:break
 def observe(final=False):
  nonlocal peak,shared_peak
  budget(final);x=helpers.stats();rows,selected=owned();rss=rows[os.getpid()]['rss']+sum(v['rss']for v in selected.values());peak=max(peak,rss);shared_peak=max(shared_peak,x['conservative_bytes'])
  if x['conservative_bytes']>LIMIT or x['oom']!=initial['oom']or x['oom_kill']!=initial['oom_kill']:raise RuntimeError('shared-memory-or-oom')
  if rss>plan['owned_rss_bytes']or x['tmp_free']<536870912 or x['overlay_free']<134217728:raise RuntimeError('owned-memory-or-disk')
  if sum(p.stat().st_size for p in out.rglob('*')if p.is_file())>plan['output_bytes']:raise RuntimeError('output-cap')
  return x
 def verify(final=False):
  last=time.monotonic();observe(final)
  for path,item in plan['inputs'].items():
   budget(final);p=pathlib.Path(path)
   if str(p.resolve())!=item['realpath']or p.stat().st_size!=item['bytes']or sha(p)!=item['sha256']:raise RuntimeError('input:'+p.name)
   budget(final)
   if time.monotonic()-last>=.5:observe(final);last=time.monotonic()
  observe(final)
 def interrupted(number,_frame):raise TimeoutError('outer-signal:'+str(number))
 try:
  signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
  assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0,'subreaper'
  os.sched_setaffinity(0,{plan['cpu']});receipt['actual_affinity']=sorted(os.sched_getaffinity(0));initial=helpers.stats();receipt['initial']=initial
  assert initial['oom']==0 and initial['oom_kill']==0,'historical-oom'
  assert initial['conservative_bytes']+plan['physical_estimate_bytes']+args.minor_reserve_bytes<LIMIT,'memory-admission'
  verify();receipt['source_pre_held']=True
  env={**os.environ,'NODE_OPTIONS':'--max-old-space-size=96','NODE_DISABLE_COMPILE_CACHE':'1','NODE_COMPILE_CACHE':str(private/'node-cache'),'TMPDIR':str(private),'WALKTHU_VISUAL_FEATURES_PATH':plan['canonical_feature_root'],'PYTHONDONTWRITEBYTECODE':'1'}
  with (out/'tests.stdout').open('xb')as stdout,(out/'tests.stderr').open('xb')as stderr:
   child=subprocess.Popen(plan['argv'],cwd=plan['cwd'],env=env,stdout=stdout,stderr=stderr,start_new_session=True);groups.append(child.pid);receipt['process_group']=child.pid;t=time.monotonic()
   while True:
    pid,status,usage=os.wait4(child.pid,os.WNOHANG)
    if pid:
     code=os.waitstatus_to_exitcode(status);child.returncode=code;receipt.update(child_exit=code,child_wall_s=time.monotonic()-t,wait4_maxrss_kib=usage.ru_maxrss);break
    observe()
    if time.monotonic()-t>=plan['child_s']:raise TimeoutError('child-cap')
    time.sleep(.5)
  tap=(out/'tests.stdout').read_text()
  counts={key:int(re.findall(r'^# '+key+r' (\d+)\s*$',tap,re.M)[-1])for key in ['tests','suites','pass','fail','cancelled','skipped','todo']}
  receipt['counts']=counts
  assert code==0,'actual-node-tests-failed'
  assert counts=={'tests':33,'suites':0,'pass':33,'fail':0,'cancelled':0,'skipped':0,'todo':0},'actual-denominator-not-33-unskipped'
  verify();receipt['source_pre_post_held']=True;receipt['status']='passed'
 except BaseException as e:receipt['error']=str(e)[:300]
 finally:
  try:
   for sig,seconds in [(signal.SIGTERM,1),(signal.SIGKILL,2)]:
    end=time.monotonic()+seconds
    while True:
     _,selected=owned()
     for p,v in selected.items():
      if v['state']!='Z':
       try:os.kill(p,sig)
       except ProcessLookupError:pass
     reap()
     if not owned()[1]or time.monotonic()>=end:break
     time.sleep(.05)
   reap();rows,selected=owned();receipt['remaining_owned']=[{'pid':p,'start':v['start'],'state':v['state']}for p,v in selected.items()];receipt['group_absence']={str(g):not any(v['group']==g for v in rows.values())for g in groups}
   assert not selected and all(receipt['group_absence'].values()),'cleanup-owned-or-group-remains'
   verify(final=True);receipt['source_final_held']=True
  except BaseException as e:receipt['status']='failed';receipt['final_error']=str(e)[:300]
  receipt.update(owned_rss_sampled_peak_bytes=peak,shared_conservative_sampled_peak_bytes=shared_peak)
  receipt['outputs']={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in out.iterdir()if p.is_file()}
 def terminal_observe():
  x=observe(final=True);reap();rows,selected=owned();absence={str(g):not any(v['group']==g for v in rows.values())for g in groups}
  assert not selected and all(absence.values()),'terminal-owned-or-group-remains'
  return {'wall_s':time.monotonic()-START,'resources':x,'remaining_owned':[],'group_absence':absence}
 return helpers.publish_checked(out,receipt,terminal_observe)
if __name__=='__main__':raise SystemExit(main())
