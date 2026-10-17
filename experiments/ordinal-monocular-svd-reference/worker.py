"""MIT. Exact same authored matrix; JS seal completes BEFORE NumPy process starts."""
import hashlib,json,os,resource,subprocess,time
from pathlib import Path
from run import verify
H=Path(__file__).resolve().parent
M=1024**2

def execute(plan):
    start=time.monotonic();out=Path(plan['output']);child=None
    r={'schema':'walkthu-same-A-SVD-reference-worker/v1','status':'pending','child_exit':1,'source_unchanged':False,
       'source_pre_held':False,'source_post_held':False,'stages':[],'initializer_controls_rerun':False,'camera_or_public_data_read':False}
    def save():
        with(out/'worker.json').open('w')as f:json.dump(r,f,sort_keys=True,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
    save()
    try:
        verify(plan);r['source_pre_held']=True
        tmp=out/'tmp';cache=out/'node-cache';tmp.mkdir();cache.mkdir()
        env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','LC_ALL':'C.UTF-8','TZ':'UTC','TMPDIR':str(tmp),'NODE_COMPILE_CACHE':str(cache),
             'PYTHONDONTWRITEBYTECODE':'1','PYTHONNOUSERSITE':'1','OPENBLAS_NUM_THREADS':'1','OMP_NUM_THREADS':'1','MKL_NUM_THREADS':'1','BLIS_NUM_THREADS':'1'}
        stages=[('original-JSfeat',[plan['node'],'--max-old-space-size=128','--max-semi-space-size=16',str(H/'direct.mjs'),plan['_plan_file'],plan['_plan_sha256'],str(out)],10,None),
                ('NumPy-reference',[plan['numpy_python'],'-B',str(H/'reference.py'),plan['_plan_file'],plan['_plan_sha256'],str(out)],15,2*1024**3)]
        sealed={}
        for name,argv,cap,AS in stages:
            verify(plan)
            for path,digest in sealed.items():
                if hashlib.sha256(Path(path).read_bytes()).hexdigest()!=digest:raise ValueError('sealed-JS-factor-drift')
            child=None
            row={'name':name,'status':'started','actual_exit':None};r['stages'].append(row);save();at=time.monotonic()
            def limits():
                if AS is not None:resource.setrlimit(resource.RLIMIT_AS,(AS,AS))
                resource.setrlimit(resource.RLIMIT_FSIZE,(2*M,2*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
            try:
                with(out/(name+'.log')).open('xb')as log:
                    child=subprocess.Popen(argv,cwd=H,env=env,stdout=log,stderr=subprocess.STDOUT,preexec_fn=limits)
                    code=child.wait(timeout=min(cap,max(.001,35-(time.monotonic()-start))))
            finally:
                if child is not None and child.poll()is None:child.kill();child.wait(timeout=.5)
                row.update(actual_exit=None if child is None else child.poll(),wall_s=time.monotonic()-at)
                row['status']='passed'if row['actual_exit']==0 and row['wall_s']<cap else'failed-or-incomplete';save()
            if code!=0 or row['wall_s']>=cap:raise ValueError('actual-stage-failed:'+name)
            if name=='original-JSfeat':
                for file in('js-factors.json','js-factor-seal.json'):sealed[str(out/file)]=hashlib.sha256((out/file).read_bytes()).hexdigest()
        verify(plan)
        for path,digest in sealed.items():
            if hashlib.sha256(Path(path).read_bytes()).hexdigest()!=digest:raise ValueError('final-JS-factor-drift')
        metrics=json.loads((out/'metrics.json').read_bytes())
        if metrics['matrix_sha256']!=plan['matrix']['sha256']or metrics['status']!='completed-diagnostic-not-algorithm-pass':raise ValueError('exact-diagnostic-completion')
        r.update(status='passed',child_exit=0,source_unchanged=True,matrix_sha256=metrics['matrix_sha256'],
                 active_checks_under_original_gate=metrics['active_checks_under_original_gate'],numerical_gate_changed=False)
    except BaseException as error:r.update(status='failed',child_exit=1,error=type(error).__name__+': '+str(error)[:256])
    finally:
        if child is not None and child.poll()is None:
            try:child.kill();child.wait(timeout=.5)
            except BaseException:r.update(status='failed',child_exit=1,cleanup_unknown=True)
        try:verify(plan);r['source_post_held']=True
        except BaseException:r.update(status='failed',child_exit=1,source_unchanged=False)
        r['worker_wall_s']=time.monotonic()-start
        if r['worker_wall_s']>=35:r.update(status='failed',child_exit=1)
        save()
    b=(out/'worker.json').read_bytes();print(json.dumps({'receipt':str(out/'worker.json'),'sha256':hashlib.sha256(b).hexdigest()}),flush=True)
    return r['child_exit']
