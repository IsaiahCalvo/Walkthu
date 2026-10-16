"""MIT. Root-authorized one post-result comparison only; no candidates/truth/repair."""
import time
STARTED=time.monotonic()
import hashlib,json,os,subprocess,sys,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
OLD=Path('/workspace/scratch/public-worker-vio-external/runs/3621705f-101d-4647-a928-8193d089d662')
FROZEN='1b1b0f1914a2af207367ea08ee60f775861c89d5daee7a325ecc4655a0a7e51f'
ROOT=Path('/workspace/scratch/public-worker-vio-external/post-results')
def remaining():
 r=10-(time.monotonic()-STARTED)
 if r<=0:raise TimeoutError('whole-post-task-cap')
 return r

def sha(p):
 h=hashlib.sha256()
 with p.open('rb')as f:
  while b:=f.read(1048576):remaining();h.update(b)
 return h.hexdigest()
def guard():
 p=HERE/'source-pins.json'
 if sha(p)!=FROZEN:raise ValueError('original-freeze-changed')
 v=json.loads(p.read_text())
 for e in v['sources']+v['runtimeArtifacts']:
  p=Path(e['path'])if e['path'].startswith('/')else HERE/e['path']
  if p.stat().st_size!=e['bytes']or sha(p)!=e['sha256']:raise ValueError('original-source-artifact-changed')
 expected=json.loads((OLD/'supervisor.json').read_text())['retained_files']
 for name in ['nominal-raw.jsonl','prefix-raw.jsonl','nominal-input-identities.jsonl','prefix-input-identities.jsonl']:
  p=OLD/name
  if p.stat().st_size!=expected[name]['bytes']or sha(p)!=expected[name]['sha256']:raise ValueError('original-raw-artifact-changed')
def absent(g):
 try:os.killpg(g,0);return False
 except ProcessLookupError:return True

def main():
 ROOT.mkdir(parents=True,exist_ok=True);folder=ROOT/str(uuid.uuid4());folder.mkdir()
 target=folder/'post-comparison.json';v={'status':'pending','scope':'separate authorized post-result; original browser FAILED and original comparison not-executed unchanged','old_run':str(OLD),'source_freeze_sha256':FROZEN,'cap_s':10,'truth_read':False,'new_candidates':0,'native_qualified_positions':0}
 save=lambda:target.write_text(json.dumps(v,indent=2)+'\n')
 save();child=None
 try:
  v['original_groups_absent']={str(g):absent(g)for g in[226659,226660,226714,226730]}
  if not all(v['original_groups_absent'].values()):raise ValueError('original-cleanup-not-absent')
  guard();v['pre_guards']='passed'
  budget=min(2,remaining()-2)
  if budget<=0:raise TimeoutError('no-comparison-child-budget')
  command=['node','-e',"const v=require(process.argv[1]).compare(process.argv[2]);process.stdout.write(JSON.stringify(v)+'\\n')",str(HERE/'compare.cjs'),str(OLD)]
  with(folder/'comparison-stdout.json').open('wb')as out:
   child=subprocess.Popen(command,stdout=out,stderr=subprocess.PIPE,start_new_session=True,cwd=HERE)
   v['pid']=child.pid
   try:_,err=child.communicate(timeout=budget)
   except subprocess.TimeoutExpired:
    os.killpg(child.pid,9);child.communicate();raise
  v['child_exit']=child.returncode;v['child_group_absent']=absent(child.pid)
  if child.returncode or not v['child_group_absent']or err:raise ValueError('comparison-child-failure')
  v['comparison']=json.loads((folder/'comparison-stdout.json').read_text());guard();v['post_guards']='passed'
  v['status']='passed'if v['comparison']['passed']else'failed'
 except BaseException as e:v.update(status='failed',reason=str(e)[:300])
 finally:
  v['wall_s']=time.monotonic()-STARTED
  if v['wall_s']>10:v.update(status='failed',deadline_exceeded=True)
  v['measurement_scope']='through guards/child return/cleanup; final receipt write and stdout excluded lower-bound tail'
  save()
  after=time.monotonic()-STARTED
  if after>10:v.update(status='failed',post_write_s=after,deadline_exceeded=True);save()
 print(json.dumps({'folder':str(folder),**v}));return 0 if v['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
