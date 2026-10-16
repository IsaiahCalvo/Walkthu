"""Original MIT. Bounded authored lifecycle controls only,20s inclusive; never runs a backend/public input."""
import hashlib,json,os,resource,subprocess,sys,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/native-worker-vio-external/controls')

def main():
 started=time.monotonic();run_id=str(uuid.uuid4());folder=ROOT/run_id

 if any(p.is_symlink()for p in [folder,*folder.parents]):raise ValueError('no-output-symlink')
 folder.mkdir(parents=True,exist_ok=False);target=folder/'receipt.json'
 receipt={'uuid':run_id,'status':'pending','whole_cap_s':20,'expected_controls':54,'target_execution':'not-started','public_input':False,'native_qualified_positions':0}
 def save():target.write_text(json.dumps(receipt,indent=2)+'\n')
 def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
 def verify():
  p=HERE/'source-freeze.json'
  if len(sys.argv)not in[2,3] or sha(p)!=sys.argv[1]:raise ValueError('explicit-reviewed-freeze-required')
  freeze=json.loads(p.read_text())
  if freeze['execution_tree']!=str(HERE):raise ValueError('exact-source-tree')
  for item in freeze['control_inputs']:
   file=Path(item['path'])
   if file.stat().st_size!=item['bytes']or sha(file)!=item['sha256']:raise ValueError('source-input-mismatch:'+str(file))
  return freeze
 child=None;owned=set();save()
 try:
  frozen=verify();receipt['freeze_sha256']=sys.argv[1];group=sys.argv[2]if len(sys.argv)==3 else None
  selected=frozen['control_groups'][group]if group is not None else {'files':frozen['control_files'],'count':frozen['control_count']}
  expected=selected['count'];receipt['expected_controls']=expected;receipt['control_group']=group or 'full-current'
  sys.path.insert(0,str(HERE.parent/'basalt-vio-reactor'));sys.path.insert(0,str(HERE.parent/'go-webview-vio-bridge'))
  from processes import cleanup,watch
  from reaping import enable_subreaper,cleanup_adopted
  receipt['subreaper']=enable_subreaper()
  remaining=20-4-(time.monotonic()-started)
  if remaining<=0:raise ValueError('no-launch-budget')
  command=[frozen['node_path'],'--test','--test-reporter=tap',*[str(HERE/f)for f in selected['files']]]
  with(folder/'stdout.log').open('wb')as log:
   def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(131072,131072))
   child=subprocess.Popen(command,preexec_fn=limits,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env={**os.environ,'NODE_OPTIONS':''})
   receipt.update(target_execution='started',pid=child.pid);save()
   try:receipt['exit_code']=watch(child,remaining,owned)
   except subprocess.TimeoutExpired:receipt.update(exit_code=124,timed_out=True)
   finally:receipt['cleanup']=cleanup(child,owned);receipt['adopted_cleanup']=cleanup_adopted();receipt['actual_exit_code']=child.returncode
  text=(folder/'stdout.log').read_text()
  counts={k:int(__import__('re').search(r'^# '+k+r' (\d+)$',text,__import__('re').M).group(1))for k in ['tests','pass','fail','skipped','todo']}
  receipt['actual_control_counts']=counts
  receipt['status']='passed'if receipt['exit_code']==0 and counts=={'tests':expected,'pass':expected,'fail':0,'skipped':0,'todo':0}else'failed'
 except BaseException as e:
  receipt.update(status='failed',reason=str(e)[:400])
  if child is not None:receipt['cleanup']=cleanup(child,owned);receipt['adopted_cleanup']=cleanup_adopted()
 finally:
  if child is not None:
   try:os.killpg(child.pid,0);receipt['group_absent']=False
   except ProcessLookupError:receipt['group_absent']=True
   if receipt.get('group_absent')is not True or receipt.get('cleanup',{}).get('active_owned_processes_after_cleanup',1)or receipt.get('adopted_cleanup',{}).get('remaining_owned_children',[None]):receipt['status']='failed'
  try:
   verify();receipt['final_source_guards']='passed'
   for p in folder.iterdir():
    if p.is_symlink()or p.stat().st_size>131072:raise ValueError('control-output-cap')
   log=folder/'stdout.log'
   if log.exists():receipt['stdout']={'bytes':log.stat().st_size,'sha256':sha(log)}
  except BaseException as e:receipt.update(status='failed',post_guard_error=str(e)[:400])
  receipt['wall_s']=time.monotonic()-started;receipt['measurement_scope']='through cleanup/final source guards/log hash; final write/return tail separately observed'
  if receipt['wall_s']>20:receipt.update(status='failed',inclusive_deadline_exceeded=True)
  save();post=time.monotonic()-started
  if post>20:receipt.update(status='failed',post_publication_s=post,inclusive_deadline_exceeded=True);save()
 print(json.dumps(receipt));return 0 if receipt['status']=='passed'else 1
if __name__=='__main__':raise SystemExit(main())
