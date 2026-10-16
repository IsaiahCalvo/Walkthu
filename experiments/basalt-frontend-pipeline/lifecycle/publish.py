"""MIT. Post-exit publication only; never estimator/GT execution or raw-row export."""
from pathlib import Path
import json,hashlib,shutil
HERE=Path(__file__).resolve().parent
BASE=Path('/tmp/walkthu-basalt-frontend-pipeline-external')
RUN=BASE/'run-f7dec874-d722-45d7-a363-6d5109519224'
OLD=BASE/'run-a506760c-91c4-4988-9611-2317dfb1243a'
OBS=BASE/'observation-public-f7dec874-d722-45d7-a363-6d5109519224'
HOST={'emissionSteadyNs','receiptSteadyNs','emission_steady_ns','receipt_steady_ns'}
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def normalize(v):
 if isinstance(v,list):return[normalize(x)for x in v]
 if isinstance(v,dict):return{k:normalize(x)for k,x in v.items()if k not in HOST|{'support_lost','support_lifecycle_contract'}}
 return v

def main():
 dst=HERE/'results/public';dst.mkdir(parents=True,exist_ok=False)
 receipt=json.loads((RUN/'receipt.json').read_text());observation=json.loads((OBS/'observation.json').read_text())
 for p,n in [(RUN/'receipt.json','receipt.json'),(OBS/'observation.json','observation.json'),(OBS/'outer-stdout.txt','outer-stdout.txt'),(HERE/'runtime-plan.json','runtime-plan.json')]:shutil.copyfile(p,dst/n)
 cases=[];loss=[];math_comparisons={};init=[]
 for name,case in receipt['cases'].items():
  directory=RUN/name;s=case.get('summary',{})
  shutil.copyfile(directory/'summary.json',dst/(name+'-summary.json'))
  shutil.copyfile(RUN/(name+'.log'),dst/(name+'-stdout.txt'))
  shutil.copyfile(directory/'host-init-phases.jsonl',dst/(name+'-init-phases.jsonl'))
  phases=[json.loads(line)for line in(directory/'host-init-phases.jsonl').read_text().splitlines()]
  init.append({'case':name,'completed':phases[-1]['stage']=='create-end','total_ms':phases[-1]['elapsedMs'],'phases':[{k:e[k]for k in ['stage','elapsedMs','realm']}for e in phases]})
  cases.append({'name':name,'status':case['status'],'expected':case['expected'],'processed':s['processed'],'finite_emissions':s['emitted'],'candidates':s['candidates'],'first_candidate':s['firstCandidateIndex'],'last_candidate':s['lastCandidateIndex'],'first_loss':s['firstLostIndex'],'wall_s':case['wall_s'],'source_rejected':s['sourceRejected'],'group_absent':case['group_absent']})
  rows=[json.loads(line)for line in(directory/'raw.jsonl').open()]
  first=s['firstLostIndex']
  if name.endswith('nominal'):
   for row in rows:
    i=row['input']['source_camera_index']
    if i in [first-1,first]:
     d=row['output'];o=d['source_support_observer'];loss.append({'case':name,'index':i,'state':row['provider']['state'],'reason':row['provider']['reason'],'continuous_landmarks':(row['provider']['candidate']or{}).get('continuousLandmarks'),'current':d['support_count'],'shared':d['persistent_ids'],'bbox_ratio':d['pixel_bbox_area_ratio'],'support_lost':d['support_lost'],'source_valid':d['source_valid'],'graph_before':o['graph_before']['unique_associated_ids'],'graph_after':o['graph_after']['unique_associated_ids'],'optimizer':o['optimizer_finish']})
  old_summary=json.loads((OLD/name/'summary.json').read_text())
  if old_summary.get('processed')==len(rows)and(OLD/name/'raw.jsonl').exists():
   prior=[json.loads(line)for line in(OLD/name/'raw.jsonl').open()]
   selected=['input','frontend_state','frontend_reason','frontend_quality','frontend_provenance','native_affines','observations','adapter_state','output']
   same=sum(normalize({k:a[k]for k in selected})==normalize({k:b[k]for k in selected})for a,b in zip(rows,prior))
   math_comparisons[name]={'expected':len(rows),'exact':same,'passed':same==len(rows)}
 summary={'status':receipt['status'],'complete_outer_s':observation['complete_process_wall_s'],'whole_cap_s':600,'planned':610,'processed':sum(x['processed']for x in cases),'finite_emissions':sum(x['finite_emissions']for x in cases),'candidate_records_including_fresh_prefix':sum(x['candidates']for x in cases),'cases':cases,'prefix_comparisons':receipt['prefix_comparisons'],'input_comparisons':receipt['input_comparisons'],'all_final_guards_passed':receipt['final_source_unchanged'],'remaining_owned':receipt['remaining_owned'],'loss_metadata':loss,'original_to_new_math_and_inputs_comparison':{'cases':math_comparisons,'excluded':'entire provider result (intentional lifecycle authority), support_lost and new support_lifecycle_contract; four host-receipt/emission clock names. All other input/frontend/ID/affine/pose/observer/solver fields compared exactly.','old_native_empty':'incomplete; excluded honestly, not a matched pair'},'host_initialization':init,'native_qualified_positions':0,'live_latency_qualified':False,'ground_truth_read':False,'limits':['known calibrated public regression; no heldout/phone/accuracy claim','offline processes, native/full app jobs on other CPUs; no isolated latency claim','old failed attempts immutable','full raw objects parsed postexit for equality and loss metadata; pose/feature/vector values used only exact cross-run equality, never fitting/scoring/selection','native loss196 is startup-chain lineage attrition despite47 adjacent mature common IDs, not raw support/solver failure; unchanged leaf intersects chain indefinitely']}
 (dst/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
 (dst/'external-inventory.json').write_text(json.dumps([{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(RUN.rglob('*'))if p.is_file()],indent=2)+'\n')
 (dst/'publication.json').write_text(json.dumps({p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(dst.iterdir())if p.is_file()},indent=2)+'\n')
 print(json.dumps({'publication_sha256':sha(dst/'publication.json'),'processed':summary['processed'],'all_old_complete_cases_math_equal':all(x['passed']for x in math_comparisons.values())}))
if __name__=='__main__':main()
