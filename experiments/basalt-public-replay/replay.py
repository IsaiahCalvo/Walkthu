"""Execute all fixed cases before any GT load; preserve failures and aggregates."""
import argparse,csv,hashlib,json,os,signal,subprocess,sys,time,uuid
from pathlib import Path
import numpy as np
from evaluate import audit,load_truth,statistics


def sha(path):
 h=hashlib.sha256()
 with path.open('rb')as source:
  while block:=source.read(1024*1024):h.update(block)
 return h.hexdigest()


def verify_freeze(here):
 frozen=json.loads((here/'runtime-freeze.json').read_text())
 if any(sha(Path(path))!=digest for path,digest in frozen['files_sha256'].items()):raise ValueError('Frozen runtime changed')
 return frozen


def targets(path,mode,control):
 with path.open()as source:times=[int(r[0])for r in csv.reader(line for line in source if line.strip()and not line.startswith('#'))]
 if any(a>=b for a,b in zip(times,times[1:])):raise ValueError('Nonmonotonic source')
 selected=[]
 for t in times:
  if mode=='lowres'and selected and t-selected[-1]<125000000:continue
  selected.append(t)
  if control!='nominal'and len(selected)==121:break
 return times,selected


def rows(path):
 result=[];malformed=0
 if path.exists():
  for line in path.read_text().splitlines():
   if not line.strip():continue
   try:result.append(json.loads(line))
   except ValueError:malformed+=1
 return result,malformed


def mark_pending(here,run_id):
 pending={'run_id':run_id,'status':'pending','execution_integrity_ok':False,'cases':{}}
 (here/'results/replay.json').write_text(json.dumps(pending,indent=2)+'\n')
 (here/'results/execution-before-truth.json').write_text(json.dumps(pending,indent=2)+'\n')


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args();root=Path(args.external).resolve();here=Path(__file__).resolve().parent;run_id=uuid.uuid4().hex;mark_pending(here,run_id);frozen=verify_freeze(here)
 acquisition=json.loads((here/'dataset-acquisition.json').read_text())
 if not acquisition.get('license_review_passed'):raise ValueError('Internal/primary license review required')
 dataset=Path(acquisition['dataset_root']);base=Path('/workspace/scratch/basalt-runtime-external');binary=root/'build/basalt_public';data=root/'runs'/run_id;data.mkdir(parents=True,exist_ok=False)
 result={'run_id':run_id,'status':'pending','execution_integrity_ok':False,'protocol_sha256':sha(here/'protocol.md'),'runtime_freeze_sha256':sha(here/'runtime-freeze.json'),'dataset_archive_sha256':acquisition['observed_sha256'],'python_version':sys.version,'numpy_version':np.__version__,'cases':{},'candidate_budget_s':600,'ground_truth_loaded_after_all_candidates':False}
 used=json.loads((here/'results/native-tests.json').read_text())['candidate_wall_s_sum'];pending=[]
 for mode,control in [('stereo','nominal'),('mono','nominal'),('lowres','nominal'),('mono','empty'),('mono','frozen')]:
  name=mode+'-'+control;source,selected=targets(dataset/'mav0/cam0/data.csv',mode,control);output=data/(name+'-poses.jsonl');status=data/(name+'-status.json');log=data/(name+'-runtime.log')
  command=[str(binary),str(dataset),mode,control,str(base/'source/data/tumvi_512_ds_calib.json'),str(base/'source/data/tumvi_512_config.json'),str(output),str(status)]
  record={'command':command,'source_queries':len(source),'selected_queries':len(selected),'skipped_by_decimation_or_prefix':len(source)-len(selected),'actual_selected_intervals_source_ms':statistics([(b-a)/1e6 for a,b in zip(selected,selected[1:])]),'exit_code':None,'wall_s':None,'status':None,'aggregate':None}
  if used>=600:record['failure']='shared-candidate-budget-exhausted'
  else:
   for path in [output,status]:
    if path.exists():path.unlink()
   start=time.monotonic()
   with log.open('w')as out:
    process=subprocess.Popen(command,stdout=out,stderr=subprocess.STDOUT,start_new_session=True)
    try:code=process.wait(timeout=600-used)
    except subprocess.TimeoutExpired:
     os.killpg(process.pid,signal.SIGTERM)
     try:process.wait(timeout=3)
     except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait()
     code=124
   duration=time.monotonic()-start;used+=duration
   record.update(exit_code=code,wall_s=duration,external_runtime_log_sha256=sha(log),output_sha256=sha(output)if output.exists()else None)
   if status.exists():record['status']=json.loads(status.read_text())
   pending.append((name,output,selected,control))
  result['cases'][name]=record
  (here/'results/execution-before-truth.json').write_text(json.dumps(result,indent=2)+'\n')
  print(json.dumps({'case':name,'exit_code':record['exit_code'],'wall_s':record['wall_s'],'selected_queries':len(selected),'status':record['status']}),flush=True)
 # Truth is opened only now, after ALL candidate processes have exited.
 truthpaths=[dataset/'mav0'/name/'data.csv'for name in ['state_groundtruth_estimate0','gt','mocap0']]
 truthpath=next((p for p in truthpaths if p.exists()),None);truth=[]
 try:
  if truthpath is None:raise ValueError('Missing author reference')
  truth=load_truth(truthpath)
  result['ground_truth_sha256']=sha(truthpath);result['ground_truth_relative_path']=str(truthpath.relative_to(dataset))
 except (ValueError,OSError):result['reference_load_failure']='missing-or-invalid-author-reference-no-accuracy-claim'
 result['ground_truth_loaded_after_all_candidates']=True;result['reference_pose_count']=len(truth)
 for name,output,selected,control in pending:
  parsed,malformed=rows(output);record=result['cases'][name];record['malformed_output_rows']=malformed
  try:record['aggregate']=audit(parsed,truth,selected,control)
  except (ValueError,KeyError,TypeError,OverflowError):record['aggregate_failure']='invalid-output-or-reference-contract-no-accuracy-claim'
 result['total_candidate_wall_s_including_native_tests']=used
 result['files_unchanged']=all(sha(Path(path))==digest for path,digest in frozen['files_sha256'].items())
 integrity=result['files_unchanged']and not result.get('reference_load_failure')and all(c['exit_code']==0 and c['status']is not None and not c.get('aggregate_failure')and not c.get('malformed_output_rows')and c['aggregate']is not None and c['aggregate']['output_contract_violations']==0 for c in result['cases'].values())
 result['execution_integrity_ok']=bool(integrity);result['status']='complete'if integrity else 'failed'
 (here/'results/replay.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
 print(json.dumps({'all_candidates_exited_before_truth':True,'execution_integrity_ok':integrity,'total_candidate_wall_s':used,'result_sha256':sha(here/'results/replay.json')}))
 return 0 if integrity else 1


if __name__=='__main__':
 try:raise SystemExit(main())
 except Exception as error:
  here=Path(__file__).resolve().parent;path=here/'results/replay.json'
  result=json.loads(path.read_text())if path.exists()else {}
  result.update(status='failed',execution_integrity_ok=False,failure_class=type(error).__name__)
  path.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
  print(json.dumps({'status':'failed','failure_class':type(error).__name__}));raise SystemExit(1)
