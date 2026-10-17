"""MIT. Authored18 control dispatcher. No image/data/solver action exists."""
import hashlib,json,os,pathlib,re,resource,sys
H=pathlib.Path(__file__).resolve().parents[1]
P='/workspace/scratch/rgbd-odometry-venv/bin/python';N='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
remove={'NODE_OPTIONS','NODE_PATH','NODE_REPL_EXTERNAL_MODULE','PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_AUDIT'}
env={k:v for k,v in os.environ.items()if k not in remove};env.update(NODE_DISABLE_COMPILE_CACHE='1',NODE_COMPILE_CACHE=env['TMPDIR']+'/node-cache',PYTHONDONTWRITEBYTECODE='1',PYTHONPYCACHEPREFIX=env['TMPDIR']+'/python-cache',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MKL_NUM_THREADS='1',BLIS_NUM_THREADS='1',NUMEXPR_NUM_THREADS='1',WALKTHU_DS_GEOMETRY_PATH='/workspace/scratch/indoor-runtime/experiments/basalt-carry-controls/geometry.py')
mode=sys.argv[1]
if mode=='port-packet':os.execve(N,[N,'--max-old-space-size=128','--test','--test-concurrency=1','--test-reporter=tap',str(H/'local-feature-port.test.cjs'),str(H/'packet.test.mjs')],env)
if mode in ['projection','inverse']:
 if mode=='projection':resource.setrlimit(resource.RLIMIT_AS,(2147483648,2147483648))
 os.execve(P,[P,'-B',str(H/('producer.test.py'if mode=='projection'else'inverse.test.py'))],env)
if mode!='counts':raise ValueError('authored-only-fixed-action')
out=pathlib.Path(sys.argv[2]);text=(out/'portPacket13.stdout').read_text();counts={k:int(re.findall(r'^# '+k+r' (\d+)\s*$',text,re.M)[-1])for k in ['tests','pass','fail','cancelled','skipped','todo']}
if counts!={'tests':13,'pass':13,'fail':0,'cancelled':0,'skipped':0,'todo':0}or len(re.findall(r'^ok \d+ - ',text,re.M))!=13:raise ValueError('actual13unskipped-required')
for label,n in [('projection4',4),('inverse1',1)]:
 value=(out/(label+'.stderr')).read_text()
 if not re.search(r'Ran '+str(n)+r' tests? in ',value)or not re.search(r'^OK\s*$',value,re.M)or re.search(r'\b(skipped|FAILED|expected failures)\b',value):raise ValueError('actual-python-count-'+label)
body=(json.dumps({'schema':'ordinal-public320-authored18-counts/v1','node':counts,'authored_projection':4,'inverse':1,'total':18,'public_images_GT_or_solver_executed':False,'numpy_authored_raster_executed':True},indent=2,sort_keys=True)+'\n').encode()
with(out/'actual-counts.json').open('xb')as f:f.write(body);f.flush();os.fsync(f.fileno())
print(json.dumps({'actual18':True,'counts_sha256':hashlib.sha256(body).hexdigest()}),flush=True)
