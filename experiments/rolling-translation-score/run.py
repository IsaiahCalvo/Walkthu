"""MIT. Bounded post-seal score; no estimator, subprocess or input-parameter selection."""
import time
START = time.monotonic()
import argparse
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import platform
import signal
import sys
import unittest

BASE=Path(__file__).resolve().parent

def identity(path):
    path=Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size>8*1024*1024:
        raise ValueError('bounded regular scoring input')
    return {'bytes':path.stat().st_size,'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

def source_guard(freeze):
    observed={}
    for item in freeze['sources']:
        found=identity(BASE/item['path'])
        if found!={k:item[k]for k in ('bytes','sha256')}:raise ValueError('exact scoring source')
        observed[item['path']]=found
    return observed

def input_guard(plan):
    observed={}
    for item in plan['files']:
        found=identity(item['path'])
        if found!={k:item[k]for k in ('bytes','sha256')}:raise ValueError('exact sealed input')
        observed[item['role']]=found
    return observed

def load_module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',required=True);p.add_argument('--freeze-sha256',required=True);a=p.parse_args()
    folder=Path(a.output);folder.mkdir(parents=True,exist_ok=False)
    r={'status':'pending','execution_cap_s':170,'whole_cap_s':180,'cpu':1,'ground_truth_rows_parsed':False,'ground_truth_bytes_read':False,'subprocesses_created':0,'raw_rows_published':False,'hardware_qualification':False,'phase':'bootstrap-source-guard'}
    def save():
        temp=folder/'receipt.tmp';temp.write_text(json.dumps(r,indent=2,allow_nan=False)+'\n');os.replace(temp,folder/'receipt.json')
    def alarm(*_):raise TimeoutError('bounded score deadline')
    save();source_before=inputs_before=None
    try:
        signal.signal(signal.SIGALRM,alarm);signal.signal(signal.SIGINT,lambda *_:(_ for _ in ()).throw(InterruptedError()));signal.signal(signal.SIGTERM,lambda *_:(_ for _ in ()).throw(InterruptedError()))
        signal.alarm(max(1,int(170-(time.monotonic()-START))));os.sched_setaffinity(0,{1});r['affinity']=sorted(os.sched_getaffinity(0))
        r['python']={'path':str(Path(sys.executable).resolve()),'version':platform.python_version(),'sha256':hashlib.sha256(Path(sys.executable).resolve().read_bytes()).hexdigest()}
        freeze_bytes=(BASE/'freeze.json').read_bytes()
        if hashlib.sha256(freeze_bytes).hexdigest()!=a.freeze_sha256:raise ValueError('caller exact freeze')
        freeze=json.loads(freeze_bytes);r['freeze_sha256']=a.freeze_sha256;r['source_before']=source_before=source_guard(freeze)
        plan=json.loads((BASE/'inputs.json').read_text());pins={v['role']:Path(v['path'])for v in plan['files']}
        sys.path.insert(0,str(BASE));sys.dont_write_bytecode=True
        score=load_module('score',BASE/'score.py');sys.modules['score']=score;sys.modules['assess']=score.math
        r['phase']='authored-controls-before-any-real-row';save()
        suite=unittest.TestSuite()
        for name,path in [('rolling_controls',BASE/'test_score.py'),('unchanged_geometry_controls',score.MATH_PATH.parent/'test_assess.py')]:suite.addTests(unittest.defaultTestLoader.loadTestsFromModule(load_module(name,path)))
        stream=io.StringIO();result=unittest.TextTestRunner(stream=stream,verbosity=2).run(suite);(folder/'controls.log').write_text(stream.getvalue())
        r['controls']={'tests':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),'passed':result.wasSuccessful()}
        if not result.wasSuccessful()or result.testsRun!=24:raise ValueError('all authored controls required')
        r['phase']='sealed-input-and-terminal-admission';r['ground_truth_bytes_read']=True;save();r['inputs_before']=inputs_before=input_guard(plan)
        historical=json.loads(pins['historical-receipt'].read_text());rolling=json.loads(pins['rolling-receipt'].read_text());summary=json.loads(pins['rolling-summary'].read_text());build=json.loads(pins['compiled-build-receipt'].read_text());compiled=json.loads(pins['compiled-plan'].read_text())
        if historical['status']!='completed-offline-comparison'or historical['passed']is not True or historical['groundTruthRead']is not False or historical['remaining_owned']!=[]or len(historical['cases'])!=8 or historical['final_source_unchanged']is not True:raise ValueError('historical whole terminal required')
        if rolling['status']!='passed'or rolling['exit_code']!=0 or rolling['ground_truth_read']is not False or rolling['numerical_execution']is not False or rolling['remaining_owned']!=[]or rolling['final_owned']!=[]or rolling['group_absent']is not True or rolling['post_guard_passed']is not True or rolling['plan_sha256']!=inputs_before['rolling-plan']['sha256']:raise ValueError('rolling terminal required')
        if summary['status']!='passed'or summary['processed']!=610 or summary['groundTruthRead']is not False or summary['numericalBackendExecuted']is not False or summary['cases']['basalt-nominal']['candidates']!=168:raise ValueError('complete postseal policy evaluation required')
        if build['status']!='completed-lifecycle-build'or build['remaining_owned']!=[]or build['post_guard_passed']is not True or build['artifacts']['reactor.wasm']['sha256']!=score.MODULE_SHA:raise ValueError('compiled source basis required')
        reactor_pin=next(v for v in compiled['sources']if v['path']==str(pins['compiled-reactor']))
        if reactor_pin['sha256']!=inputs_before['compiled-reactor']['sha256']or str(pins['compiled-reactor'])not in build['actual_compile_dependencies']:raise ValueError('actual compiled frame source binding')
        reactor=pins['compiled-reactor'].read_text()
        if 'state->T_w_i.translation()'not in reactor or 'state->T_w_i.unit_quaternion()'not in reactor or 'Json::array({q.w(), q.x(), q.y(), q.z()})'not in reactor:raise ValueError('IMU frame serializer basis')
        r['phase']='complete-sealed-candidate-validation-before-GT-parse';save()
        originals={m:score.load_rows(pins[m+'-raw.jsonl'],201)for m in ('basalt','jsfeat')}
        for m,count,last in [('basalt',163,195),('jsfeat',125,157)]:
            s=json.loads(pins[m+'-summary.json'].read_text())
            if s['status']!='completed-offline-source-comparison'or s['processed']!=201 or s['groundTruthRead']is not False or s['rawSha256']!=inputs_before[m+'-raw.jsonl']['sha256']or s['candidates']!=count or s['firstCandidateIndex']!=33 or s['lastCandidateIndex']!=last:raise ValueError('historical case seal')
        parsed={'historical163':score.parse_rows(originals['basalt'],plan['methods']['historical163']),'js125':score.parse_rows(originals['jsfeat'],plan['methods']['js125'])}
        parsed['rolling168']=score.parse_rows(score.load_rows(pins['rolling-leaf'],201),plan['methods']['rolling168'],originals['basalt'])
        if any(v[1]!=parsed['rolling168'][1]for v in parsed.values()):raise ValueError('shared original camera timeline')
        r['phase']='postsealed-reference-score';r['ground_truth_rows_parsed']=True;save();truth=score.math.load_truth(pins['reference'])
        aggregate={'cases':{k:score.assess_case(parsed[k],truth)for k in plan['methods']},'common_all_three_33_157':{k:score.common_score(v,truth,33,157)for k,v in parsed.items()},'common_original_estimator_33_195':{k:score.common_score(parsed[k],truth,33,195)for k in ('rolling168','historical163')},'reference_rows':len(truth),'same_estimator_candidate_source_pose_checks':168,'source_queries':603,'conditional_candidates':456,'fixed_scale':1,'future_trajectory_fit':False,'first_candidate_anchor_index':33,'no_hardware_or_live_qualification':True,'development_window_only':True,'automatic_promotion':False,'raw_rows_published':False}
        if aggregate['common_original_estimator_33_195']['rolling168']!=aggregate['common_original_estimator_33_195']['historical163']:raise ValueError('same original eligible prefix score must agree')
        (folder/'aggregate.json').write_text(json.dumps(aggregate,indent=2,allow_nan=False)+'\n')
        r['phase']='post-verification';r['source_after']=source_guard(freeze);r['inputs_after']=input_guard(plan)
        if r['source_after']!=source_before or r['inputs_after']!=inputs_before or (BASE/'freeze.json').read_bytes()!=freeze_bytes:raise ValueError('source/input/freeze drift')
        r['status']='completed-independent-assessment';r['counts']={'methods':3,'source_queries':603,'conditional_candidates':456,'reference_rows':len(truth)}
    except BaseException as e:r.update(status='failed',failure={'phase':r['phase'],'error_type':type(e).__name__})
    finally:
        signal.alarm(0)
        children=[]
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
    return 0 if r['status']=='completed-independent-assessment'else 1
if __name__=='__main__':raise SystemExit(main())
