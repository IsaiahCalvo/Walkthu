"""Exact11 binding actions; no public data inputs. Supervisor owns PID/group/environment."""
import hashlib,json,os,pathlib,re,sys
H=pathlib.Path(__file__).resolve().parents[1];NODE='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
if sys.argv[1]=='tests':
 remove=['NODE_OPTIONS','NODE_PATH','NODE_REPL_EXTERNAL_MODULE','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_AUDIT']
 env={k:v for k,v in os.environ.items()if k not in remove};env.update(NODE_DISABLE_COMPILE_CACHE='1',NODE_OPTIONS='--max-old-space-size=128',NODE_COMPILE_CACHE=env['TMPDIR']+'/node-cache',PYTHONDONTWRITEBYTECODE='1')
 os.execve(NODE,[NODE,'--max-old-space-size=128','--test','--test-concurrency=1','--test-reporter=tap',str(H/'adapter.test.mjs'),str(H/'binding.test.mjs')],env)
if sys.argv[1]!='counts':raise ValueError('fixed-action')
out=pathlib.Path(sys.argv[2]);text=(out/'binding11.stdout').read_text();counts={k:int(re.findall(r'^# '+k+r' (\d+)\s*$',text,re.M)[-1])for k in ['tests','pass','fail','cancelled','skipped','todo']}
if counts!={'tests':11,'pass':11,'fail':0,'cancelled':0,'skipped':0,'todo':0}or len(re.findall(r'^ok \d+ - ',text,re.M))!=11:raise ValueError('actual11unskipped')
body=(json.dumps({'schema':'ordinal-public-v2-binding-counts/v1','counts':counts,'public_images_or_GT_opened':False,'positive_PnP_or_VO_solver_executed':False,'actual_empty_bootstrap_lifecycle_executed':True},indent=2,sort_keys=True)+'\n').encode()
with(out/'actual-counts.json').open('xb')as f:f.write(body);f.flush();os.fsync(f.fileno())
print(json.dumps({'status':'actual11-counted','counts_sha256':hashlib.sha256(body).hexdigest()}),flush=True)
