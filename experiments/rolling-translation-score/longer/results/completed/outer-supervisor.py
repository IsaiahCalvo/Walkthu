import time
START=time.monotonic()
import hashlib,json,os,signal,subprocess,sys,uuid
from pathlib import Path
root=Path('/workspace/scratch/rolling-longer-score-assessment-external')/str(uuid.uuid4());root.mkdir(parents=True,exist_ok=False)
python='/workspace/scratch/rgbd-odometry-venv/bin/python'
argv=[python,'experiments/rolling-translation-score/longer/run.py','--output',str(root/'score'),'--freeze-sha256','a7b68d31822b0bbfa4d578f6aefca3b517effa61df79b8ba5b1c76235a2fdb12','--binding','/workspace/scratch/rolling-longer-score-external/decf0cf3-c8b4-4503-83e7-7d0365b89e75/binding.json','--binding-sha256','0850e08e7ed8aed5e038d7a5a6955f132fe672e9aef24a612f5304771bc967e7']
r={'schema':'rolling-longer-assessment-outer/v1','status':'pending','argv':argv,'cwd':'/workspace/scratch/indoor-rolling-translation-score','child_cap_s':180,'outer_cap_s':185,'term_grace_s':2,'kill_grace_s':2,'concurrency':'root full verify CPU1,4; native/JS/Dense other assigned cores; shared memory, no quiet performance claim','start_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())}
def save():
 p=root/'outer.tmp';p.write_text(json.dumps(r,indent=2)+'\n');os.replace(p,root/'outer.json')
def members(pgid):
 out=[]
 for p in Path('/proc').iterdir():
  if not p.name.isdecimal():continue
  try:
   v=(p/'stat').read_text().rsplit(')',1)[1].split()
   if int(v[2])==pgid:out.append({'pid':int(p.name),'state':v[0]})
  except(FileNotFoundError,ProcessLookupError):pass
 return out
save();os.sched_setaffinity(0,{1})
with (root/'stdout.txt').open('wb') as log:
 child=subprocess.Popen(argv,cwd=r['cwd'],stdout=log,stderr=subprocess.STDOUT,start_new_session=True);r['pid']=child.pid;save()
 try:r['exit_code']=child.wait(timeout=max(.1,180-(time.monotonic()-START)))
 except subprocess.TimeoutExpired:
  r['deadline_exceeded']=True
  try:os.killpg(child.pid,signal.SIGTERM)
  except ProcessLookupError:pass
  try:r['exit_code']=child.wait(timeout=2)
  except subprocess.TimeoutExpired:
   try:os.killpg(child.pid,signal.SIGKILL)
   except ProcessLookupError:pass
   r['exit_code']=child.wait(timeout=2)
r['group_members_after']=members(child.pid);r['wall_s']=time.monotonic()-START;r['stdout_sha256']=hashlib.sha256((root/'stdout.txt').read_bytes()).hexdigest();r['status']='completed'if r['exit_code']==0 and not r['group_members_after']and r['wall_s']<=185 and not r.get('deadline_exceeded')else'failed';save();print(json.dumps({'folder':str(root),'status':r['status'],'wall_s':r['wall_s'],'exit_code':r['exit_code'],'group_members_after':r['group_members_after']}),flush=True)
sys.exit(0 if r['status']=='completed'else 1)
