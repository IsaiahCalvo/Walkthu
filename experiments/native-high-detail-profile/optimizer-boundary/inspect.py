"""Read only four predeclared sealed rows; retain no pose, features or IMU values."""
import hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
plan=json.loads((HERE/'plan.json').read_text())
for f in plan['files']:
 b=Path(f['path']).read_bytes()
 assert len(b)==f['bytes'] and hashlib.sha256(b).hexdigest()==f['sha256'],f['path']
rows=[]
for case,wanted in plan['selectedRows'].items():
 f=next(x for x in plan['files'] if x['path'].endswith('/'+case+'/raw.jsonl'))
 with Path(f['path']).open() as h:
  for index,line in enumerate(h):
   if index not in wanted:continue
   assert len(line)<1024*1024
   row=json.loads(line); d=row['output']; o=d['source_support_observer']; c=d['solver_continuity']
   assert row['input']['input_ordinal']==index
   rows.append({'case':case,'input_ordinal':index,'source_camera_index':row['input']['source_camera_index'],
    'source_ns':row['input']['source_ns'],'actual_target_ns':d['target_ns'],'actual_consumed_imu_ns':d['consumed_imu_ns'],
    'provider':{k:row['provider'][k] for k in ['state','reason','resetRequired']},
    'support':{k:d[k] for k in ['finite','source_valid','support_count','persistent_ids','pixel_bbox_area_ratio','support_lost','maximum_consumed_imu_gap_ns']},
    'observer':{k:o[k] for k in ['available','metadata_complete','invalid_event','callback_faults_before_emit','dropped_events','dropped_frames','duplicate_events','invalid_raw_clock_events','linearization_order_failures','source_emission_revision','optimizer_begin','optimizer_finish','linearizations']},
    'graph_counts':{p:{k:o[p][k] for k in ['active_landmarks','active_observations','unique_associated_ids','invalid_keys','dropped_associated_keys','collector_rejected_keys']} for p in ['graph_before','graph_after']},
    'continuity':{k:c[k] for k in ['complete','phase','initialization_count','world_establishment_count','frame_sequence','backup_trials','accepted_trials','restore_returned_trials','exact_public_state_equal_restores','full_frame_rollback']},
    'not_retained_by_actual_ABI':['per-trial f_diff','per-trial l_diff','post-update cost','step norm','damping lambda','matrix rank','condition number','LDLT status','per-rejected-trial INVALID versus REJECTED reason']})
assert len(rows)==4
result={'schema':'high-detail-optimizer-boundary-projection/v1','plan_sha256':hashlib.sha256((HERE/'plan.json').read_bytes()).hexdigest(),'rows':rows,'GT_read':False,'estimator_reexecuted':False,'policy_changed':False}
(HERE/'projection.json').write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
print(json.dumps(result,indent=2))
