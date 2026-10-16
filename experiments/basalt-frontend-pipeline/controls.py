"""MIT. One finite authored-control stage; no producer/host/WASM/public rows."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import time
import uuid

HERE=Path(__file__).resolve().parent


def main():
    started=time.monotonic()
    sys.dont_write_bytecode=True
    cli=argparse.ArgumentParser();cli.add_argument('--plan-sha256',required=True);args=cli.parse_args()
    folder=Path('/tmp/walkthu-basalt-frontend-pipeline-external')/('controls-'+str(uuid.uuid4()))
    folder.mkdir(parents=True)
    receipt={'status':'pending','whole_cap_s':120,'expected_controls':{'Python':7,'Node':9},'public_input':False,'backend_or_browser_execution':False,'native_qualified_positions':0,'jobs':[],'output':str(folder)}
    save=lambda:(folder/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
    save();runner=None;plan=None;child=None;current=None
    def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
    def deadline(*_):raise TimeoutError('authored-whole-deadline')
    try:
        signal.signal(signal.SIGALRM,deadline);signal.alarm(110)
        if sha(HERE/'plan.json')!=args.plan_sha256:raise ValueError('caller-plan-mismatch')
        plan=json.loads((HERE/'plan.json').read_text())
        if plan['execution_tree']!=str(HERE):raise ValueError('exact-execution-tree')
        for pin in plan['sources']+list(plan['runtime'].values()):
            path=Path(pin['path'])
            if str(path.resolve())!=pin['realpath'] or path.stat().st_size!=pin['bytes'] or sha(path)!=pin['sha256']:raise ValueError('source-or-tool-mismatch')
        spec=importlib.util.spec_from_file_location('verified_envelope_runner',HERE/'run.py');runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
        receipt['source_before']=runner.verify(plan)
        for path,digest in plan['native_closure_sha256'].items():
            if sha(path)!=digest:raise ValueError('native-source-tool-object-identity')
        if runner.children():raise ValueError('fresh-supervisor-has-children')
        import ctypes
        libc=ctypes.CDLL(None)
        if libc.prctl(36,1,0,0,0)!=0:raise OSError('subreaper-required')
        jobs=[('Python7',[plan['runtime']['python']['path'],'-m','unittest','-v','test_run','test_configuration']),
              ('Node9',[plan['runtime']['node']['path'],'--experimental-strip-types','--test',str(HERE/'contract.test.mjs'),str(HERE/'abi-tape.test.mjs'),str(HERE/'native-peer.test.mjs')]),
              ('NodeSyntax',[plan['runtime']['node']['path'],'--check',str(HERE/'case.mjs')])]
        env={**os.environ,'PYTHONDONTWRITEBYTECODE':'1',**{name:'1'for name in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','MKL_NUM_THREADS','VECLIB_MAXIMUM_THREADS','NUMEXPR_NUM_THREADS','OPENCV_FOR_THREADS_NUM')}}
        for name,command in jobs:
            current={'name':name,'status':'pending'};receipt['jobs'].append(current);save()
            remaining=110-(time.monotonic()-started)
            if remaining<=4:raise TimeoutError('no-control-budget')
            before=time.monotonic()
            def limits():resource.setrlimit(resource.RLIMIT_FSIZE,(33554432,33554432));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
            with (folder/(name+'.txt')).open('xb')as output:
                child=subprocess.Popen(command,cwd=HERE,stdout=output,stderr=subprocess.STDOUT,env=env,start_new_session=True,preexec_fn=limits)
                try:current['exit_code']=child.wait(timeout=min(45,remaining-4))
                finally:
                    current['remaining_owned']=runner.clean(child)
                    try:os.killpg(child.pid,0);current['group_absent']=False
                    except ProcessLookupError:current['group_absent']=True
            current['wall_s']=time.monotonic()-before
            current['status']='passed'if current.get('exit_code')==0 and current['group_absent'] and not current['remaining_owned']else'failed'
            child=None;save()
            if current['status']!='passed':raise ValueError('authored-job-failed')
        receipt['status']='passed'
    except BaseException as error:
        receipt.update(status='failed',error_type=type(error).__name__,reason=str(error)[:200])
        if current and current['status']=='pending':current['status']='failed-or-exit-unknown'
    finally:
        signal.alarm(0)
        try:
            receipt['remaining_owned']=runner.clean(child)if runner is not None else []
            if receipt['remaining_owned']:receipt['status']='failed'
            if plan is None or runner is None:raise ValueError('no-verified-plan')
            signal.alarm(max(1,int(120-(time.monotonic()-started))))
            receipt['source_after']=runner.verify(plan)
            for path,digest in plan['native_closure_sha256'].items():
                if sha(path)!=digest:raise ValueError('native-source-tool-object-changed')
            receipt['source_unchanged']=receipt.get('source_before')==receipt['source_after']
            if not receipt['source_unchanged']:receipt['status']='failed'
        except BaseException as error:receipt.update(status='failed',post_guard_error_type=type(error).__name__)
        finally:signal.alarm(0)
        receipt['retained_files']={p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in folder.iterdir()if p.is_file()and p.name!='receipt.json'}
        receipt['wall_s']=time.monotonic()-started
        if receipt['wall_s']>120:receipt.update(status='failed',whole_cap_exceeded=True)
        save()
        after=time.monotonic()-started
        if after>120:receipt.update(status='failed',post_publication_s=after);save()
    print(json.dumps({'status':receipt['status'],'wall_s':time.monotonic()-started,'output':str(folder)}))
    return 0 if receipt['status']=='passed'else 1


if __name__=='__main__':raise SystemExit(main())
