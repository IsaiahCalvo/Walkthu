"""MIT. Fresh WASM continuity producer, serial compiler and immutable cache guards."""
from pathlib import Path
import argparse,ctypes,hashlib,json,math,os,resource,shlex,signal,subprocess,time,shutil
# This exact already-executed cleanup helper is source-pinned in the build plan.
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from run_trace import cleanup,children
from resource_watch import ResourceWatch
HERE=Path(__file__).resolve().parent

def main():
    start=time.monotonic();cli=argparse.ArgumentParser();cli.add_argument('--plan',required=True,type=Path);cli.add_argument('--sha256',required=True);cli.add_argument('--output',required=True,type=Path);a=cli.parse_args()
    folder=a.output.resolve();base=Path('/tmp/walkthu-basalt-solver-health-external')
    if folder.parent!=base or folder.exists()or any(p.is_symlink()for p in [base,*base.parents]):raise ValueError('fresh-output')
    folder.mkdir(parents=True)
    r={'status':'pending','passed':False,'whole_cap_s':900,'execution_cap_s':840,'steps':{},'GT_read':False,'new_equations':False,'artifact_promotion':False};child=None;plan=None;watch=None
    save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
    save()
    def sha(path):
        h=hashlib.sha256()
        with Path(path).open('rb')as f:
            for block in iter(lambda:f.read(65536),b''):
                if time.monotonic()-start>=900:raise TimeoutError('whole-cap')
                h.update(block)
        return h.hexdigest()
    def verify():
        if sha(a.plan)!=a.sha256:raise ValueError('caller-plan')
        result={}
        for path,expected in plan['tool_realpaths'].items():
            if str(Path(path).resolve())!=expected:raise ValueError('tool-realpath-drift')
        for path,digest in plan['known_sha256'].items():
            if sha(path)!=digest:raise ValueError('old-source-cache-identity')
            result[path]=digest
        for pin in plan['sources']:
            p=Path(pin['path'])
            if p.is_symlink()or not p.is_file()or p.stat().st_size!=pin['bytes']or sha(p)!=pin['sha256']:raise ValueError('source-identity')
            result[str(p)]=pin['sha256']
        return result
    def command(name,argv,cap):
        nonlocal child
        row=r['steps'][name];row.update(status='pending',command=argv);save();t=time.monotonic()
        remaining=840-(t-start)
        if remaining<=4:raise TimeoutError('no-stage-budget')
        watch.sample(name+'-before-launch');r['resource_guard']=watch.summary;save()
        with(folder/(name+'.txt')).open('x')as log:
            def limits():
                resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(128*1024**2,128*1024**2))
                if argv[0].endswith(('clang++','c++')):resource.setrlimit(resource.RLIMIT_AS,(6*1024**3,6*1024**3))
            child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env={**os.environ,'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1','PYTHONDONTWRITEBYTECODE':'1'});row['pid']=child.pid;save()
            try:
                stage_deadline=t+min(cap,remaining-4)
                while True:
                    watch.sample(name);r['resource_guard']=watch.summary
                    left=stage_deadline-time.monotonic()
                    if left<=0:row['timed_out']=True;break
                    try:row['exit_code']=child.wait(timeout=min(.5,left));break
                    except subprocess.TimeoutExpired:pass
                watch.sample(name+'-terminal')
            except BaseException as error:
                row['resource_or_control_error']=type(error).__name__;row['resource_or_control_reason']=str(error);raise
            finally:
                row['remaining_owned']=cleanup(child)
                try:os.killpg(child.pid,0);row['group_absent']=False
                except ProcessLookupError:row['group_absent']=True
                row['wall_s']=time.monotonic()-t
                row['status']='passed'if row.get('exit_code')==0 and not row.get('timed_out')and not row.get('resource_or_control_error')and not row['remaining_owned']and row['group_absent']else'failed'
                child=None;save()
        if row['status']!='passed':raise RuntimeError('step-failed')
    try:
        def interrupted(*_):raise InterruptedError('caller-interrupted')
        def deadline(*_):raise TimeoutError('execution-cap')
        signal.signal(signal.SIGINT,interrupted);signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGALRM,deadline);signal.alarm(840)
        if any(os.environ.get(k)for k in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']):raise ValueError('ambient-compiler-input')
        if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or children():raise ValueError('fresh-subreaper')
        if sha(a.plan)!=a.sha256:raise ValueError('caller-plan')
        plan=json.loads(a.plan.read_text());r['plan_sha256']=a.sha256;r['actual_affinity']=sorted(os.sched_getaffinity(0))
        r['steps']={x['name']:{'status':'not-executed'}for x in plan['commands']};r['steps']['sdk-verify']={'status':'not-executed'};r['source_before']=verify();watch=ResourceWatch(folder);watch.sample('preflight');r['resource_guard']=watch.summary;save()
        for name in ['baseline','tracking240','exploratory480']:(folder/name).mkdir()
        command('sdk-verify',plan['sdk_command'],180)
        known={**plan['known_sha256'],**{p['path']:p['sha256']for p in plan['sources']}}
        r['dependency_evidence']={}
        reused=plan.get('reuse_estimator')
        if reused is not None:
            r['steps']['estimator-reuse']={'status':'pending'};save();watch.sample('estimator-reuse')
            for path,digest in reused['dependency_sha256'].items():
                if known.get(path)!=digest or sha(path)!=digest:raise ValueError('reused-estimator-compiled-input-drift')
            shutil.copyfile(reused['object']['path'],folder/'wasm-estimator.o')
            shutil.copyfile(reused['depfile']['path'],folder/'wasm-estimator.d')
            if sha(folder/'wasm-estimator.o')!=reused['object']['sha256'] or sha(folder/'wasm-estimator.d')!=reused['depfile']['sha256']:raise ValueError('copied-completed-estimator-identity')
            r['steps']['estimator-reuse']={'status':'passed','origin':reused['receipt'],'object':reused['object'],'depfile':reused['depfile'],'original_compiler_command':reused['original_compiler_command'],'new_estimator_compile':False,'retrospective_original_header_admission':reused['retrospective_admission']}
            r['dependency_evidence']['estimator-reuse']=reused['dependency_sha256'];save()
        for reused in plan.get('reuse_bridges',[])+plan.get('reuse_wrappers',[]):
            name=reused['stage']+'-reuse';r['steps'][name]={'status':'pending'};save();watch.sample(name)
            for path,digest in reused['dependency_sha256'].items():
                if known.get(path)!=digest or sha(path)!=digest:raise ValueError('reused-bridge-compiled-input-drift')
            for extension,key in [('.o','object'),('.d','depfile')]:
                target=folder/(reused['basename']+extension);shutil.copyfile(reused[key]['path'],target)
                if sha(target)!=reused[key]['sha256']:raise ValueError('copied-completed-bridge-identity')
            r['steps'][name]={'status':'passed','origin':reused['receipt'],'object':reused['object'],'depfile':reused['depfile'],'original_compiler_command':reused['original_compiler_command'],'new_bridge_compile':False};r['dependency_evidence'][name]=reused['dependency_sha256'];save()
        for job in plan['commands']:
            argv=[v.replace('@BUILD@',str(folder))for v in job['command']];command(job['name'],argv,job['cap_s'])
            dep=job.get('depfile',job.get('excluded_header_depfile'))
            if dep:
                paths=shlex.split((folder/dep).read_text().replace('\\\n',' ').split(':',1)[1]);evidence={}
                for item in paths:
                    p=Path(item).resolve();digest=sha(p)
                    if known.get(str(p))!=digest:raise ValueError('undeclared-compile-dependency')
                    if job.get('excluded_header_depfile')and p.name in ['sqrt_keypoint_vio.h','collector.h','residual_collector.h']:raise ValueError('cached-unit-sees-changed-header')
                    evidence[str(p)]=digest
                if job['name']!='unaffected-config-header-preflight'and str(Path(plan['prepared'])/'include/basalt/vi_estimator/sqrt_keypoint_vio.h')not in evidence and job['name']=='estimator':raise ValueError('new-worker-header-not-used')
                r['dependency_evidence'][job['name']]=evidence;save()
            if job['name']=='tracking240-link'and plan.get('reuse_wrappers'):
                if sha(folder/'tracking240/reactor.wasm')!=plan['reuse_wrappers'][0]['module']['sha256']:raise ValueError('reused-tracking-module-byte-difference')
                r['tracking240_relink_byte_exact']=True;save()
            if job['name']=='baseline-exact-link':
                if sha(folder/'baseline/reactor.wasm')!=plan['baseline_module']['sha256']:raise ValueError('original-mono-byte-difference')
                r['baseline_byte_exact']=True;save()
        r['artifacts']={}
        for label in plan['profiles']:
            p=folder/label/'reactor.wasm';r['artifacts'][label]={'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
        r.update(status='completed-continuity-producer-build',passed=True,runtime_qualification=False)
    except BaseException as e:r.update(status='failed',passed=False,error_type=type(e).__name__,failure_reason=str(e)if str(e).replace('-','').isalnum()and len(str(e))<100 else'external-details-only')
    finally:
        signal.alarm(0);r['remaining_owned']=cleanup(child)
        if watch is not None:r['resource_guard']=watch.summary
        try:
            if plan is None or time.monotonic()-start>=900:raise TimeoutError('postguard-cap')
            signal.alarm(max(1,math.ceil(900-(time.monotonic()-start))));r['source_after']=verify();r['source_unchanged']=r.get('source_before')==r['source_after']
            if not r['source_unchanged']:r.update(status='failed',passed=False)
        except BaseException as e:r.update(status='failed',passed=False,postguard_error=type(e).__name__)
        finally:signal.alarm(0)
        r['elapsed_s']=time.monotonic()-start;r['total_external_bytes']=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
        if r['elapsed_s']>=900 or r['remaining_owned']or r['total_external_bytes']>256*1024**2:r.update(status='failed',passed=False)
        save();r['post_publication_checkpoint_s']=time.monotonic()-start;save()
    print(json.dumps({'status':r['status'],'output':str(folder),'elapsed_s':r['elapsed_s']}));return 0 if r['passed']else 1
if __name__=='__main__':raise SystemExit(main())
