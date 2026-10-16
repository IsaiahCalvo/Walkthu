# SPDX-License-Identifier: MIT
"""One isolated scalar-O3 estimator-TU build; never mutate the baseline cache."""
import argparse, hashlib, json, os, resource, shlex, signal, subprocess, time, uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXTERNAL = Path('/workspace/scratch/basalt-wasm-optimization-external')
class Interrupted(BaseException): pass

def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for block in iter(lambda: source.read(1024*1024), b''): digest.update(block)
    return digest.hexdigest()

def publish(path, value):
    temporary = path.with_suffix('.pending')
    temporary.write_text(json.dumps(value, indent=2)+'\n'); temporary.replace(path)

def members(group):
    found=[]
    for entry in Path('/proc').iterdir():
        if not entry.name.isdigit(): continue
        try:
            fields=(entry/'stat').read_text().rsplit(')',1)[1].split()
            if int(fields[2]) == group: found.append({'pid':int(entry.name),'state':fields[0],'start_ticks':fields[19]})
        except FileNotFoundError: pass
    return found

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--plan-sha256',required=True);args=parser.parse_args()
    EXTERNAL.mkdir(exist_ok=True); directory=EXTERNAL/uuid.uuid4().hex;directory.mkdir()
    receipt=directory/'receipt.json'; start=time.monotonic(); current=None
    result={'state':'pending','run_id':directory.name,'execution_cap_s':900,'cleanup_cap_s':20,'postcheck_cap_s':30,
            'compiler_jobs':1,'downloads':0,'commands':[],'native_qualified':False,'numerical_replay_executed':False}
    publish(receipt,result)
    def interrupt(signum,frame): raise Interrupted('signal-'+str(signum))
    signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)
    def verify(pins):
        for name,digest in pins.items():
            if time.monotonic()-start>900: raise TimeoutError('Inclusive execution budget')
            if sha(name)!=digest: raise ValueError('Frozen input changed: '+name)
    def size():
        total=sum(p.stat().st_size for p in directory.iterdir() if p.is_file())
        if total>256*1024*1024: raise ValueError('Monitored output threshold exceeded')
        return total
    def run(label,argv):
        nonlocal current
        actual=[str(directory/x[5:]) if isinstance(x,str) and x.startswith('$OUT/') else x for x in argv]
        record={'label':label,'argv':actual,'state':'pending'};result['commands'].append(record);publish(receipt,result)
        before=time.monotonic();log=directory/(label+'.log');remaining=900-(before-start)
        if remaining<=0: raise TimeoutError('Inclusive execution budget')
        def limits(): resource.setrlimit(resource.RLIMIT_FSIZE,(64*1024*1024,64*1024*1024))
        try:
            with log.open('wb') as output:
                current=subprocess.Popen(actual,cwd=directory,stdout=output,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits)
                record['pid']=current.pid;publish(receipt,result)
                try: record['exit_code']=current.wait(timeout=remaining)
                except subprocess.TimeoutExpired: record['timed_out']=True;raise TimeoutError(label)
            record['state']='passed' if record['exit_code']==0 else 'failed'
            if record['exit_code']!=0: raise RuntimeError('Command failed: '+label)
            residual=members(current.pid);record['group_after_exit']=residual
            if residual: raise RuntimeError('Command retained process group')
            current=None
        finally:
            record['wall_s']=time.monotonic()-before
            if log.exists():record['log_sha256']=sha(log)
            if record['state']=='pending':record['state']='interrupted-or-failed'
            publish(receipt,result)
        record['output_bytes_after']=size()
    try:
        plan_path=HERE/'plan.json'
        if sha(plan_path)!=args.plan_sha256: raise ValueError('Caller-pinned plan changed')
        plan=json.loads(plan_path.read_text());result['plan_sha256']=args.plan_sha256
        verify({str(HERE/name):value for name,value in plan['own_source_sha256'].items()})
        verify(plan['inputs_sha256']);verify(plan['headers_sha256'])
        run('sdk-verification',plan['sdk_verification_command'])
        run('baseline-relink',plan['baseline_relink_command'])
        if sha(directory/'baseline-relinked.wasm')!=plan['baseline_module_sha256']: raise ValueError('Baseline relink byte identity failed')
        run('scalar-o3-estimator',plan['optimized_compile_command'])
        # Recheck every actual compiler dependency, including newly introduced headers.
        dep=directory/'optimized.d';paths=shlex.split(dep.read_text().replace('\\\n',' ').split(':',1)[1])
        if not paths: raise ValueError('Compiler dependency closure absent')
        for path in paths:
            if path not in plan['headers_sha256'] and path not in plan['inputs_sha256']: raise ValueError('Unfrozen compiler dependency: '+path)
        run('scalar-o3-link',plan['optimized_link_command'])
        result.update(state='compiled-not-numerically-qualified',baseline_relink_identical=True,
          actual_dependency_files=len(set(paths)),output={'path':str(directory/'scalar-o3-estimator.wasm'),
            'bytes':(directory/'scalar-o3-estimator.wasm').stat().st_size,'sha256':sha(directory/'scalar-o3-estimator.wasm')})
    except BaseException as error:
        result.update(state='failed',failure_type=type(error).__name__,failure=str(error)[:1024])
    finally:
        result['execution_wall_s']=time.monotonic()-start
        signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN)
        cleanup=time.monotonic();errors=[]
        if current is not None:
            for sig in [signal.SIGTERM,signal.SIGKILL]:
                try:os.killpg(current.pid,sig)
                except ProcessLookupError:pass
                except OSError as error:errors.append(type(error).__name__)
                try:current.wait(timeout=1)
                except subprocess.TimeoutExpired:pass
            result['final_owned_group']=members(current.pid)
        else:result['final_owned_group']=[]
        result['cleanup_wall_s']=time.monotonic()-cleanup;result['cleanup_errors']=errors
        post=time.monotonic()
        try:
            if 'plan' in locals():
                if sha(HERE/'plan.json')!=args.plan_sha256:raise ValueError('Plan changed after build')
                # Postcheck has its own fixed deadline; original source/cache is never overwritten.
                for path,digest in {**plan['inputs_sha256'],**plan['headers_sha256'],**{str(HERE/k):v for k,v in plan['own_source_sha256'].items()}}.items():
                    if time.monotonic()-post>30:raise TimeoutError('Postcheck cap')
                    if sha(path)!=digest:raise ValueError('Frozen input changed after build: '+path)
            result['final_output_bytes']=size();result['inputs_unchanged']=True
        except BaseException as error:result.update(state='failed',postcheck_error=type(error).__name__+':'+str(error)[:512])
        result['postcheck_wall_s']=time.monotonic()-post;result['wall_s']=time.monotonic()-start
        if result['execution_wall_s']>900 or result['cleanup_wall_s']>20 or result['postcheck_wall_s']>30 or errors or result['final_owned_group']:result['state']='failed'
        publish(receipt,result)
    print(json.dumps({'state':result['state'],'receipt':str(receipt),'wall_s':result['wall_s']}))
    return 0 if result['state']=='compiled-not-numerically-qualified' else 1
if __name__=='__main__':raise SystemExit(main())
