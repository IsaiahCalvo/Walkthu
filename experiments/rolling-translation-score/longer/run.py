"""MIT. Frozen601 scorer, producer terminal admission BEFORE pose/reference access."""
import time
START=time.monotonic()
import argparse,hashlib,importlib.util,io,json,os,platform,signal,sys,unittest
from pathlib import Path
BASE=Path(__file__).resolve().parent

def identity(path,cap=32*1024*1024):
    p=Path(path)
    if p.is_symlink()or not p.is_file()or p.stat().st_size>cap:raise ValueError('bounded regular input')
    return {'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);sys.modules[name]=m;return m

def main():
    p=argparse.ArgumentParser();p.add_argument('--output',required=True);p.add_argument('--freeze-sha256',required=True);p.add_argument('--binding');p.add_argument('--binding-sha256');p.add_argument('--controls-only',action='store_true');a=p.parse_args();folder=Path(a.output);folder.mkdir(parents=True,exist_ok=False)
    r={'status':'pending','phase':'source-guard','execution_cap_s':170,'whole_cap_s':180,'controls_only':a.controls_only,'GT_previously_read_for_development':True,'real_pose_rows_read':False,'reference_rows_read':False,'estimator_or_native_executed':False,'raw_rows_published':False,'subprocesses_created':0}
    def save():
        tmp=folder/'receipt.tmp';tmp.write_text(json.dumps(r,indent=2,allow_nan=False)+'\n');os.replace(tmp,folder/'receipt.json')
    def guard(items):
        result={}
        for v in items:
            path=Path(v['path']);path=path if path.is_absolute()else BASE/path
            found=identity(path)
            if found!={k:v[k]for k in('bytes','sha256')}:raise ValueError('frozen byte identity')
            result[v.get('role',v['path'])]=found
        return result
    save()
    try:
        signal.signal(signal.SIGALRM,lambda *_:(_ for _ in()).throw(TimeoutError('scoring deadline')))
        for sig in(signal.SIGTERM,signal.SIGINT):signal.signal(sig,lambda *_:(_ for _ in()).throw(InterruptedError()))
        signal.alarm(max(1,int((18 if a.controls_only else 170)-(time.monotonic()-START))));os.sched_setaffinity(0,{1});r['affinity']=sorted(os.sched_getaffinity(0));r['python']={'path':str(Path(sys.executable).resolve()),'version':platform.python_version(),'sha256':identity(Path(sys.executable).resolve())['sha256']}
        freeze_bytes=(BASE/'freeze.json').read_bytes()
        if hashlib.sha256(freeze_bytes).hexdigest()!=a.freeze_sha256:raise ValueError('caller frozen method')
        freeze=json.loads(freeze_bytes);r['freeze_sha256']=a.freeze_sha256;r['source_before']=guard(freeze['sources']);plan=json.loads((BASE/'plan.json').read_text())
        sys.dont_write_bytecode=True;sys.path.insert(0,str(BASE));score=module('longer_score',BASE/'score.py');sys.modules['assess']=score.math;sys.modules['assess_direction']=score.direction
        r['phase']='controls-before-real-rows';save();suite=unittest.TestSuite()
        for name,path in [('longer_controls',BASE/'test_score.py'),('geometry_controls',score.parent.MATH_PATH.parent/'test_assess.py'),('direction_controls',BASE.parent/'direction/test_direction.py')]:suite.addTests(unittest.defaultTestLoader.loadTestsFromModule(module(name,path)))
        stream=io.StringIO();result=unittest.TextTestRunner(stream=stream,verbosity=2).run(suite);(folder/'controls.log').write_text(stream.getvalue());r['controls']={'tests':result.testsRun,'passed':result.wasSuccessful(),'failures':len(result.failures),'errors':len(result.errors)}
        if result.testsRun!=32 or not result.wasSuccessful():raise ValueError('all32 controls required')
        if not a.controls_only:
            r['phase']='terminal-producer-admission-no-rows';save()
            if not a.binding or not a.binding_sha256:raise ValueError('external sealed binding required')
            binding_bytes=Path(a.binding).read_bytes()
            if len(binding_bytes)>65536 or hashlib.sha256(binding_bytes).hexdigest()!=a.binding_sha256:raise ValueError('caller exact input binding')
            binding=json.loads(binding_bytes)
            if binding['schema']!='rolling-longer-score-inputs/v1'or binding['producer_sealed']is not True or binding['producer_plan_sha256']!=plan['producer_plan']['sha256']:raise ValueError('sealed producer binding required')
            files=binding['files'];pins={v['role']:v for v in files};expected={'producer-receipt','producer-terminal'}|{m+'-'+k for m in score.METHODS for k in('raw','summary','calibration','config')}
            if len(files)!=len(expected)or set(pins)!=expected:raise ValueError('exact sealed input roles')
            for m in score.METHODS:
                for role,name in [('raw','raw.jsonl'),('summary','summary.json'),('calibration','provided-calibration.json'),('config','provided-config.json')]:
                    if pins[m+'-'+role]['path']!=str(Path(plan['producer_run'])/(m+'-nominal')/name):raise ValueError('declared original601 inputs only')
            if pins['producer-receipt']['path']!=str(Path(plan['producer_run'])/'receipt.json'):raise ValueError('exact original producer')
            r['binding_sha256']=a.binding_sha256;r['metadata_before']=guard([plan['producer_plan'],pins['producer-receipt'],pins['producer-terminal']]);receipt=json.loads(Path(pins['producer-receipt']['path']).read_text());terminal=json.loads(Path(pins['producer-terminal']['path']).read_text());producer_plan=json.loads(Path(plan['producer_plan']['path']).read_text())
            if terminal['status']!='completed'or type(terminal['exit_code'])is not int or terminal['exit_code']!=0 or terminal['remaining_owned']!=[]or terminal['receipt_sha256']!=pins['producer-receipt']['sha256']:raise ValueError('actual terminal seal required')
            if receipt['status']!='completed-offline-comparison'or receipt['passed']is not True or receipt['groundTruthRead']is not False or receipt['all_frame_denominators']!=1410 or receipt['plan_sha256']!=plan['producer_plan']['sha256']or receipt['remaining_owned']!=[]or receipt['source_unchanged']is not True or receipt['final_source_unchanged']is not True or receipt['source_before']!=receipt['source_after']or receipt['source_before']!=receipt['final_source_after']or type(receipt['elapsed_s'])not in(int,float)or not 0<=receipt['elapsed_s']<=900:raise ValueError('whole successful1410/8 producer required')
            if producer_plan['source_queries']!=1410 or producer_plan['all_cases']!=8 or producer_plan['counts']!={'nominal':601,'prefix':101,'empty':1,'frozen':2}or producer_plan['lifecycleArtifact']['moduleSha256']!=score.parent.MODULE_SHA or producer_plan['provider']['sha256']!=plan['provider_sha256']:raise ValueError('fixed original method')
            if set(receipt['cases'])!={m+'-'+n for m in score.METHODS for n in('nominal','prefix','empty','frozen')}:raise ValueError('all8 cases retained')
            for c in receipt['cases'].values():
                if c['status']!='completed'or c['exit_code']!=0 or c['timed_out']is not False or c['remaining_owned']!=[]or c['adopted_after_leader_exit']!=[]or c['group_absent']is not True:raise ValueError('all native outcomes and cleanup retained')
            if any(receipt['prefix_comparisons'][m]['passed']is not True or receipt['prefix_comparisons'][m]['matched']!=101 for m in score.METHODS)or not receipt['input_comparisons']or not all(v is True for v in receipt['input_comparisons'].values()):raise ValueError('exact prefix and shared input comparisons required')
            r['producer_timing_basis']='saved elapsed is inclusive lower bound; actual terminal observation retained separately, no new900s qualification';r['producer_terminal_pin']=pins['producer-terminal'];r['phase']='sealed-raw-identity';save();r['inputs_before']=guard(files+[plan['reference']]);rows={};parsed={}
            for m in score.METHODS:
                summary=json.loads(Path(pins[m+'-summary']['path']).read_text());case=receipt['cases'][m+'-nominal']
                if summary!=case['summary']or case['summary_sha256']!=pins[m+'-summary']['sha256']or summary['status']!='completed-offline-source-comparison'or summary['processed']!=601 or summary['groundTruthRead']is not False or summary['nativeQualifiedPositions']!=0 or summary['rawSha256']!=pins[m+'-raw']['sha256']or summary['rawBytes']!=pins[m+'-raw']['bytes']:raise ValueError('complete sealed nominal case')
                rows[m]=score.load_rows(pins[m+'-raw']['path']);r['real_pose_rows_read']=True;parsed[m]=score.parse_rows(rows[m])
                if len(parsed[m][0])!=summary['candidates']or parsed[m][2]!=summary['providerStates']:raise ValueError('all candidate/unknown states match seal')
                if summary['configurationSha256']!=pins[m+'-config']['sha256']:raise ValueError('configuration identity')
            if parsed['basalt'][1]!=parsed['jsfeat'][1]:raise ValueError('same exact601 camera timeline')
            r['phase']='postseal-reference-assessment';r['reference_rows_read']=True;save();truth=score.math.load_truth(plan['reference']['path']);aggregate={'translation':{m:score.translation(parsed[m],truth)for m in score.METHODS},'common_translation':score.common_translation(parsed,truth),'direction':score.directions(rows,parsed,truth),'queries_per_method':601,'methods':2,'reference_rows':len(truth),'development_only':True,'GT_previously_read_no_blind_claim':True,'scale':1,'future_trajectory_fit':False,'automatic_promotion':False,'raw_rows_published':False}
            (folder/'aggregate.json').write_text(json.dumps(aggregate,indent=2,allow_nan=False)+'\n');r['phase']='post-guards';r['inputs_after']=guard(files+[plan['reference']]);r['metadata_after']=guard([plan['producer_plan'],pins['producer-receipt'],pins['producer-terminal']])
            if r['inputs_before']!=r['inputs_after']or r['metadata_before']!=r['metadata_after']or Path(a.binding).read_bytes()!=binding_bytes:raise ValueError('sealed input/binding drift')
        r['source_after']=guard(freeze['sources'])
        if r['source_before']!=r['source_after']or(BASE/'freeze.json').read_bytes()!=freeze_bytes:raise ValueError('source/freeze drift')
        r['status']='completed-authored-controls'if a.controls_only else'completed-longer-development-score'
    except BaseException as e:r.update(status='failed',failure={'phase':r['phase'],'error_type':type(e).__name__})
    finally:
        signal.alarm(0);children=[]
        try:
            processes=[p for p in Path('/proc').iterdir()if p.name.isdecimal()]
            if len(processes)>32768:raise ValueError('proc cap')
            for proc in processes:
                try:
                    stat=(proc/'stat').read_text().rsplit(')',1)[1].split()
                    if int(stat[1])==os.getpid():children.append(int(proc.name))
                except(FileNotFoundError,ProcessLookupError):pass
        except BaseException:r['cleanup_unknown']=True
        r['owned_children_remaining']=children;r['receipt_wall_lower_bound_s']=time.monotonic()-START;cap=20 if a.controls_only else 180
        if children or r.get('cleanup_unknown')or r['receipt_wall_lower_bound_s']>cap:r['status']='failed'
        save();terminal=time.monotonic()-START
        if terminal>cap:r.update(status='failed',late_terminal_wall_s=terminal);save();terminal=time.monotonic()-START
        print(json.dumps({'status':r['status'],'actual_post_write_wall_s':terminal,'owned_children_remaining':children,'output':str(folder)}),flush=True)
    return 0 if r['status'].startswith('completed-')else 1
if __name__=='__main__':raise SystemExit(main())
