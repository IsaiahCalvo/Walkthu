"""Bounded original-frontend/estimator comparison; truth opens after all candidates."""
import argparse,hashlib,importlib.util,json,os,resource,signal,subprocess,sys,time,uuid
from pathlib import Path
from stage import PERIODS,camera_selection,image_identity,sha,stage
BINARY_SHA='725d8f173399d252c192d0a8f11b8e02bc2f56823331dab15ea02d8c24a78255'
FREEZE_SHA='4decd2de006b6567a13405f471bae49df5af7d985b0d74e820194a8ef15c0501'
ARCHIVE_SHA='20354392eab5cc82c9770ed29cf0130c5acce0db54a257571499008fb34c398f'
BASE=Path('/workspace/scratch/basalt-runtime-external')

def save(path,data):
 tmp=path.with_suffix('.tmp');tmp.write_text(json.dumps(data,indent=2,allow_nan=False)+'\n');tmp.replace(path)
def rows(path):
 if not path.exists():return [],1
 if path.stat().st_size>128*1024*1024:raise ValueError('Output cap')
 out=[];bad=0
 with path.open()as stream:
  for line in stream:
   if not line.strip():continue
   try:out.append(json.loads(line))
   except ValueError:bad+=1
 return out,bad
def execute(command,log,cap):
 def file_cap():resource.setrlimit(resource.RLIMIT_FSIZE,(128*1024*1024,128*1024*1024))
 before=time.monotonic()
 with log.open('x')as stream:
  child=subprocess.Popen(command,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=file_cap)
  try:code=child.wait(timeout=cap)
  except subprocess.TimeoutExpired:os.killpg(child.pid,signal.SIGKILL);child.wait();code=124
 return {'command':command,'exit_code':code,'wall_s':time.monotonic()-before,'external_log_sha256':sha(log)}
def owned_bytes(root):return sum(p.stat().st_size for p in root.rglob('*')if p.is_file()and not p.is_symlink())
def raw_clock_check(output,imu_path):
 times=set()
 with imu_path.open('rb')as stream:
  for line in stream:
   if line.strip()and not line.startswith(b'#'):times.add(int(line.split(b',',1)[0]))
 return {'output_rows':len(output),'consumed_not_in_retained_source':sum(r['consumed_imu_ns']not in times for r in output),'reported_gap_above20ms_outputs':sum(r['maximum_consumed_imu_gap_ns']>20000000 for r in output),'support_delay_above10ms_outputs':sum(r['consumed_imu_ns']-r['target_ns']>10000000 for r in output),'consumed_before_target_outputs':sum(r['consumed_imu_ns']<r['target_ns']for r in output),'native_qualified_positions':sum(bool(r.get('native_qualified_position'))for r in output)}
def comparable_targets(output,selected,temporal_ok):
 expected=set(selected);last=None;lost=False;supported=set()
 for row in output:
  t=row['target_ns'];ordered=last is None or t>last;last=t if last is None else max(last,t)
  valid=ordered and temporal_ok(row,expected)and row.get('finite')and row.get('source_valid')and not row.get('support_lost')
  if not valid:lost=True
  if valid and not lost and row.get('synthetic_support_eligible')and row['current_unique_landmark_ids']>=30 and row['shared_unique_landmark_ids']>=30 and .05<=row['bbox_area_ratio']<=1:supported.add(t)
 return supported

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);parser.add_argument('--public-source',required=True);args=parser.parse_args();here=Path(__file__).resolve().parent;repo=here.parents[1];external=Path(args.external).resolve();public=Path(args.public_source).resolve()
 if external==repo or repo in external.parents:raise ValueError('External output root required')
 external.mkdir(parents=True,exist_ok=True);root=external/uuid.uuid4().hex;root.mkdir();result={'format':'basalt-device-envelope-v1','run_id':root.name,'status':'pending','execution_integrity_ok':False,'candidate_budget_s':240,'case_cap_s':100,'cases':{},'qualification':'public-source-cadence-diagnostic-not-native-device-proof'}
 receipt=root/'result.json';save(receipt,result);save(external/'current.json',result)
 try:return run(here,public,root,receipt,external,result)
 except Exception as error:
  result.update(status='failed',execution_integrity_ok=False,failure=type(error).__name__+': '+str(error)[:240]);save(receipt,result);save(external/'current.json',result);print(json.dumps({'run_id':root.name,'status':'failed','failure':result['failure']}));return 1

def run(here,public,root,receipt,external,result):
 freeze_path=public/'runtime-freeze.json'
 if sha(freeze_path)!=FREEZE_SHA:raise ValueError('Original frozen runtime receipt changed')
 frozen=json.loads(freeze_path.read_text());files=frozen['files_sha256']
 if any(sha(Path(p))!=digest for p,digest in files.items()):raise ValueError('Frozen native runtime/source changed')
 prior_path=public/'results/replay.json';prior=json.loads(prior_path.read_text())
 if not prior.get('execution_integrity_ok')or len(prior['cases'])!=5 or not prior.get('ground_truth_loaded_after_all_candidates')or any(r['exit_code']!=0 for r in prior['cases'].values()):raise ValueError('Original five cases not successfully complete')
 acquisition_path=public/'dataset-acquisition.json';acquisition=json.loads(acquisition_path.read_text())
 if acquisition.get('observed_sha256')!=ARCHIVE_SHA or not acquisition.get('license_review_passed'):raise ValueError('Unverified public dataset/license')
 binary=Path('/workspace/scratch/basalt-public-replay-external/build/basalt_public')
 if sha(binary)!=BINARY_SHA or frozen['binary_sha256']!=BINARY_SHA:raise ValueError('Frozen original candidate changed')
 dataset=Path(acquisition['dataset_root']);camera_index=dataset/'mav0/cam0/data.csv';imu_index=dataset/'mav0/imu0/data.csv'
 source_camera,selected=camera_selection(camera_index)
 selected_path=root/'selected-camera-times.csv';selected_path.write_text('#source_target_ns\n'+''.join(str(t)+'\n'for t in selected))
 source_hashes={'camera_index':sha(camera_index),'imu_index':sha(imu_index),'runtime_freeze':sha(freeze_path),'original_five_case_result':sha(prior_path),'dataset_acquisition':sha(acquisition_path),'binary':sha(binary)}
 own={p.name:sha(p)for p in sorted(here.glob('*.py'))+[here/'protocol.md']}
 result['identical_selected_camera_images']=image_identity(dataset,selected,root/'source-image-identities-before.csv')
 result.update(source_hashes=source_hashes,own_source_hashes=own,selected_camera_targets_sha256=sha(selected_path),source_camera_queries=len(source_camera),selected_camera_queries=len(selected),skipped_camera_queries=len(source_camera)-len(selected),dataset_archive_sha256=ARCHIVE_SHA,dataset_license=acquisition['license'],dataset_attribution=acquisition['attribution'],all_candidates_exit_before_truth=False,python_version=sys.version)
 used=0.;pending=[]
 for case in PERIODS:
  record={'state':'pending'};result['cases'][case]=record;result['phase']=case;save(receipt,result);save(external/'current.json',result)
  if owned_bytes(root)+512*1024*1024>1023*1024*1024:raise ValueError('Owned1GiB output reservation')
  staged=root/case;record['retention']=stage(dataset,staged,case)
  if record['retention']['camera_index_sha256']!=source_hashes['camera_index']or record['retention']['source_csv_sha256']!=source_hashes['imu_index']:raise ValueError('Staged source identity mismatch')
  output=root/(case+'-poses.jsonl');status=root/(case+'-status.json');log=root/(case+'-runtime.log')
  if used>=240:record.update(state='failed',failure='candidate-budget-exhausted');continue
  command=[str(binary),str(staged),'lowres','nominal',str(BASE/'source/data/tumvi_512_ds_calib.json'),str(BASE/'source/data/tumvi_512_config.json'),str(output),str(status)]
  record['candidate']=execute(command,log,min(100,240-used));used+=record['candidate']['wall_s'];record['state']='exited';record['output_sha256']=sha(output)if output.exists()else None
  if status.exists():record['native_status']=json.loads(status.read_text())
  pending.append((case,output,staged));save(receipt,result);save(external/'current.json',result)
 # Only here can this lane open source reference rows, after ALL new candidates exited.
 spec=importlib.util.spec_from_file_location('pinned_public_scorer',public/'evaluate.py');scorer=importlib.util.module_from_spec(spec);spec.loader.exec_module(scorer)
 truth_path=next((dataset/'mav0'/name/'data.csv'for name in ['state_groundtruth_estimate0','gt','mocap0']if(dataset/'mav0'/name/'data.csv').exists()),None)
 truth=scorer.load_truth(truth_path)if truth_path else []
 result.update(all_candidates_exit_before_truth=True,reference_relative_path=str(truth_path.relative_to(dataset))if truth_path else None,reference_sha256=sha(truth_path)if truth_path else None,reference_pose_count=len(truth))
 support_sets={};all_targets=[]
 for case,output,staged in pending:
  record=result['cases'][case];parsed,bad=rows(output);record['malformed_output_rows']=bad
  record['aggregate']=scorer.audit(parsed,truth,selected,'nominal');record['raw_clock_audit']=raw_clock_check(parsed,staged/'mav0/imu0/data.csv')
  record['retained_csv_unchanged']=sha(staged/'mav0/imu0/data.csv')==record['retention']['retained_csv_sha256']
  target_path=root/(case+'-emitted-targets.csv');target_path.write_text('#target_ns\n'+''.join(str(r['target_ns'])+'\n'for r in parsed));record['emitted_target_list_sha256']=sha(target_path)
  support_sets[case]=comparable_targets(parsed,selected,scorer.temporal_ok);all_targets.append(set(r['target_ns']for r in parsed))
 result['paired_comparison']={'common_diagnostic_supported_queries':len(set.intersection(*support_sets.values()))if len(support_sets)==3 else 0,'common_emitted_queries':len(set.intersection(*all_targets))if len(all_targets)==3 else 0,'metric_rate_effect_accuracy':None,'reason':'Only contract-supported jointly comparable poses can establish a metric accuracy comparison; no unconditional raw-pose fit.'}
 result['candidate_wall_s']=used;result['owned_derived_bytes']=owned_bytes(root)
 after_images=image_identity(dataset,selected,root/'source-image-identities-after.csv');result['selected_images_unchanged']=after_images==result['identical_selected_camera_images']
 result['files_unchanged']=all(sha(Path(p))==digest for p,digest in files.items())and all(sha(here/name)==digest for name,digest in own.items())and sha(camera_index)==source_hashes['camera_index']and sha(imu_index)==source_hashes['imu_index']
 integrity=result['files_unchanged']and result['selected_images_unchanged']and bool(truth)and len(result['cases'])==3
 for r in result['cases'].values():
  integrity=integrity and r.get('candidate',{}).get('exit_code')==0 and not r.get('malformed_output_rows',1)and r.get('native_status')is not None and not r['native_status'].get('source_integrity_lost',True)and r['native_status'].get('selected_queries')==len(selected)and r['native_status'].get('decoded_queries')==len(selected)and r.get('retained_csv_unchanged',False)and r.get('aggregate',{}).get('output_contract_violations',1)==0 and r.get('raw_clock_audit',{}).get('consumed_not_in_retained_source',1)==0 and r.get('raw_clock_audit',{}).get('native_qualified_positions',1)==0
 result['execution_integrity_ok']=bool(integrity);result['status']='complete'if integrity else 'failed';result['phase']='complete';save(receipt,result);save(external/'current.json',result)
 print(json.dumps({'run_id':root.name,'status':result['status'],'candidate_wall_s':used,'common_supported_queries':result['paired_comparison']['common_diagnostic_supported_queries'],'result_sha256':sha(receipt)}));return 0 if integrity else 1
if __name__=='__main__':raise SystemExit(main())
