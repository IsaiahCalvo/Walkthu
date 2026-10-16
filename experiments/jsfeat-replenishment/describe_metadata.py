"""Post-execution descriptive counts/spans; no pose/reference values used."""
import hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
EXTERNAL=Path('/workspace/scratch/jsfeat-replenishment-external')
def main():
 receipt=json.loads((HERE/'results/replay.json').read_text())
 if receipt['status']!='completed'or not receipt['ground_truth_loaded_after_all_candidates']or receipt['candidate_processes_exited']!=3:raise ValueError('Completed fixed-three receipt required')
 summary={'run_id':receipt['run_id'],'method':'post-execution descriptive metadata only; position/quaternion/reference fields parsed but not used; no scoring, eligibility, gate or candidate changes','cases':{}}
 for name,case in receipt['cases'].items():
  path=EXTERNAL/'runs'/receipt['run_id']/(name+'-poses.jsonl')
  if hashlib.sha256(path.read_bytes()).hexdigest()!=case['poses_sha256']:raise ValueError('Candidate hash changed')
  rows=[json.loads(line)for line in path.read_text().splitlines()];times=[row['target_ns']for row in rows]
  supported=[i for i,row in enumerate(rows)if row['synthetic_support_eligible']];lost=[i for i,row in enumerate(rows)if row['support_lost']]
  summary['cases'][name]={'source_span_s':(times[-1]-times[0])/1e9,'source_cadence':case['actual_source_intervals_ms'],'current_id_range':[min(row['current_unique_landmark_ids']for row in rows),max(row['current_unique_landmark_ids']for row in rows)],'shared_id_range':[min(row['shared_unique_landmark_ids']for row in rows),max(row['shared_unique_landmark_ids']for row in rows)],'supported_count':len(supported),'first_supported_query_ordinal':supported[0]if supported else None,'last_supported_query_ordinal':supported[-1]if supported else None,'supported_elapsed_span_s':(times[supported[-1]]-times[supported[0]])/1e9 if supported else None,'first_loss_query_ordinal':lost[0]if lost else None,'first_loss_elapsed_source_s':(times[lost[0]]-times[0])/1e9 if lost else None,'all_subsequent_emissions_lost':all(row['support_lost']for row in rows[lost[0]:])if lost else None,'source_invalid_outputs':sum(not row['source_valid']for row in rows),'native_qualified_positions':sum(row['native_qualified_position']for row in rows),'first_loss_mechanical_counts':{k:rows[lost[0]][k]for k in ['current_unique_landmark_ids','shared_unique_landmark_ids','bbox_area_ratio','source_valid']}if lost else None}
 summary['reused_native_binary_sha256']=receipt['binary_sha256']
 (HERE/'results/metadata-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
 print(json.dumps(summary))
if __name__=='__main__':main()
