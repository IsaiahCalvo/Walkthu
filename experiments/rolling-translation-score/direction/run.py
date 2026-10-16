"""MIT. One frozen post-seal direction assessment; no backend or app execution."""
import time
START=time.monotonic()
import argparse,hashlib,importlib.util,io,json,os,platform,signal,sys,unittest
from pathlib import Path
BASE=Path(__file__).resolve().parent

def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def identity(path):
    p=Path(path)
    if p.is_symlink()or not p.is_file()or p.stat().st_size>8*1024*1024:raise ValueError('bounded regular input')
    return {'bytes':p.stat().st_size,'sha256':sha(p)}
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);sys.modules[name]=m;return m

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',required=True);p.add_argument('--freeze-sha256',required=True);a=p.parse_args();folder=Path(a.output);folder.mkdir(parents=True,exist_ok=False)
    r={'status':'pending','execution_cap_s':170,'whole_cap_s':180,'ground_truth_previously_read_for_translation':True,'direction_outputs_computed':False,'raw_rows_published':False,'subprocesses_created':0,'cpu':1,'phase':'source-guard'}
    def save():
        tmp=folder/'receipt.tmp';tmp.write_text(json.dumps(r,indent=2,allow_nan=False)+'\n');os.replace(tmp,folder/'receipt.json')
    def source_guard(freeze):
        observed={}
        for v in freeze['sources']:
            found=identity(BASE/v['path'])
            if found!={k:v[k]for k in('bytes','sha256')}:raise ValueError('source pin')
            observed[v['path']]=found
        return observed
    def inputs_guard(plan):
        observed={}
        for v in plan['files']:
            found=identity(v['path'])
            if found!={k:v[k]for k in('bytes','sha256')}:raise ValueError('sealed input pin')
            observed[v['role']]=found
        return observed
    save()
    try:
        def alarm(*_):raise TimeoutError('fixed direction deadline')
        signal.signal(signal.SIGALRM,alarm);signal.alarm(max(1,int(170-(time.monotonic()-START))));os.sched_setaffinity(0,{1});r['affinity']=sorted(os.sched_getaffinity(0));r['python']={'version':platform.python_version(),'path':str(Path(sys.executable).resolve()),'sha256':sha(Path(sys.executable).resolve())}
        freeze_bytes=(BASE/'freeze.json').read_bytes()
        if hashlib.sha256(freeze_bytes).hexdigest()!=a.freeze_sha256:raise ValueError('caller frozen method')
        freeze=json.loads(freeze_bytes);r['freeze_sha256']=a.freeze_sha256;r['source_before']=source_guard(freeze)
        sys.dont_write_bytecode=True;sys.path.insert(0,str(BASE));score=module('score',BASE.parent/'score.py');direction=module('assess_direction',BASE/'assess_direction.py')
        r['phase']='authored-controls';save();stream=io.StringIO();tests=module('frozen_direction_controls',BASE/'test_direction.py');result=unittest.TextTestRunner(stream=stream,verbosity=2).run(unittest.defaultTestLoader.loadTestsFromModule(tests));(folder/'controls.log').write_text(stream.getvalue());r['controls']={'tests':result.testsRun,'passed':result.wasSuccessful(),'failures':len(result.failures),'errors':len(result.errors)}
        if not result.wasSuccessful()or result.testsRun!=10:raise ValueError('direction controls required')
        r['phase']='immutable-input-and-parent-receipt';save();plan=json.loads((BASE.parent/'inputs.json').read_text());r['inputs_before']=inputs_guard(plan);pins={v['role']:Path(v['path'])for v in plan['files']}
        parent=json.loads((BASE.parent/'results/completed/receipt.json').read_text())
        if parent['status']!='completed-independent-assessment'or parent['inputs_before']!=r['inputs_before']or parent['inputs_after']!=r['inputs_before']or parent['owned_children_remaining']!=[]:raise ValueError('completed identical parent score required')
        raw={m:score.load_rows(pins[m+'-raw.jsonl'],201)for m in('basalt','jsfeat')};leaf=score.load_rows(pins['rolling-leaf'],201)
        parsed={'rolling168':score.parse_rows(leaf,plan['methods']['rolling168'],raw['basalt']),'historical163':score.parse_rows(raw['basalt'],plan['methods']['historical163']),'js125':score.parse_rows(raw['jsfeat'],plan['methods']['js125'])}
        if any(v[1]!=parsed['rolling168'][1]for v in parsed.values()):raise ValueError('common source timelines')
        r['phase']='postsealed-direction-assessment';save();truth=score.math.load_truth(pins['reference']);records={k:direction.assess_rows(leaf if k=='rolling168'else raw['basalt'if k=='historical163'else'jsfeat'],'leaf'if k=='rolling168'else'raw',v,truth,score)for k,v in parsed.items()};r['direction_outputs_computed']=True
        aggregate={'all201':{k:direction.aggregate(v,score)for k,v in records.items()},'common125_33_157':{k:direction.aggregate(v,score,33,157)for k,v in records.items()},'common_original163_33_195':{k:direction.aggregate(records[k],score,33,195)for k in('rolling168','historical163')},'fixed_lookback_ms':500,'minimum_estimated_and_reference_chord_mm':50,'gap_cap_ms':100,'causal_gate_never_uses_reference':True,'walking_heading':None,'phone_yaw_used':False,'GT_already_read_not_blind':True,'automatic_promotion':False}
        if aggregate['common_original163_33_195']['rolling168']!=aggregate['common_original163_33_195']['historical163']:raise ValueError('same original prefix direction score')
        (folder/'aggregate.json').write_text(json.dumps(aggregate,indent=2,allow_nan=False)+'\n');r['phase']='post-guards';r['source_after']=source_guard(freeze);r['inputs_after']=inputs_guard(plan)
        if r['source_before']!=r['source_after']or r['inputs_before']!=r['inputs_after']or(BASE/'freeze.json').read_bytes()!=freeze_bytes:raise ValueError('source/input/freeze drift')
        r['status']='completed-postseal-direction-diagnostic'
    except BaseException as e:r.update(status='failed',failure={'phase':r['phase'],'error_type':type(e).__name__})
    finally:
        signal.alarm(0);children=[]
        try:
            processes=[p for p in Path('/proc').iterdir()if p.name.isdecimal()]
            if len(processes)>32768:raise ValueError('proc cap')
            for p in processes:
                try:
                    s=(p/'stat').read_text().rsplit(')',1)[1].split()
                    if int(s[1])==os.getpid():children.append(int(p.name))
                except(FileNotFoundError,ProcessLookupError):pass
        except BaseException:r['cleanup_unknown']=True
        r['owned_children_remaining']=children;r['receipt_wall_lower_bound_s']=time.monotonic()-START
        if children or r.get('cleanup_unknown')or r['receipt_wall_lower_bound_s']>180:r['status']='failed'
        save();terminal=time.monotonic()-START
        if terminal>180:r['status']='failed';r['late_terminal_wall_s']=terminal;save();terminal=time.monotonic()-START
        print(json.dumps({'status':r['status'],'actual_post_write_wall_s':terminal,'output':str(folder),'owned_children_remaining':children}),flush=True)
    return 0 if r['status']=='completed-postseal-direction-diagnostic'else 1
if __name__=='__main__':raise SystemExit(main())
