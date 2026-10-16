"""MIT. One60s real authored Chromium check; no compile/public input or unchanged retry."""
import hashlib,json,os,resource,subprocess,sys,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/native-worker-vio-external/smoke')
def main():
 started=time.monotonic();run_id=str(uuid.uuid4());folder=BASE/run_id
 if any(p.is_symlink()for p in[folder,*folder.parents]):raise ValueError('no-output-symlink')
 folder.mkdir(parents=True,exist_ok=False);(folder/'tmp').mkdir();target=folder/'receipt.json'
 receipt={'uuid':run_id,'status':'pending','whole_cap_s':60,'expected_cases':{'nonempty':2,'empty':1},'expected_frames':3,'browser_execution':'not-started','public_input':False,'native_qualified_positions':0};child=None;owned=set()
 def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
 def save():target.write_text(json.dumps(receipt,indent=2)+'\n')
 def verify():
  freeze=HERE/'source-freeze.json'
  if len(sys.argv)!=2 or sha(freeze)!=sys.argv[1]:raise ValueError('explicit-freeze-required')
  plan=json.loads(freeze.read_text())
  if plan['execution_tree']!=str(HERE):raise ValueError('exact-execution-tree')
  for item in plan['control_inputs']+plan['runtime_source_declarations']+plan['additional_runtime_inputs']:
   p=Path(item['path'])
   if p.stat().st_size!=item['bytes']or sha(p)!=item['sha256']:raise ValueError('current-source-tool-mismatch:'+str(p))
  return plan
 def disk():
  total=0
  for p in folder.rglob('*'):
   if p.is_symlink():continue # Chromium owns bounded temporary profile symlinks; no caller-directed follow.
   if p.is_file():
    size=p.stat().st_size
    if size>32*1024*1024:raise ValueError('output-file-cap')
    total+=size
  if total>128*1024*1024:raise ValueError('output-aggregate-cap')
 save()
 try:
  frozen=verify();receipt['freeze_sha256']=sys.argv[1]
  sys.path.insert(0,str(HERE.parent/'basalt-vio-reactor'));sys.path.insert(0,str(HERE.parent/'go-webview-vio-bridge'))
  from processes import cleanup,watch
  from reaping import enable_subreaper,cleanup_adopted
  receipt['subreaper']=enable_subreaper();remaining=60-8-(time.monotonic()-started)
  if remaining<=0:raise ValueError('no-browser-launch-budget')
  with(folder/'stdout.txt').open('wb')as log:
   def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(32*1024*1024,32*1024*1024));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
   child=subprocess.Popen([frozen['node_path'],str(HERE/'smoke.cjs'),str(folder)],cwd=HERE,stdout=log,stderr=subprocess.STDOUT,preexec_fn=limits,start_new_session=True,env={**os.environ,'NODE_OPTIONS':'','TMPDIR':str(folder/'tmp')})
   receipt.update(browser_execution='started',pid=child.pid);save()
   try:receipt['exit_code']=watch(child,remaining,owned,disk)
   except subprocess.TimeoutExpired:receipt.update(exit_code=124,timed_out=True)
   finally:receipt['cleanup']=cleanup(child,owned);receipt['adopted_cleanup']=cleanup_adopted()
  result=json.loads((folder/'browser.json').read_text());receipt['case_summary']={k:{f:v.get(f)for f in['status','expectedFrames','completedFrames','reason','stage']}for k,v in result['cases'].items()}
  receipt['status']='passed'if receipt['exit_code']==0 and result['status']=='passed'else'failed'
 except BaseException as e:receipt.update(status='failed',reason=str(e)[:400])
 finally:
  if child is not None:
   receipt['cleanup']=cleanup(child,owned);receipt['adopted_cleanup']=cleanup_adopted()
   try:os.killpg(child.pid,0);receipt['group_absent']=False
   except ProcessLookupError:receipt['group_absent']=True
   if receipt.get('group_absent')is not True or receipt.get('cleanup',{}).get('active_owned_processes_after_cleanup',1)or receipt.get('adopted_cleanup',{}).get('remaining_owned_children',[None]):receipt['status']='failed'
  try:
   verify();disk();receipt['final_source_disk_guards']='passed';receipt['retained_files']=[{'path':p.name,'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(folder.iterdir())if p.is_file()and p!=target]
  except BaseException as e:receipt.update(status='failed',final_guard_error=str(e)[:400])
  receipt['wall_s']=time.monotonic()-started;receipt['measurement_scope']='through cleanup/final guards/hashes; finalwrite/returntail separatelyobserved'
  if receipt['wall_s']>60:receipt.update(status='failed',inclusive_deadline_exceeded=True)
  save();post=time.monotonic()-started
  if post>60:receipt.update(status='failed',post_publication_s=post,inclusive_deadline_exceeded=True);save()
 print(json.dumps(receipt));return 0 if receipt['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
