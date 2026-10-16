"""Direct cached real API + authored handoff controls. No Gradle/cache mutation or Android runtime."""
import hashlib, importlib.util, json, os, signal, sys, time, uuid
from pathlib import Path
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
EXTERNAL = Path('/workspace/scratch/capture-handoff-check') / str(uuid.uuid4())
HELPER = Path('/workspace/scratch/indoor-runtime/experiments/basalt-incremental-support/execution.py')
HELPER_SHA = 'e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'
def sha(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def main():
    began = time.monotonic()
    expected = sys.argv[1]
    raw = (HERE/'plan.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != expected: raise ValueError('caller plan mismatch')
    plan = json.loads(raw)
    EXTERNAL.mkdir(parents=True, exist_ok=False)
    result = {'state':'pending','passed':False,'android_executed':False,'hardware_qualified':False,
              'plan_sha256':expected,'execution_cap_s':120,'commands':[],'download_bytes':0}
    budget = None
    def save():
        target = EXTERNAL/'receipt.json'
        temporary = EXTERNAL/'receipt.tmp'
        temporary.write_text(json.dumps(result,indent=2)+'\n'); temporary.replace(target)
    def verify():
        if sha(HERE/'plan.json') != expected: raise ValueError('plan changed')
        for path,digest in plan['inputs_sha256'].items():
            if sha(path) != digest: raise ValueError('input changed: '+path)
    def interrupted(signum, frame): raise InterruptedError('signal '+str(signum))
    signal.signal(signal.SIGTERM, interrupted); signal.signal(signal.SIGINT, interrupted)
    save()
    try:
        verify()
        if sha(HELPER) != HELPER_SHA: raise ValueError('execution helper changed')
        spec=importlib.util.spec_from_file_location('approved_execution',HELPER)
        helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
        helper.FILE_CAP=8*1024*1024;helper.TREE_CAP=64*1024*1024;helper.FREE_RESERVE=512*1024*1024
        budget=helper.Budget(EXTERNAL/'budget.json',120-(time.monotonic()-began))
        for key in ['JAVA_TOOL_OPTIONS','_JAVA_OPTIONS','JDK_JAVA_OPTIONS']: os.environ.pop(key,None)
        os.chdir(ROOT)
        for job in plan['commands']:
            verify()
            argv=[value.replace('@OUTPUT@',str(EXTERNAL)) for value in job['argv']]
            record=budget.run(argv,EXTERNAL/(job['label']+'.log'),EXTERNAL,job['label'],cap_s=job['cap_s'])
            result['commands'].append(record);save()
            if record['status']!='finished': raise ValueError('command failed: '+job['label'])
            if job['label']=='authored-controls':
                controls=json.loads((EXTERNAL/(job['label']+'.log')).read_text())
                if controls['checks']!=plan['expected_checks'] or controls['failed']!=0 or controls['androidExecuted'] is not False: raise ValueError('controls missing')
                result['controls']=controls
        verify()
        result['source_tools_unchanged']=True
        result['classes']={str(p.relative_to(EXTERNAL)):sha(p) for p in EXTERNAL.rglob('*.class')}
        required=['api/expo/modules/walkthuindoorcapture/IndoorCaptureView.class','api/expo/modules/walkthuindoorcapture/WalkthuIndoorCaptureModule.class','api/expo/modules/walkthuindoorcapture/CameraCloseParticipation.class']
        if not all(name in result['classes'] for name in required): raise ValueError('actual API classes absent')
        result['state']='complete'
    except BaseException as error:
        result.update(state='failed',error_type=type(error).__name__,error=str(error))
    finally:
        signal.signal(signal.SIGTERM,signal.SIG_IGN);signal.signal(signal.SIGINT,signal.SIG_IGN)
        if budget is not None:
            try: budget.close(result['state'])
            except BaseException as error: result.update(state='failed',close_error=str(error))
            result['budget_commands']=budget.attempt['commands']
            result['no_child_running']=budget.attempt['no_child_running']
            result['budget_sha256']=sha(EXTERNAL/'budget.json')
        else: result['no_child_running']=True
        result['elapsed_lower_bound_s']=time.monotonic()-began
        result['passed']=result['state']=='complete' and result['no_child_running'] is True and result['elapsed_lower_bound_s']<=120
        save()
    print(json.dumps({'receipt':str(EXTERNAL/'receipt.json'),'passed':result['passed']}))
    return 0 if result['passed'] and time.monotonic()-began<=120 else 1
if __name__=='__main__': raise SystemExit(main())
