# SPDX-License-Identifier: MIT
"""Capture outer Bash identity and invocation-to-exit timing without retry."""
import hashlib,json,os,pathlib,signal,subprocess,sys,time,uuid
HERE=pathlib.Path(__file__).resolve().parent
START=time.monotonic()
planpath=HERE/('plan-'+sys.argv[1]+'.json');raw=planpath.read_bytes();digest=hashlib.sha256(raw).hexdigest()
if digest!=sys.argv[2]:raise RuntimeError('observer-exact-plan')
plan=json.loads(raw)
caller=pathlib.Path('/tmp')/('indoor-basalt-ordinal-low12-caller-'+str(uuid.uuid4()));caller.mkdir()
def identity(pid):
 try:
  s=pathlib.Path(f'/proc/{pid}/stat').read_text().rsplit(')',1)[1].split()
  return {'pid':pid,'start':s[19],'pgid':int(s[2])}
 except FileNotFoundError:return None
command=['bash','-c','time -p timeout -k 3s '+str(plan['limits']['whole_seconds']-5)+'s "$1" -B "$2" "$3" "$4"','basalt-ordinal',plan['python'],str(HERE/'run.py'),str(planpath),digest]
launch={'schema':'basalt-ordinal-outer-observer/v1','self':identity(os.getpid()),'command':command,'plan_sha256':digest,'scope':'After observer stdlib imports through outer Bash exit and result publication; Bash time -p invocation-to-exit separately recorded.'}
(caller/'launch.json').write_text(json.dumps(launch,indent=2)+'\n')
with(caller/'stdout').open('xb')as stdout,(caller/'stderr').open('xb')as stderr:
 child=subprocess.Popen(command,stdout=stdout,stderr=stderr,start_new_session=True,env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1','WALKTHU_BASALT_ORDINAL_OBSERVER_PID':str(os.getpid()),'WALKTHU_BASALT_ORDINAL_OBSERVER_START':identity(os.getpid())['start']},preexec_fn=lambda:os.sched_setaffinity(0,{3}))
 captured=identity(child.pid)
 try:child.wait(timeout=plan['limits']['whole_seconds']+2)
 except subprocess.TimeoutExpired:
  os.killpg(child.pid,signal.SIGKILL);child.wait(timeout=2)
 result={'schema':launch['schema'],'outer_bash':captured,'outer_bash_epoch_remaining':identity(child.pid)==captured,'exit_code':child.returncode,'elapsed_s':time.monotonic()-START,'stdout_bytes':(caller/'stdout').stat().st_size,'stderr_bytes':(caller/'stderr').stat().st_size,'plan_sha256':digest}
 if result['stdout_bytes']>65536 or result['stderr_bytes']>65536:raise RuntimeError('observer-output-cap')
 result['stdout_sha256']=hashlib.sha256((caller/'stdout').read_bytes()).hexdigest();result['stderr_sha256']=hashlib.sha256((caller/'stderr').read_bytes()).hexdigest()
 (caller/'result.json').write_text(json.dumps(result,indent=2)+'\n')
 print(json.dumps({'caller':str(caller),**result}),flush=True)
raise SystemExit(child.returncode)
