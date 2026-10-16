import hashlib,json,os,pathlib,signal,subprocess,time,sys
root=pathlib.Path(sys.argv[1]).resolve()
out=root/'docs/research/indoor-final-integration'
receipt=out/'motion-integrated-gate-v2.json'
log=out/'motion-integrated-gate-v2.log'
assert not receipt.exists() and not log.exists(), 'retain old attempts; choose a new identity'
source={p:subprocess.check_output(['git','rev-parse',f'HEAD:{p}'],cwd=root,text=True).strip() for p in ['apps','packages']}
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
env=os.environ.copy();env['VITEST_MAX_WORKERS']='2'
start=time.monotonic();timed=False
with log.open('wb') as f:
 p=subprocess.Popen(['npm','run','verify:lint'],cwd=root,env=env,stdout=f,stderr=subprocess.STDOUT,start_new_session=True)
 try: code=p.wait(timeout=2400)
 except subprocess.TimeoutExpired:
  timed=True;os.killpg(p.pid,signal.SIGTERM)
  try: code=p.wait(timeout=5)
  except subprocess.TimeoutExpired: os.killpg(p.pid,signal.SIGKILL);code=p.wait(timeout=5)
remaining=False
try:os.killpg(p.pid,0);remaining=True
except ProcessLookupError:pass
if remaining:
 os.killpg(p.pid,signal.SIGTERM)
 # Outcome retains residual-process detection even after cleanup.
result={'schema':'walkthu-motion-integrated-gate-v2','command':['npm','run','verify:lint'],'environment_override':{'VITEST_MAX_WORKERS':'2'},'source_commit':head,'source_trees':source,'wall_cap_s':2400,'cleanup_grace_s':5,'process_group_id':p.pid,'elapsed_s':time.monotonic()-start,'exit_code':code,'timed_out':timed,'original_process_group_present_after_exit':remaining,'log_sha256':hashlib.sha256(log.read_bytes()).hexdigest(),'evidence_limits':['Installed cloud dependencies; no device/hardware walk or physical positioning qualification.','New app source snapshot; prior separately successful build is not substituted for this result.']}
receipt.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result));raise SystemExit(1 if code or remaining else 0)
