import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,signal,subprocess
from pathlib import Path
M=1024**2
q=argparse.ArgumentParser();q.add_argument('--plan',required=True);q.add_argument('--sha256',required=True);a=q.parse_args();pbytes=Path(a.plan).read_bytes();assert hashlib.sha256(pbytes).hexdigest()==a.sha256;p=json.loads(pbytes);phase=p['phase'];base=Path(p['output']).parent
assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0;os.sched_setaffinity(0,{1})
def sample():
 st=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());j={'conservative_bytes':sum(int(st[k])for k in('anon','shmem','kernel')),'joint_future_bytes':2560*M,'oom':{k:int(e[k])for k in('oom','oom_kill','oom_group_kill')},'free':{f:os.statvfs(f).f_bavail*os.statvfs(f).f_frsize for f in('/tmp','/workspace')}}
 assert not any(j['oom'].values())and j['conservative_bytes']+2560*M<15*1024**3 and j['free']['/tmp']>=512*M and j['free']['/workspace']>=128*M
 return j
def absent(pg):
 try:os.killpg(pg,0);return False
 except ProcessLookupError:return True
 except OSError:return 'UNKNOWN'
def pid_record(pid):
 try:f=Path('/proc',str(pid),'stat').read_text().rsplit(') ',1)[1].split();return {'pid':pid,'start_ticks':f[19],'state':f[0]}
 except FileNotFoundError:return None
sample();args=['/usr/bin/timeout','--signal=TERM','--kill-after=2s','118s','/bin/bash','-c','time -p "$@"','viewer-check','taskset','-c','1','/usr/bin/python3','-B','/workspace/scratch/indoor-final-gate-v12/docs/research/page-link-entry-navigation-check/run.py','--plan',a.plan,'--sha256',a.sha256]
with(base/(phase+'-actual.stdout')).open('xb')as stdout,(base/(phase+'-actual.stderr-time')).open('xb')as stderr:
 child=subprocess.Popen(args,stdout=stdout,stderr=stderr,start_new_session=True);identity=pid_record(child.pid);print(json.dumps({'actual_started':phase,'identity':identity,'plan_sha256':a.sha256}),flush=True);failure=None
 try:
  while child.poll()is None:sample();assert time.monotonic()-START<120;time.sleep(.5)
  code=child.wait()
 except BaseException as e:
  failure=type(e).__name__
  try:os.killpg(child.pid,signal.SIGTERM)
  except ProcessLookupError:pass
  try:code=child.wait(timeout=1)
  except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);code=child.wait(timeout=1)
 receipt=Path(p['output'])/'receipt.json';r=json.loads(receipt.read_bytes())if receipt.exists()else{};groups=[child.pid]+r.get('groups',[])
 obs={'phase':phase,'actual_tool_exit':code,'actual_whole_s':time.monotonic()-START,'failure':failure,'outer_identity':identity,'groups_absent':{str(g):absent(g)for g in groups},'old_pids':{str(v['pid']):pid_record(v['pid'])for v in r.get('commands',[])if'pid'in v},'source_pre_post_held':r.get('source_pre_held')is True and r.get('source_post_held')is True,'receipt_sha256':hashlib.sha256(receipt.read_bytes()).hexdigest()if receipt.exists()else None,'plan_sha256':a.sha256,'plan_held':Path(a.plan).read_bytes()==pbytes,'argv':args,'final_sample':sample()}
 (base/(phase+'-actual-tool.json')).write_text(json.dumps(obs,indent=2)+'\n');sample();assert all(v is True for v in obs['groups_absent'].values())and all(v is None for v in obs['old_pids'].values())and obs['actual_whole_s']<120 and obs['source_pre_post_held']and obs['plan_held'];print(json.dumps(obs),flush=True);raise SystemExit(code if failure is None else 1)
