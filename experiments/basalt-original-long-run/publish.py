"""MIT post-seal aggregate publication. No estimator/GT; raw rows/tapes/images never copied to Git."""
import argparse,hashlib,json,shutil
from pathlib import Path
HERE=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()

def metadata(row):
 d=row.get('output')or{};o=d.get('source_support_observer')or{};c=(row.get('provider')or{}).get('candidate')or{}
 return{'source_index':row['input']['source_camera_index'],'state':(row.get('provider')or{}).get('state'),'reason':(row.get('provider')or{}).get('reason'),'frontend_state':row.get('frontend_state'),'frontend_reason':row.get('frontend_reason'),'current':d.get('support_count'),'persistent':d.get('persistent_ids'),'bbox_ratio':d.get('pixel_bbox_area_ratio'),'support_lost':d.get('support_lost'),'source_valid':d.get('source_valid'),'diagnostic_lost':d.get('diagnostic_lost'),'finite':d.get('finite'),'revision':d.get('revision'),'graph_before':(o.get('graph_before')or{}).get('unique_associated_ids'),'graph_after':(o.get('graph_after')or{}).get('unique_associated_ids'),'metadata_complete':o.get('metadata_complete'),'optimizer':o.get('optimizer_finish'),'candidate_continuous_landmarks':c.get('continuousLandmarks'),'candidate_consecutive_emissions':c.get('consecutiveSupportedEmissions'),'native_affine_count':len(row.get('native_affines')or[]),'observation_count':len(row.get('observations')or[]),'consumed_vs_ingested_and_target_guard':'verified-by-frozen-case-driver' if d else'no-emission'}

def summarize(path,expected):
 result={'raw_records':0,'candidate_records':0,'first_candidate_index':None,'last_candidate_index':None,'first_loss_index':None,'first_loss_context':[],'maximum_candidate_streak':0,'reason_counts':{},'parse_complete':False};previous=None;streak=0;first_ns=None;last_ns=None
 if not path.exists():result['unknown']='no-raw-file';return result
 if path.is_symlink()or path.stat().st_size>33554432:raise ValueError('bounded-sealed-raw-file')
 with path.open()as stream:
  for line in stream:
   if len(line.encode())>1048576 or result['raw_records']>=expected:raise ValueError('bounded-whole-denominator')
   row=json.loads(line,parse_constant=lambda _v:(_ for _ in()).throw(ValueError('nonfinite-json')));index=row['input']['source_camera_index'];source_ns=row['input']['source_ns']
   if type(index)is not int or index!=result['raw_records']or not isinstance(source_ns,str)or not source_ns.isascii()or not source_ns.isdecimal()or str(int(source_ns))!=source_ns or not 0<=int(source_ns)<=2**63-1:raise ValueError('exact-current-source-row')
   p=row.get('provider')or{};reason=p.get('reason','unknown');result['reason_counts'][reason]=result['reason_counts'].get(reason,0)+1
   if p.get('state')=='conditional':
    result['candidate_records']+=1;result['first_candidate_index']=index if first_ns is None else result['first_candidate_index'];result['last_candidate_index']=index
    if first_ns is None:first_ns=int(source_ns)
    last_ns=int(source_ns);streak+=1;result['maximum_candidate_streak']=max(streak,result['maximum_candidate_streak'])
   else:streak=0
   if p.get('state')=='lost'and result['first_loss_index']is None:
    result['first_loss_index']=index;result['first_loss_context']=([metadata(previous)]if previous else[])+[metadata(row)]
   previous=row;result['raw_records']+=1
 result.update(parse_complete=True,missing_rows=expected-result['raw_records'],candidate_source_span_s=None if first_ns is None else(last_ns-first_ns)/1e9,candidate_count_over_planned=result['candidate_records']/expected,raw_sha256=sha(path),raw_bytes=path.stat().st_size)
 return result

def main():
 cli=argparse.ArgumentParser();cli.add_argument('--run',required=True);cli.add_argument('--receipt-sha256',required=True);cli.add_argument('--controls',required=True);args=cli.parse_args();run=Path(args.run);control=Path(args.controls)
 if sha(run/'receipt.json')!=args.receipt_sha256:raise ValueError('exact-terminal-receipt')
 r=json.loads((run/'receipt.json').read_text());c=json.loads((control/'receipt.json').read_text())
 if r['status']=='pending'or r.get('remaining_owned')!=[]or not c.get('passed'):raise ValueError('sealed-owned-release-and-controls-required')
 dst=HERE/'results'/run.name;dst.mkdir(parents=True,exist_ok=False)
 for src,name in [(run/'receipt.json','receipt.json'),(control/'receipt.json','controls-receipt.json'),(control/'Node15.txt','controls-node.txt'),(control/'Python3.txt','controls-python.txt'),(HERE/'plan.json','plan.json')]:shutil.copyfile(src,dst/name)
 cases={}
 for name,case in r['cases'].items():
  folder=run/name;summary_file=folder/'summary.json';s=json.loads(summary_file.read_text())if summary_file.exists()else{}
  if summary_file.exists():shutil.copyfile(summary_file,dst/(name+'-summary.json'))
  cases[name]={'status':case['status'],'expected':case['expected'],'driver_processed':s.get('processed'),'finite_emissions':s.get('emitted'),'driver_candidates':s.get('candidates'),'wall_s':case.get('wall_s'),'timed_out':case.get('timed_out'),'group_absent':case.get('group_absent'),'remaining_owned':case.get('remaining_owned'),'source_rejected':s.get('sourceRejected'),'missing_after_source_terminal':s.get('missingAfterTerminal'),'source_span_s':s.get('sourceSpanS'),**summarize(folder/'raw.jsonl',case['expected'])}
 aggregate={'status':r['status'],'passed':r['passed'],'planned_queries':1410,'planned_cases':8,'complete_cases':sum(v['status']=='completed'for v in cases.values()),'actual_persisted_raw_records':sum(v['raw_records']for v in cases.values()),'guarded_elapsed_s':r['elapsed_s'],'exact_outer_wall_s':None,'timing_scope':'elapsed lower bound through supervisor pre/postguards and cleanup; success receipt omits post_publication_s; actual exit observed separately','whole_cap_s':900,'controls_wall_s':c['wall_s'],'controls_count':18,'source_unchanged':r.get('final_source_unchanged'),'remaining_owned':r['remaining_owned'],'prefix_comparisons':r['prefix_comparisons'],'input_comparisons':r.get('input_comparisons'),'cases':cases,'ground_truth_read':False,'native_qualified_positions':0,'physical_accuracy':None,'latency_qualified':False,'limits':['known development prefix, not untouched holdout','native normalized-patch frontend +WASM659; separate targetWASI frontend not measured','320x240INTER_AREA does not match native240square sampling','conditional unmeasured model/gravity assumption only','other-core native/full-application/frontend jobs and shared-memory/cache contention','raw coordinates/poses/vectors parsed postseal only for counts/firstloss metadata, never fitting/truth/selection; raw files external']}
 (dst/'summary.json').write_text(json.dumps(aggregate,indent=2)+'\n')
 inventory=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(run.rglob('*'))if p.is_file()]
 (dst/'external-inventory.json').write_text(json.dumps(inventory,indent=2)+'\n')
 (dst/'publication.json').write_text(json.dumps({p.name:{'sha256':sha(p),'bytes':p.stat().st_size}for p in sorted(dst.iterdir())if p.is_file()},indent=2)+'\n')
 print(json.dumps({'publication':str(dst/'publication.json'),'sha256':sha(dst/'publication.json'),'status':aggregate['status'],'persisted':aggregate['actual_persisted_raw_records']}))
if __name__=='__main__':main()
