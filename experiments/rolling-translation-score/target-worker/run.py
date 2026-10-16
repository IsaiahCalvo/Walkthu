"""MIT. Independently score actual target output; preserve failed runtime history."""
import time
START=time.monotonic()
import argparse,hashlib,importlib.util,io,json,os,platform,signal,sys,unittest
from pathlib import Path
BASE=Path(__file__).resolve().parent

def identity(path):
    p=Path(path)
    if p.is_symlink()or not p.is_file()or p.stat().st_size>8*1024*1024:raise ValueError('bounded-regular-input')
    return {'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);sys.modules[name]=m;return m

def main():
    cli=argparse.ArgumentParser();cli.add_argument('--output',required=True);cli.add_argument('--freeze-sha256',required=True);a=cli.parse_args();folder=Path(a.output);folder.mkdir(parents=True,exist_ok=False)
    r={'status':'pending','phase':'source-guard','whole_cap_s':180,'execution_cap_s':170,'diagnostic_scope':'actual target numerical outputs only; explicitly FAILED runtime remains FAILED','producer_runtime_status':'failed','native_affine_parity':'failed','real_pose_rows_read':False,'reference_rows_read':False,'GT_previously_read_development_only':True,'estimator_or_worker_rerun':False,'raw_rows_published':False,'subprocesses_created':0}
    def save():
        p=folder/'receipt.tmp';p.write_text(json.dumps(r,indent=2,allow_nan=False)+'\n');os.replace(p,folder/'receipt.json')
    def guard(files):
        found={}
        for item in files:
            p=Path(item['path']);p=p if p.is_absolute()else BASE/p;v=identity(p)
            if v!={k:item[k]for k in('bytes','sha256')}:raise ValueError('exact-source-or-input-pin')
            found[item.get('role',item['path'])]=v
        return found
    save()
    try:
        signal.signal(signal.SIGALRM,lambda *_:(_ for _ in()).throw(TimeoutError('inclusive-score-cap')))
        for sig in(signal.SIGINT,signal.SIGTERM):signal.signal(sig,lambda *_:(_ for _ in()).throw(InterruptedError()))
        signal.alarm(max(1,int(170-(time.monotonic()-START))));os.sched_setaffinity(0,{1});r['affinity']=sorted(os.sched_getaffinity(0));r['python']={'path':str(Path(sys.executable).resolve()),'version':platform.python_version(),'sha256':hashlib.sha256(Path(sys.executable).resolve().read_bytes()).hexdigest()}
        frozen=(BASE/'freeze.json').read_bytes()
        if hashlib.sha256(frozen).hexdigest()!=a.freeze_sha256:raise ValueError('caller-frozen-method')
        freeze=json.loads(frozen);r['freeze_sha256']=a.freeze_sha256;r['source_before']=guard(freeze['sources']);plan=json.loads((BASE/'plan.json').read_text());pins={v['role']:v for v in plan['files']}
        sys.dont_write_bytecode=True;sys.path.insert(0,str(BASE));score=module('target_score',BASE/'score.py');sys.modules['score']=score.parent;sys.modules['assess']=score.math;sys.modules['assess_direction']=score.direction
        suite=unittest.TestSuite();r['phase']='42-controls-before-real-rows';save()
        for name,path in [('target_controls',BASE/'test_score.py'),('unchanged_adapter_controls',BASE.parent/'test_score.py'),('unchanged_geometry_controls',score.parent.MATH_PATH.parent/'test_assess.py'),('unchanged_direction_controls',BASE.parent/'direction/test_direction.py')]:suite.addTests(unittest.defaultTestLoader.loadTestsFromModule(module(name,path)))
        stream=io.StringIO();result=unittest.TextTestRunner(stream=stream,verbosity=2).run(suite);(folder/'controls.log').write_text(stream.getvalue());r['controls']={'tests':result.testsRun,'passed':result.wasSuccessful(),'failures':len(result.failures),'errors':len(result.errors)}
        if result.testsRun!=42 or not result.wasSuccessful():raise ValueError('all42-controls-required')
        r['phase']='explicit-failed-runtime-numerical-admission';save();metadata_roles=('worker-receipt','worker-observation','worker-browser','worker-summary','worker-assets','worker-plan','historical-receipt','rolling-receipt','rolling-summary');r['metadata_before']=guard([pins[k]for k in metadata_roles]);load=lambda key:json.loads(Path(pins[key]['path']).read_text());receipt=load('worker-receipt');outer=load('worker-observation');browser=load('worker-browser');summary=load('worker-summary');assets=load('worker-assets');worker_plan=load('worker-plan');historical=load('historical-receipt');rolling=load('rolling-receipt')
        r['diagnostic_admission']=score.admit_failed_diagnostic(receipt,outer)
        if receipt['browser']!=browser or receipt['plan_sha256']!=pins['worker-plan']['sha256']or outer['plan_sha256']!=pins['worker-plan']['sha256']or summary['wholeStatus']!='failed'or summary['GTRead']is not False or summary['completedTransactions']!=305 or summary['numericalParity']!='failed':raise ValueError('sealed-worker-metadata-integrity')
        if assets['artifacts']['frontend']['sha256']!=score.FRONT or assets['artifacts']['backend']['sha256']!=score.parent.MODULE_SHA or assets['artifacts']['lifecycleContract']!='strict-leaf-eligible-sticky-v1'or assets['artifacts']['lineagePolicy']!='rolling-four-mature-sets-v1'or assets['numericalParity']!='failed':raise ValueError('actual-target-artifact-lineage')
        if historical['status']!='completed-offline-comparison'or historical['passed']is not True or historical['groundTruthRead']is not False or historical['remaining_owned']!=[]or historical['final_source_unchanged']is not True or rolling['status']!='passed'or rolling['remaining_owned']!=[]or rolling['post_guard_passed']is not True or load('rolling-summary')['cases']['basalt-nominal']['candidates']!=168:raise ValueError('sealed-comparison-source-integrity')
        code_equal=True
        for source in plan['processing_sources']:
            v=next(v for v in worker_plan['inputs']if v['path']==source['original_path']);old=historical['source_before'][source['original_path']]
            code_equal=code_equal and v['sha256']==old['sha256']==source['sha256']and historical['source_after'][source['original_path']]==old and historical['final_source_after'][source['original_path']]==old
        r['processing_code_same_as_native']=code_equal;r['phase']='complete-sealed-input-identities';save();r['inputs_before']=guard(plan['files']);raw={m:score.parent.load_rows(pins[m+'-raw.jsonl']['path'],201)for m in('basalt','jsfeat')};target=score.parent.load_rows(pins['worker-raw']['path'],201);leaf=score.parent.load_rows(pins['rolling-leaf']['path'],201);r['real_pose_rows_read']=True
        parsed={'target168':score.parent.parse_rows(target,plan['rules']['target168']),'native168':score.parent.parse_rows(leaf,plan['rules']['native168'],raw['basalt']),'js125':score.parent.parse_rows(raw['jsfeat'],plan['rules']['js125'])}
        for rows in(target,raw['basalt'],raw['jsfeat']):score.validate_watermarks(rows)
        if any(v[1]!=parsed['target168'][1]for v in parsed.values()):raise ValueError('same-exact-source-query-times-required')
        profiles={}
        for label,m in [('native168','basalt'),('js125','jsfeat')]:profiles[label]={**score.PROFILE,'calibration_sha256':pins[m+'-calibration']['sha256'],'config_sha256':pins[m+'-config']['sha256']}
        profiles['target168']={**score.PROFILE,'calibration_sha256':assets['artifacts']['filesSha256']['calibration.json'],'config_sha256':assets['artifacts']['filesSha256']['config.json']}
        digests={k:score.processing(rows,profiles[k])for k,rows in [('target168',target),('native168',raw['basalt']),('js125',raw['jsfeat'])]};comparison=score.comparison_gate(digests)
        if not code_equal:comparison.update(status='unsupported-processing-source-mismatch',all_three_exact_processing_inputs_equal=False)
        r['phase']='postseal-reference-assessment';r['reference_rows_read']=True;save();truth=score.math.load_truth(pins['reference']['path']);aggregate={'diagnostic_admission':r['diagnostic_admission'],'comparison':comparison,'cases':{k:score.parent.assess_case(v,truth)for k,v in parsed.items()},'reference_rows':len(truth),'queries_per_method':201,'fixed_scale':1,'future_trajectory_fit':False,'GT_already_exposed_not_blind':True,'metric_or_default_promotion':False}
        supported=comparison['all_three_exact_processing_inputs_equal']
        if supported:
            aggregate['common_all_three_33_157']={k:score.parent.common_score(v,truth,33,157)for k,v in parsed.items()};aggregate['common_target_native_33_200']={k:score.parent.common_score(parsed[k],truth,33,200)for k in('target168','native168')}
        direction_rows={'target168':target,'native168':[{'provider':r['result']}for r in leaf],'js125':raw['jsfeat']};aggregate['direction']=score.direction_scores(direction_rows,parsed,truth,supported)
        (folder/'aggregate.json').write_text(json.dumps(aggregate,indent=2,allow_nan=False)+'\n');r['phase']='post-guards';r['inputs_after']=guard(plan['files']);r['source_after']=guard(freeze['sources'])
        if r['source_before']!=r['source_after']or r['inputs_before']!=r['inputs_after']or(BASE/'freeze.json').read_bytes()!=frozen:raise ValueError('source-input-freeze-drift')
        r['status']='completed-target-numerical-diagnostic-runtime-remains-failed'
    except BaseException as e:r.update(status='failed',failure={'phase':r['phase'],'error_type':type(e).__name__,'reason':str(e)if isinstance(e,ValueError)and len(str(e))<=96 else'unknown-no-raw-payload'})
    finally:
        signal.alarm(0);children=[]
        try:
            processes=[p for p in Path('/proc').iterdir()if p.name.isdecimal()]
            if len(processes)>32768:raise ValueError('proc-cap')
            for p in processes:
                try:
                    s=(p/'stat').read_text().rsplit(')',1)[1].split()
                    if int(s[1])==os.getpid():children.append(int(p.name))
                except(FileNotFoundError,ProcessLookupError):pass
        except BaseException:r['cleanup_unknown']=True
        r['owned_children_remaining']=children;r['receipt_wall_lower_bound_s']=time.monotonic()-START
        if children or r.get('cleanup_unknown')or r['receipt_wall_lower_bound_s']>180:r['status']='failed'
        save();terminal=time.monotonic()-START
        if terminal>180:r.update(status='failed',late_terminal_wall_s=terminal);save();terminal=time.monotonic()-START
        print(json.dumps({'status':r['status'],'actual_post_write_wall_s':terminal,'output':str(folder),'owned_children_remaining':children}),flush=True)
    return 0 if r['status'].startswith('completed-target-')else 1
if __name__=='__main__':raise SystemExit(main())
