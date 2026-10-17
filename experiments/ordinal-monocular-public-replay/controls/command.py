"""Bounded environment/AS for child commands plus exact post-command counters.
No subprocess is spawned here: execve retains the supervisor-owned PID/group.
"""
import hashlib,json,os,pathlib,re,resource,sys
H=pathlib.Path(__file__).resolve().parents[1]
PYTHON='/workspace/scratch/rgbd-odometry-venv/bin/python'
NODE='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
def environment():
 remove=['NODE_OPTIONS','NODE_PATH','NODE_REPL_EXTERNAL_MODULE','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_AUDIT']
 env={k:v for k,v in os.environ.items()if k not in remove}
 env.update(PYTHONDONTWRITEBYTECODE='1',PYTHONPYCACHEPREFIX=env['TMPDIR']+'/python-cache',NODE_DISABLE_COMPILE_CACHE='1',NODE_COMPILE_CACHE=env['TMPDIR']+'/node-cache',NODE_OPTIONS='--max-old-space-size=96',OPENBLAS_NUM_THREADS='1',BLIS_NUM_THREADS='1',OMP_NUM_THREADS='1',MKL_NUM_THREADS='1',NUMEXPR_NUM_THREADS='1',WALKTHU_DS_GEOMETRY_PATH='/workspace/scratch/indoor-runtime/experiments/basalt-carry-controls/geometry.py')
 return env
mode=sys.argv[1]
if mode=='node-adapter':os.execve(NODE,[NODE,'--max-old-space-size=96','--test','--test-concurrency=1','--test-reporter=tap',str(H/'adapter.test.mjs')],environment())
if mode in ['projection','derivation']:
 # NumPy/OpenBLAS map virtual address space independently from aggregate sampled RSS.
 resource.setrlimit(resource.RLIMIT_AS,(2*1024**3,2*1024**3))
 path=H/'producer.test.py'if mode=='projection'else H/'controls/derivation.test.py'
 os.execve(PYTHON,[PYTHON,'-B',str(path),'-v'],environment())
if mode!='counts':raise ValueError('fixed-command')
out=pathlib.Path(sys.argv[2]);tap=(out/'adapter8.stdout').read_text();counts={k:int(re.findall(r'^# '+k+r' (\d+)\s*$',tap,re.M)[-1])for k in ['tests','pass','fail','cancelled','skipped','todo']}
if counts!={'tests':8,'pass':8,'fail':0,'cancelled':0,'skipped':0,'todo':0}or len(re.findall(r'^ok \d+ - ',tap,re.M))!=8:raise ValueError('actual-exact-eight-node-controls')
results={'adapter':counts}
for label,count in [('projection4',4),('derivation1',1)]:
 text=(out/(label+'.stderr')).read_text()
 if re.findall(r'^Ran (\d+) tests? in ',text,re.M)!=[str(count)]or re.findall(r'^OK[ \t]*$',text,re.M)!=['OK']or re.search(r'\b(skipped|expected failures|unexpected successes)\b',text):raise ValueError('exact-unittest-count-no-skip:'+label)
 results[label]={'tests':count,'passed':count,'skipped':0}
results.update(total=13,public_images_opened=False,VO_or_PnP_executed=False,NumPy_imported_only_for_authored_projection=True)
body=(json.dumps(results,indent=2,sort_keys=True)+'\n').encode();path=out/'actual-counts.json'
with path.open('xb')as f:f.write(body);f.flush();os.fsync(f.fileno())
print(json.dumps({'status':'all-thirteen-controls-counted','counts_sha256':hashlib.sha256(body).hexdigest(),'total':13}),flush=True)
