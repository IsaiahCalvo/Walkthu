"""Release-gated outer resource monitor for the unchanged full application gate."""
import argparse
import ast
import ctypes
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import threading
import time
import types
import uuid
from next_binding import NextBinding, require_workspace_admission
from shared_dist_binding import SharedDistBinding, BuildInfoBinding

START = time.monotonic()
HERE = Path(__file__).resolve().parent

def digest(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def tool_failures(tools):
    failures=[]
    for name,value in tools.items():
        try:
            if digest(value['path'])!=value['sha256']: failures.append('changed: '+name)
        except (OSError,KeyError,TypeError) as error: failures.append('unreadable: '+name+': '+repr(error))
    return failures

def owned(group=None):
    result = []
    for p in Path('/proc').glob('[0-9]*'):
        try:
            f = (p / 'stat').read_text().rsplit(') ', 1)[1].split()
            if int(f[1]) == os.getpid() or (group is not None and int(f[2]) == group):
                result.append({'pid': int(p.name), 'state': f[0], 'ppid': int(f[1]), 'pgid': int(f[2]), 'start_ticks': int(f[19])})
        except (OSError, ValueError, IndexError): pass
    return result

def send(item, number):
    try:
        f = Path('/proc', str(item['pid']), 'stat').read_text().rsplit(') ', 1)[1].split()
        if int(f[19]) == item['start_ticks']: os.kill(item['pid'], number)
    except (OSError, ValueError, IndexError): pass

def reap():
    try:
        while os.waitpid(-1, os.WNOHANG)[0]: pass
    except ChildProcessError: pass

def cleanup(child, limit=30):
    """Only this wrapper's group/adopted children; callers keep monitoring live."""
    start = time.monotonic(); original = owned(child.pid if child else None)
    while time.monotonic() - start < limit:
        reap(); remaining = owned(child.pid if child else None)
        if not remaining: break
        for item in remaining:
            if item['state'] != 'Z': send(item, signal.SIGTERM if time.monotonic()-start < min(5,limit/2) else signal.SIGKILL)
        time.sleep(.05)
    if child:
        try: child.wait(timeout=.1)
        except subprocess.TimeoutExpired: pass
    reap()
    return {'original': original, 'remaining': owned(child.pid if child else None), 'elapsed_s': time.monotonic() - start}

def validate_plan(p):
    if p.get('schema') != 'walkthu-final-gate-resource-plan-v12' or p.get('release') is not True:
        raise RuntimeError('No released exact plan; template cannot launch an application gate')
    if p.get('command') != ['npm','run','verify:lint'] or type(p.get('workers')) is not int or p.get('workers') != 1 or p.get('node_options') != '--max-old-space-size=2048':
        raise RuntimeError('Unchanged full command, one worker and2GiB heap are required')
    if p.get('phase_caps_s') != {'preflight':30,'execution':3600,'cleanup':20,'postcheck':30} or p.get('outer_cap_s') != 3740:
        raise RuntimeError('Original supervisor phases and declared outer cap must remain exact')
    if p.get('resource_period_s') != .5 or p.get('resource_samples_capacity') != 8000:
        raise RuntimeError('Entire-gate monitor capacity/period changed')
    if p.get('output_readers_released') is not True:
        raise RuntimeError('No released exclusive Next output ownership')
    if not Path(p['output_directory']).is_absolute() or not str(Path(p['output_directory'])).startswith('/workspace/scratch/'):
        raise RuntimeError('Fresh output must be workspace-owned')
    label = p.get('label')
    if type(label) is not str or not label or len(label)>64 or any(c not in 'abcdefghijklmnopqrstuvwxyz0123456789-_' for c in label):
        raise RuntimeError('Invalid gate label')
    if type(p.get('projected_extra_bytes')) is not int or p['projected_extra_bytes'] != 3221225472:
        raise RuntimeError('Prospective3GiB resource forecast changed')


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan',required=True);parser.add_argument('--plan-sha256',required=True)
    args=parser.parse_args()
    data=Path(args.plan).read_bytes()
    if hashlib.sha256(data).hexdigest()!=args.plan_sha256: raise RuntimeError('Exact plan-byte hash mismatch')
    plan=json.loads(data);validate_plan(plan)
    root=Path(plan['root']).resolve();tools=plan['tools']
    for name in ['wrapper','monitor','supervisor','node','npm','python','git','binding','dist_binding']:
        if digest(tools[name]['path'])!=tools[name]['sha256']: raise RuntimeError('Tool source identity mismatch: '+name)
    if Path(tools['wrapper']['path']).resolve()!=Path(__file__).resolve() or Path(tools['monitor']['path']).resolve()!=HERE/'resource_watch.py':
        raise RuntimeError('Owned wrapper/monitor location mismatch')
    if Path(tools['supervisor']['path']).resolve()!=root/'scripts/check-application-gate.py': raise RuntimeError('Supervisor root mismatch')
    if Path(tools['python']['path']).resolve()!=Path(sys.executable).resolve(): raise RuntimeError('Interpreter differs from plan')
    if Path(tools['binding']['path']).resolve()!=HERE/'next_binding.py': raise RuntimeError('Binding helper location mismatch')
    if Path(tools['dist_binding']['path']).resolve()!=HERE/'shared_dist_binding.py': raise RuntimeError('Shared dist helper location mismatch')
    # The same verified bytes are compiled; no project helper executes before its digest guard.
    monitor_bytes=(HERE/'resource_watch.py').read_bytes()
    if hashlib.sha256(monitor_bytes).hexdigest()!=tools['monitor']['sha256']: raise RuntimeError('Monitor changed before load')
    module=types.ModuleType('verified_full_gate_resource_watch')
    exec(compile(monitor_bytes,str(HERE/'resource_watch.py'),'exec'),module.__dict__)
    target=Path(plan['output_directory']);target.mkdir(mode=0o700)
    temporary=target/'owned-temp';temporary.mkdir(mode=0o700)
    binding=NextBinding(root/'apps/web/.next',target/'next-binding',plan['next_binding'])
    dist_binding=SharedDistBinding(root/'packages/shared/dist',target/'shared-dist-binding',plan['shared_dist_binding'])
    build_info_binding=BuildInfoBinding(root/'apps/web/tsconfig.tsbuildinfo',target/'build-info-binding',plan['build_info_binding'])
    result={'schema':'walkthu-final-gate-v12-resource-result-v1','status':'pending','plan_sha256':args.plan_sha256,'plan':plan,'out':str(target),'command_started':False}
    def publish():
        with (target/'receipt.pending.json').open('w') as f:
            json.dump(result,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
        os.replace(target/'receipt.pending.json',target/'receipt.json')
    publish()
    watch=module.ResourceWatch(target/'resource-samples.jsonl')
    stop=threading.Event();abort=threading.Event();stage=['admission'];thread=None;child=None;core_receipt=None;failure=None;code=None
    interruptions=[];cleanup_result=None;monitor_summary=None
    def interrupt(n,_frame):
        interruptions.append(n);abort.set()
    signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)
    def sample_loop():
        while not stop.wait(module.PERIOD_S):
            try: watch.sample(stage[0])
            except Exception: abort.set()  # Sticky failure is retained; keep observing through cleanup.
    def git(*argv):
        remaining=30-(time.monotonic()-START)
        if remaining<=0: raise TimeoutError('Outer admission30s cap')
        return subprocess.check_output([tools['git']['path'],*argv],cwd=root,text=True,timeout=remaining).strip()
    try:
        first=watch.sample('admission')
        require_workspace_admission(first['overlay_free'])
        if any(first['oom'].values()): raise RuntimeError('Nonzero current OOM baseline; no reset permitted')
        if first['conservative']+plan['projected_extra_bytes']>module.LIMIT: raise RuntimeError('3GiB projected extra exceeds15GiB conservative cap')
        thread=threading.Thread(target=sample_loop,daemon=True);thread.start()
        if ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0)!=0: raise RuntimeError('Outer subreaper unavailable')
        env={**os.environ,'PATH':str(Path(tools['node']['path']).parent)+os.pathsep+os.environ.get('PATH',''),'NODE_OPTIONS':plan['node_options'],'VITEST_MAX_WORKERS':'1','PYTHONDONTWRITEBYTECODE':'1','TMPDIR':str(temporary),'TMP':str(temporary),'TEMP':str(temporary),'NODE_COMPILE_CACHE':str(temporary/'node-compile-cache')}
        if Path(shutil.which('node',path=env['PATH']) or '').resolve()!=Path(tools['node']['path']).resolve() or Path(shutil.which('npm',path=env['PATH']) or '').resolve()!=Path(tools['npm']['path']).resolve(): raise RuntimeError('PATH does not resolve pinned Node/npm')
        version=subprocess.check_output([tools['node']['path'],'--version'],text=True,timeout=5).strip()
        if version!=tools['node']['version'] or not version.startswith('v22.'): raise RuntimeError('Pinned Node22 version mismatch')
        protected=next(ast.literal_eval(node.value) for node in ast.parse(Path(tools['supervisor']['path']).read_text()).body if isinstance(node,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='source_paths' for t in node.targets))
        if set(plan['source_trees'])!=set(protected): raise RuntimeError('Plan must bind exact actual supervisor protected trees')
        paths=list(plan['source_trees'])
        if not paths or git('rev-parse','HEAD')!=plan['source_commit']: raise RuntimeError('Source commit mismatch')
        if git('status','--porcelain','--untracked-files=all','--',*paths): raise RuntimeError('Protected source is not clean')
        if {p:git('rev-parse','HEAD:'+p) for p in paths}!=plan['source_trees']: raise RuntimeError('Protected source trees mismatch')
        if abort.is_set(): raise RuntimeError('Resource/interrupt failure before command')
        result['next_cutover']=binding.begin();publish()
        result['shared_dist_cutover']=dist_binding.begin();publish()
        result['build_info_cutover']=build_info_binding.begin();publish()
        if abort.is_set(): raise RuntimeError('Resource/interrupt failure during output cutover')
        stage[0]='full-supervisor'
        argv=[tools['python']['path'],tools['supervisor']['path'],str(root),'--label',plan['label'],'--workers','1','--stage','full']
        result['argv']=argv
        with (target/'supervisor.log').open('xb') as output:
            child=subprocess.Popen(argv,cwd=root,env=env,stdout=output,stderr=subprocess.STDOUT,start_new_session=True)
            result.update(command_started=True,supervisor_pid=child.pid);publish()
            terminated=None
            while child.poll() is None:
                if abort.is_set() or time.monotonic()-START>=3710:
                    if terminated is None:
                        terminated=time.monotonic()
                        try: os.killpg(child.pid,signal.SIGTERM)
                        except ProcessLookupError: pass
                    if time.monotonic()-terminated>=55 or time.monotonic()-START>=3710:
                        try: os.killpg(child.pid,signal.SIGKILL)
                        except ProcessLookupError: pass
                        break
                time.sleep(.05)
            code=child.poll()
            if code is None:
                try:code=child.wait(timeout=.2)
                except subprocess.TimeoutExpired:pass
        if abort.is_set(): failure='resource-monitor-or-interruption'
        if time.monotonic()-START>=3710: failure=failure or 'outer-supervisor-deadline'
    except Exception as error:
        failure=repr(error)
    finally:
        stage[0]='outer-owned-cleanup'
        try:cleanup_result=cleanup(child,min(30,max(.1,3740-(time.monotonic()-START))))
        except Exception as error:failure=failure or 'cleanup: '+repr(error)
        stage[0]='outer-publication'
        if child is not None:
            core_path=root/'docs/research/indoor-final-integration'/(plan['label']+'.json')
            try:
                core_data=core_path.read_bytes();core_receipt=json.loads(core_data)
                result['core_receipt_sha256']=hashlib.sha256(core_data).hexdigest()
            except Exception as error:failure=failure or 'missing/invalid core receipt: '+repr(error)
        result['tool_postcheck_failures']=tool_failures(tools)
        if result['tool_postcheck_failures']:failure=failure or 'tool postcheck: '+repr(result['tool_postcheck_failures'])
        result.update(failure=failure,supervisor_exit_code=code,cleanup=cleanup_result,interruptions=interruptions,elapsed_s_before_publication=time.monotonic()-START,core_receipt=core_receipt)
        # Monitor remains live through core cleanup/postcheck and this outer durable publication.
        early_clean=cleanup_result is not None and cleanup_result['remaining']==[] and cleanup_result['elapsed_s']<=30
        early_passed=code==0 and core_receipt is not None and core_receipt.get('passed') is True and core_receipt.get('full_verification') is True and core_receipt.get('stage')=='full' and early_clean and not failure and not interruptions and not watch.failure and time.monotonic()-START<=3740
        try:
            result['next_finalization']=binding.finish(early_passed,early_clean)
            if result['next_finalization'].get('preserved_target_verified') is False:failure=failure or 'preserved-target-changed'
        except Exception as error:
            failure=failure or 'next-finalization: '+repr(error)
            result['next_finalization']={'state':'failed','error':repr(error)}
        try:
            result['shared_dist_finalization']=dist_binding.finish(early_passed and not failure,early_clean)
            if result['shared_dist_finalization'].get('preserved_target_verified') is False:failure=failure or 'preserved-shared-dist-changed'
        except Exception as error:
            failure=failure or 'shared-dist-finalization: '+repr(error)
            result['shared_dist_finalization']={'state':'failed','error':repr(error)}
        try:
            result['build_info_finalization']=build_info_binding.finish(early_passed and not failure,early_clean)
            if result['build_info_finalization'].get('preserved_target_verified') is False:failure=failure or 'preserved-build-info-changed'
        except Exception as error:
            failure=failure or 'build-info-finalization: '+repr(error)
            result['build_info_finalization']={'state':'failed','error':repr(error)}
        publish();stop.set()
        if thread:thread.join(timeout=1)
        if thread and thread.is_alive():failure=failure or 'monitor-thread-did-not-stop'
        if not thread or not thread.is_alive():
            try:watch.sample('after-first-outer-receipt')
            except Exception as error:failure=failure or 'final-resource: '+str(error)
            monitor_summary=watch.close()
        clean=cleanup_result is not None and cleanup_result['remaining']==[] and cleanup_result['elapsed_s']<=30
        passed=code==0 and core_receipt is not None and core_receipt.get('passed') is True and core_receipt.get('full_verification') is True and core_receipt.get('stage')=='full' and clean and not failure and not interruptions and monitor_summary is not None and not monitor_summary['failure'] and time.monotonic()-START<=3740
        if not passed and result.get('next_finalization',{}).get('state')=='success-fresh-next-retained':
            try:result['next_finalization']=binding.finish(False,clean)
            except Exception as error:failure=failure or 'late-failure-restoration: '+repr(error)
        if not passed and result.get('shared_dist_finalization',{}).get('state')=='success-fresh-dist-retained':
            try:result['shared_dist_finalization']=dist_binding.finish(False,clean)
            except Exception as error:failure=failure or 'late-shared-dist-restoration: '+repr(error)
        if not passed and result.get('build_info_finalization',{}).get('state')=='success-fresh-build-info-retained':
            try:result['build_info_finalization']=build_info_binding.finish(False,clean)
            except Exception as error:failure=failure or 'late-build-info-restoration: '+repr(error)
        result.update(status='passed' if passed else 'failed',failure=failure,resources=monitor_summary,elapsed_s_before_final_receipt=time.monotonic()-START)
        publish()
        terminal={'status':result['status'],'post_receipt_wall_s':time.monotonic()-START,'within3740':time.monotonic()-START<=3740,'receipt':str(target/'receipt.json'),'receipt_sha256':digest(target/'receipt.json'),'remaining_owned':owned(child.pid if child else None)}
        print(json.dumps(terminal),flush=True)
    return 0 if result['status']=='passed' and terminal['within3740'] and terminal['remaining_owned']==[] else 1

if __name__=='__main__': raise SystemExit(main())
