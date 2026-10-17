"""MIT. Pre-import authenticate the fixed root wrapper graph, then exec it in this PID.
Actual caller time-p wall and exit are required; this clock cannot include Python startup.
"""
import argparse,hashlib,json,os,sys,time
from pathlib import Path
START=time.monotonic()
p=argparse.ArgumentParser();p.add_argument('--plan',type=Path,required=True);p.add_argument('--sha256',required=True);p.add_argument('--admission',type=Path,required=True);p.add_argument('--admission-sha256',required=True);a=p.parse_args()
def read(path,wanted):
 b=Path(path).read_bytes()
 if hashlib.sha256(b).hexdigest()!=wanted:raise ValueError('exact-launch-metadata')
 return json.loads(b)
plan=read(a.plan,a.sha256);admission=read(a.admission,a.admission_sha256)
if admission.get('released')is not True or admission.get('wrapper_plan_sha256')!=a.sha256 or admission.get('stage_plan_sha256')!=plan['stage_plan_sha256']or admission.get('completion_actual_tool_exit')!=0:raise ValueError('explicit-exact-root-selective-build-admission')
if admission.get('additional_reservation_bytes')!=4352*1024**2 or plan['additional_reservation_bytes']!=4352*1024**2:raise ValueError('exact-4GiB-plus-root256-forecast')
if sorted(os.sched_getaffinity(0))!=[0]:raise ValueError('exact-CPU0')
for row in plan['inputs']:
 f=Path(row['path'])
 if f.stat().st_size!=row['bytes']or hashlib.sha256(f.read_bytes()).hexdigest()!=row['sha256']:raise ValueError('pre-import-source-tool-pin:'+str(f))
for path in plan['helper_absence_paths']:
 if Path(path).exists()or Path(path).is_symlink():raise ValueError('higher-priority-helper-shadow-not-admitted')
output=Path(plan['output'])
if output.exists()or any(q.is_symlink()for q in output.parents):raise ValueError('fresh-owned-wrapper-output')
for root,reserve in [('/workspace',576*1024**2),('/tmp',512*1024**2)]:
 fs=os.statvfs(root)
 if fs.f_bavail*fs.f_frsize<reserve:raise ValueError('forecast-output-cap-plus-effective-filesystem-reserve')
if time.monotonic()-START>=15:raise TimeoutError('bounded-pre-import-launch-source-check')
env={k:v for k,v in os.environ.items()if k not in ['PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_LIBRARY_PATH','CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','JAVA_TOOL_OPTIONS','_JAVA_OPTIONS','NODE_OPTIONS','NODE_PATH','TMPDIR']}
env.update(PYTHONDONTWRITEBYTECODE='1',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MKL_NUM_THREADS='1',CMAKE_BUILD_PARALLEL_LEVEL='1',LANG='C.UTF-8',LC_ALL='C.UTF-8')
print(json.dumps({'launcher_and_wrapper_PID':os.getpid(),'wrapper_plan_sha256':a.sha256,'preimport_helper_graph_verified':True,'preexec_s_lower_bound':time.monotonic()-START,'actual_outer_tool_wall_and_exit_required':True}),flush=True)
root=Path('/workspace/scratch/indoor-runtime/experiments/native-realtime-budget/supervise.py')
os.execve(sys.executable,[sys.executable,'-B',str(root),'--plan',str(a.plan),'--sha256',a.sha256,'--output',str(output)],env)
