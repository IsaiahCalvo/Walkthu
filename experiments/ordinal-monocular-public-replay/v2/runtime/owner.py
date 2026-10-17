"""Reuse reviewed generic owner; ONLY add mandatory oom_group_kill observation.
All command/cap/PPID/starttick/PG/subreaper/source/publication logic remains original.
Independent175TERM+5KILL/actualouter<180 includes this small import preamble.
"""
import hashlib,importlib.util,json,pathlib,sys,time
START=time.monotonic();R=pathlib.Path('/workspace/scratch/indoor-runtime/apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py')
args=sys.argv[1:];plan_path=pathlib.Path(args[args.index('--plan')+1]);expected=args[args.index('--expected-plan-sha256')+1]
raw=plan_path.read_bytes()
if hashlib.sha256(raw).hexdigest()!=expected:raise ValueError('exact-owner-plan')
plan=json.loads(raw)
for p in [R,R.parent/'verification.py']:
 pin=plan['inputs'][str(p)];body=p.read_bytes()
 if len(body)!=pin['bytes']or str(p.resolve())!=pin['realpath']or hashlib.sha256(body).hexdigest()!=pin['sha256']:raise ValueError('audited-owner-source')
sys.path.insert(0,str(R.parent));spec=importlib.util.spec_from_file_location('audited_generic_owner',R);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);original=module.stats
calls=0
def stats():
 global calls
 result=original();events={k:int(v)for k,v in (line.split()for line in pathlib.Path('/sys/fs/cgroup/memory.events').read_text().splitlines())}
 if 'oom_group_kill'not in events:raise RuntimeError('oom-group-counter-unknown')
 result['oom_group_kill']=events['oom_group_kill'];calls+=1
 if result['oom_group_kill']!=0:raise RuntimeError('oom-group-kill-nonzero')
 return result
module.stats=stats
code=module.main();elapsed=time.monotonic()-START
print(json.dumps({'wrapper':'stats-only-three-OOM-counter/v1','actual_wrapper_elapsed_s':elapsed,'three_OOM_observation_calls':calls,'generic_owner_exit':code,'actual_tool_exit_required':True}),flush=True)
raise SystemExit(code if code else (0 if elapsed<180 and calls>0 else 1))
