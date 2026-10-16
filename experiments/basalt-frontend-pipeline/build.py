"""MIT. Compile exactly one new ingress TU/link; cached original math objects immutable."""
import argparse,ctypes,hashlib,importlib.util,json,math,os,resource,signal,subprocess,sys,time,uuid
from pathlib import Path
HERE=Path(__file__).resolve().parent


def main():
    started=time.monotonic();sys.dont_write_bytecode=True
    cli=argparse.ArgumentParser();cli.add_argument('--plan-sha256',required=True);args=cli.parse_args()
    base=Path('/tmp/walkthu-basalt-frontend-pipeline-external');folder=base/('build-'+str(uuid.uuid4()));folder.mkdir(parents=True)
    r={'status':'pending','id':folder.name,'whole_cap_s':600,'execution_cap_s':570,'plan_sha256':args.plan_sha256,'commands':[],'native_qualified_positions':0,'output':str(folder)}
    save=lambda:(folder/'receipt.json').write_text(json.dumps(r,indent=2)+'\n')
    save();plan=None;runner=None;child=None
    def remaining():
        value=600-(time.monotonic()-started)
        if value<=0:raise TimeoutError('whole-build-deadline')
        return value
    def sha(path):
        digest=hashlib.sha256()
        with Path(path).open('rb')as source:
            for block in iter(lambda:source.read(65536),b''):remaining();digest.update(block)
        return digest.hexdigest()
    def alarm(*_):raise TimeoutError('inclusive-build-deadline')
    def git_pins():
        for tree,pin in plan['original_source_clean_pins'].items():
            base=Path('/workspace/scratch/basalt-runtime-external')/tree
            head=subprocess.check_output(['git','-C',str(base),'rev-parse','HEAD'],text=True,timeout=min(5,remaining())).strip()
            state=subprocess.check_output(['git','-C',str(base),'status','--porcelain'],text=True,timeout=min(5,remaining()))
            if head!=pin or state:raise ValueError('original-source-pin-or-cleanliness')
    def disk():
        value=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
        if value>128*1024**2:raise ValueError('new-build-disk-cap')
        return value
    def command(argv,cap):
        nonlocal child
        seconds=min(cap,570-(time.monotonic()-started)-4)
        if seconds<=0:raise TimeoutError('no-build-child-budget')
        disk();entry={'argv':argv,'status':'started'};r['commands'].append(entry);save();before=time.monotonic()
        def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
        with(folder/('job-'+str(len(r['commands']))+'.txt')).open('xb')as log:
            child=subprocess.Popen(argv,cwd=HERE,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,
              env={**os.environ,'OMP_NUM_THREADS':'1','OPENBLAS_NUM_THREADS':'1'})
            try:entry['exit_code']=child.wait(timeout=seconds)
            finally:
                entry['remaining_owned']=runner.clean(child)
                try:os.killpg(child.pid,0);entry['group_absent']=False
                except ProcessLookupError:entry['group_absent']=True
                entry['wall_s']=time.monotonic()-before
        child=None;entry['status']='passed'if entry.get('exit_code')==0 and entry['group_absent']and not entry['remaining_owned']else'failed';disk();save()
        if entry['status']!='passed':raise RuntimeError('native-child-failed')
    try:
        def interrupted(*_):raise InterruptedError('caller-interrupted')
        signal.signal(signal.SIGTERM,interrupted);signal.signal(signal.SIGINT,interrupted)
        signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,math.ceil(570-(time.monotonic()-started))))
        if any(os.environ.get(key)for key in ['CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','LD_PRELOAD']):raise ValueError('ambient-build-input')
        if sha(HERE/'plan.json')!=args.plan_sha256:raise ValueError('caller-plan-identity')
        plan=json.loads((HERE/'plan.json').read_text())
        if plan['execution_tree']!=str(HERE):raise ValueError('exact-execution-tree')
        spec=importlib.util.spec_from_file_location('pipeline_run',HERE/'run.py');runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
        runner.WHOLE_DEADLINE=started+600;r['source_before']=runner.verify(plan)
        for path,digest in plan['native_closure_sha256'].items():
            if sha(path)!=digest:raise ValueError('original-native-closure-identity')
        git_pins()
        if ctypes.CDLL(None).prctl(36,1,0,0,0)!=0 or runner.children():raise ValueError('fresh-subreaper-required')
        binary=folder/'basalt_frontend';obj=folder/'frontend.o';dep=folder/'frontend.d'
        commands=[[str(binary)if token=='@BINARY@'else str(obj)if token=='@OBJECT@'else str(dep)if token=='@DEPFILE@'else token for token in job]for job in plan['native_commands']]
        command(commands[0],450);command(commands[1],60)
        deps=dep.read_text().replace('\\\n',' ').split(':',1)[1].split()
        known={**plan['native_closure_sha256'],**{v['path']:v['sha256']for v in plan['sources']}}
        r['actual_compile_dependencies']={}
        for path in deps:
            path=str(Path(path).resolve());digest=sha(path)
            if known.get(path)!=digest:raise ValueError('unfrozen-actual-compile-dependency')
            r['actual_compile_dependencies'][path]=digest
        raw=subprocess.check_output(['/usr/bin/ldd',str(binary)],timeout=min(5,remaining()),text=True)
        if len(raw)>65536 or 'not found'in raw:raise ValueError('bounded-complete-linked-runtime')
        r['actual_runtime_sha256']={}
        for line in raw.splitlines():
            fields=line.strip().split();path=fields[2]if len(fields)>2 and fields[1]=='=>'else fields[0]if fields and fields[0].startswith('/')else None
            if path:
                digest=sha(path)
                if known.get(path)!=digest and known.get(str(Path(path).resolve()))!=digest:raise ValueError('unfrozen-actual-runtime')
                r['actual_runtime_sha256'][path]=digest
        if not r['actual_runtime_sha256']:raise ValueError('actual-runtime-empty')
        command([str(binary),'--self-test'],10)
        command([plan['runtime']['node']['path'],'--experimental-strip-types',str(HERE/'native-check.mjs'),str(binary),plan['runtime']['calibration']['path'],plan['runtime']['config']['path'],str(folder),plan['runtime']['authoredReference']['path']],30)
        r['native_frontend']={'path':str(binary),'bytes':binary.stat().st_size,'sha256':sha(binary)};r['runtime_closure_complete']=True
        r['status']='completed-native-build'
    except BaseException as e:r.update(status='failed',error_type=type(e).__name__,reason=str(e)[:200])
    finally:
        signal.alarm(0)
        try:
            if runner:r['remaining_owned']=runner.clean(child)
            if plan is None or runner is None:raise ValueError('no-verified-plan')
            signal.alarm(max(1,math.ceil(remaining())));r['source_after']=runner.verify(plan)
            for path,digest in plan['native_closure_sha256'].items():
                if sha(path)!=digest:raise ValueError('native-input-changed')
            git_pins()
            r['source_unchanged']=r['source_before']==r['source_after']
            if not r['source_unchanged']or r['remaining_owned']:r['status']='failed'
            r['new_disk_bytes']=disk()
        except BaseException as e:r.update(status='failed',post_guard_error_type=type(e).__name__)
        finally:signal.alarm(0)
        r['wall_s']=time.monotonic()-started
        if r['wall_s']>600:r['status']='failed'
        save();r['post_publication_s']=time.monotonic()-started
        if r['post_publication_s']>600:r['status']='failed';save()
    print(json.dumps({'status':r['status'],'wall_s':time.monotonic()-started,'receipt':str(folder/'receipt.json'),'receipt_sha256':hashlib.sha256((folder/'receipt.json').read_bytes()).hexdigest()}))
    return 0 if r['status']=='completed-native-build'else 1


if __name__=='__main__':raise SystemExit(main())
