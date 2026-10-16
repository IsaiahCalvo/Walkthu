"""One frozen config-only replay; actual candidate states remain external."""
import argparse,hashlib,importlib.util,json,os,signal,subprocess,sys,time,uuid
from pathlib import Path

HERE=Path(__file__).resolve().parent
PUBLIC=HERE.parent/'basalt-public-replay'
sys.path.insert(0,str(PUBLIC))
_spec=importlib.util.spec_from_file_location('walkthu_grid_public_replay',PUBLIC/'replay.py')
_public=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_public)
targets=_public.targets;rows=_public.rows
from evaluate import audit,load_truth
from analyze_support import describe


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def verify():
    frozen=json.loads((HERE/'freeze.json').read_text())
    for table in ['files_sha256','original_runtime_files_sha256','imported_files_sha256']:
        if any(sha(p)!=h for p,h in frozen[table].items()):raise ValueError('Frozen input changed')
    return frozen


def external_root(path):
    resolved=Path(path).resolve()
    repo=HERE.parents[1].resolve()
    if resolved==repo or resolved.is_relative_to(repo) or any((parent/'.git').exists() for parent in [resolved,*resolved.parents]):
        raise ValueError('Raw output directory must stay outside repository')
    return resolved


def execute(command,log,remaining):
    if remaining<=0:return None,0
    start=time.monotonic()
    with log.open('w')as out:
        process=subprocess.Popen(command,stdout=out,stderr=subprocess.STDOUT,start_new_session=True)
        try:code=process.wait(timeout=remaining)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid,signal.SIGTERM)
            try:process.wait(timeout=2)
            except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait()
            code=124
    return code,time.monotonic()-start


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
    run_id=uuid.uuid4().hex
    result={'run_id':run_id,'status':'pending','execution_integrity_ok':False,'cases':{},
            'freeze_sha256':sha(HERE/'freeze.json'),'candidate_budget_s':120,
            'ground_truth_loaded_after_all_candidates':False,'native_qualified_positions':0,
            'data_kind':'known-room1-regression-not-independent-heldout'}
    result_path=HERE/'results/replay.json';result_path.write_text(json.dumps(result,indent=2)+'\n')
    before_path=HERE/'results/execution-before-truth.json';before_path.write_text(json.dumps(result,indent=2)+'\n')
    frozen=verify()
    destination=external_root(args.external)/run_id;destination.mkdir(parents=True,exist_ok=False)
    acquisition=json.loads((PUBLIC/'dataset-acquisition.json').read_text())
    if not acquisition['license_review_passed']:raise ValueError('Missing data grant')
    dataset=Path(acquisition['dataset_root'])
    result['dataset_archive_sha256']=acquisition['observed_sha256']
    binary=Path('/workspace/scratch/basalt-public-replay-external/build/basalt_public')
    calibration=Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_ds_calib.json')
    used=0.;pending=[]
    for control in ['nominal','empty','frozen']:
        source,selected=targets(dataset/'mav0/cam0/data.csv','lowres',control)
        output=destination/(control+'-poses.jsonl');status=destination/(control+'-status.json');log=destination/(control+'-runtime.log')
        command=[str(binary),str(dataset),'lowres',control,str(calibration),str(HERE/'grid11-config.json'),str(output),str(status)]
        code,wall=execute(command,log,120-used);used+=wall
        record={'command':command,'exit_code':code,'wall_s':wall,'source_queries':len(source),
                'selected_queries':len(selected),'skipped_source_queries':len(source)-len(selected),
                'actual_selected_intervals_source_ms':_public.statistics([(b-a)/1e6 for a,b in zip(selected,selected[1:])]),
                'status':json.loads(status.read_text())if status.exists()else None,
                'output_sha256':sha(output)if output.exists()else None,
                'external_runtime_log_sha256':sha(log)if log.exists()else None}
        if code is None:record['failure']='shared-candidate-budget-exhausted-not-executed'
        result['cases'][control]=record;pending.append((control,output,selected))
        before_path.write_text(json.dumps(result,indent=2)+'\n')
        print(json.dumps({'case':control,'exit_code':code,'wall_s':wall,'status':record['status']}),flush=True)
    # Only now, after all processes terminate, open independent reference.
    truthpath=next((dataset/'mav0'/name/'data.csv'for name in ['state_groundtruth_estimate0','gt','mocap0']if(dataset/'mav0'/name/'data.csv').exists()),None)
    truth=[]
    try:
        if truthpath is None:raise ValueError('Missing reference')
        truth=load_truth(truthpath)
        result['reference_relative_path']=str(truthpath.relative_to(dataset));result['reference_sha256']=sha(truthpath)
    except (ValueError,OSError):result['reference_failure']='missing-or-invalid-reference-unscorable'
    result['ground_truth_loaded_after_all_candidates']=True
    for control,output,selected in pending:
        record=result['cases'][control];parsed,malformed=rows(output);record['malformed_output_rows']=malformed
        try:
            record['aggregate']=audit(parsed,truth,selected,control)
            record['support_description']=describe(output)if output.exists()else {'queries':0}
        except (ValueError,KeyError,TypeError,OverflowError):record['aggregate_failure']='invalid-output-contract'
    result['candidate_wall_s_sum']=used
    try:verify();result['files_unchanged']=True
    except (ValueError,OSError):result['files_unchanged']=False
    result['execution_integrity_ok']=bool(result['files_unchanged']and not result.get('reference_failure')and all(
        c['exit_code']==0 and c['status']is not None and not c.get('malformed_output_rows')and not c.get('aggregate_failure')and c['aggregate']['output_contract_violations']==0 for c in result['cases'].values()))
    result['status']='complete'if result['execution_integrity_ok']else 'failed'
    result_path.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'execution_integrity_ok':result['execution_integrity_ok'],'candidate_wall_s_sum':used,'result_sha256':sha(result_path)}))
    return 0 if result['execution_integrity_ok']else 1

if __name__=='__main__':
    try:raise SystemExit(main())
    except Exception as error:
        path=HERE/'results/replay.json'
        result=json.loads(path.read_text())if path.exists()else {}
        result.update(status='failed',execution_integrity_ok=False,failure_class=type(error).__name__)
        path.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
        print(json.dumps({'status':'failed','failure_class':type(error).__name__}));raise SystemExit(1)
