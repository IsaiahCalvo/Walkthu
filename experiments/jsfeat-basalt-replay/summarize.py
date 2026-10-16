"""Post-execution descriptive metadata only; no scoring or candidate changes."""
import hashlib,json
from pathlib import Path

def main():
 here=Path(__file__).resolve().parent;receipt=json.loads((here/'results/replay.json').read_text())
 if receipt['status']!='completed' or not receipt['ground_truth_loaded_after_all_candidates']:raise ValueError('Completed all-candidate receipt required')
 root=Path('/workspace/scratch/jsfeat-basalt-replay-external/runs')/receipt['run_id']
 summary={'method':'post-execution metadata-only descriptive aggregation; position/quaternion/reference fields not used, no gate or scorer changes','run_id':receipt['run_id'],'cases':{}}
 for name in ['nominal','empty','frozen']:
  rows=[json.loads(l)for l in(root/(name+'-poses.jsonl')).read_text().splitlines()];features=[json.loads(l)for l in(root/(name+'-features.jsonl')).read_text().splitlines()];times=[int(v['source_ns'])for v in features]
  sufficient=[v['current_unique_landmark_ids']>=30 and v['shared_unique_landmark_ids']>=30 and v['bbox_area_ratio']>=.05 and v['source_valid']for v in rows]
  lost=[i for i,v in enumerate(rows)if v['support_lost']];supported=[i for i,v in enumerate(rows)if v['synthetic_support_eligible']]
  summary['cases'][name]={'source_retention_intervals_ms':{'min':min(b-a for a,b in zip(times,times[1:]))/1e6,'max':max(b-a for a,b in zip(times,times[1:]))/1e6},'source_span_s':(times[-1]-times[0])/1e9,'current_id_range':[min(v['current_unique_landmark_ids']for v in rows),max(v['current_unique_landmark_ids']for v in rows)],'shared_id_range':[min(v['shared_unique_landmark_ids']for v in rows),max(v['shared_unique_landmark_ids']for v in rows)],'frames_meeting_count_shared_bbox_and_source_gates_ignoring_loss_latch':sum(sufficient),'first_loss_query_ordinal':lost[0]if lost else None,'all_subsequent_emissions_lost':all(v['support_lost']for v in rows[lost[0]:])if lost else None,'supported_query_ordinals':supported,'native_qualified_positions':0}
 summary['native_authored_selftest']=json.loads((root/'selftest.log').read_text())
 summary['compile_commands_sha256']=hashlib.sha256(Path('/workspace/scratch/jsfeat-basalt-replay-external/build/compile_commands.json').read_bytes()).hexdigest()
 (here/'results/metadata-summary.json').write_text(json.dumps(summary,indent=2)+'\n')
if __name__=='__main__':main()
