"""MIT. Postsealed scalar publication; no images, sensor vectors, poses or GT copied into Git."""
import argparse,hashlib,importlib.util,json,shutil
from pathlib import Path
HERE=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 cli=argparse.ArgumentParser();cli.add_argument('--run',required=True);cli.add_argument('--receipt-sha256',required=True);args=cli.parse_args();run=Path(args.run)
 if sha(run/'receipt.json')!=args.receipt_sha256:raise ValueError('terminal-receipt-pin')
 r=json.loads((run/'receipt.json').read_text())
 if r['status']=='pending'or r['remaining_owned']!=[]:raise ValueError('terminal-cleanup-required')
 spec=importlib.util.spec_from_file_location('postsealed_scalar_metadata',HERE.parent/'basalt-original-long-run/publish.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
 dst=HERE/'results'/run.name;dst.mkdir(parents=True,exist_ok=False)
 for name in ['receipt.json','terminal-observation.json','node-controls.txt','python-controls.txt','compile-ingress.txt','link.txt','ingress-selftest.txt','authored-native-check.txt']:
  if(run/name).exists():shutil.copyfile(run/name,dst/name)
 if(run/'authored/native-check-summary.json').exists():shutil.copyfile(run/'authored/native-check-summary.json',dst/'native-check-summary.json')
 cases={}
 for name,c in r['cases'].items():
  p=run/name/'summary.json';s=json.loads(p.read_text())if p.exists()else{}
  if p.exists():shutil.copyfile(p,dst/(name+'-summary.json'))
  cases[name]={'status':c['status'],'expected':c['expected'],'driver_processed':s.get('processed'),'finite_emissions':s.get('emitted'),'source_rejected':s.get('sourceRejected'),'max_current':s.get('maximumCurrentObservations'),'original_support_frames':s.get('originalSupport'),'max_before_graph':s.get('maximumBeforeAssociatedIds'),'max_after_graph':s.get('maximumAfterAssociatedIds'),'wall_s':c.get('wall_s'),'group_absent':c.get('group_absent'),**m.summarize(run/name/'raw.jsonl',c['expected'])}
 # Same transformation/order is now measured, not assumed from historical descriptions.
 old=Path('/tmp/walkthu-basalt-original-long-run-external/run-a9a4a0e9-8b0d-4a85-aef9-40858d208f1b/basalt-nominal/raw.jsonl');expected_old='2d82d7e377ce7374912f53750303faa4ecf0b16b036314e92b8237f01edc4397';closure={'status':'not-compared','raw_pose_or_GT_compared':False}
 if old.exists()and sha(old)==expected_old:
  fields=['source_ns','source_camera_index','source_image_sha256','transformed_pixels_sha256','imu','available_source_ns'];matched=0;old_count=0
  with old.open()as a,(run/'reference320-nominal/raw.jsonl').open()as b:
   for line in a:
    previous=json.loads(line);i=old_count;old_count+=1
    if i<201:
     current=json.loads(next(b));matched+=int({k:current['input'][k]for k in fields}=={k:previous['input'][k]for k in fields})
   if next(b,None)is not None:raise ValueError('extra-reference-row')
  closure={'status':'exact'if matched==201 and old_count==601 else'different-or-incomplete','expected_rows':201,'matched_rows':matched,'prior_full_denominator':old_count,'fields':fields,'prior_raw_sha256':expected_old,'raw_pose_or_GT_compared':False,'comparison_kind':'postseal sameinput identity only, not policy or pose reinterpretation'}
 result={'status':r['status'],'passed':r['passed'],'planned_queries':915,'planned_cases':12,'actual_persisted_raw_records':sum(c['raw_records']for c in cases.values()),'guarded_elapsed_s':r['elapsed_s'],'post_publication_checkpoint_s':r.get('post_publication_s'),'exact_outer_wall_s':None,'timing_scope':'own supervisor checks/sourceguards/cleanup; no independent exact OS outer stopwatch','whole_cap_s':900,'source_guard_count':len(r['source_before']),'source_unchanged':r.get('final_source_unchanged'),'remaining_owned':r['remaining_owned'],'build_steps':r['build_steps'],'native_authored':r.get('native_authored_check'),'native_binary':r.get('native_frontend'),'actual_compile_dependency_count':len(r.get('actual_compile_dependencies',{})),'actual_dynamic_runtime_count':len(r.get('actual_dynamic_runtime',{})),'prefix_comparisons':r['prefix_comparisons'],'source_input_comparisons':r.get('input_comparisons'),'prior601_reference_input_closure':closure,'cases':cases,'ground_truth_read':False,'native_qualified_positions':0,'physical_accuracy':None,'app_or_assets_or_defaults_changed':False,'limits':['known development prefix/no holdout or phone measurement','native Linux originalFlow+WASM659 backend, not targetWASIfrontend','providedDS nominal K; nearest quantization is nonaffine, deterministic<=.5sourcepixel not physicalerrorbound','three rasterprofiles differ in resolution/photometry, not a single isolated sampler factor','raw vectors/coordinates/poses parsed only to project scalar counts and input-equality; no fitting/GT or selection','other-core sharedmemory/cache work; no latencyqualification']}
 (dst/'summary.json').write_text(json.dumps(result,indent=2)+'\n')
 inventory=[{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(run.rglob('*'))if p.is_file()];(dst/'external-inventory.json').write_text(json.dumps(inventory,indent=2)+'\n')
 (dst/'publication.json').write_text(json.dumps({p.name:{'bytes':p.stat().st_size,'sha256':sha(p)}for p in sorted(dst.iterdir())if p.is_file()},indent=2)+'\n');print(json.dumps({'publication':str(dst/'publication.json'),'sha256':sha(dst/'publication.json'),'records':result['actual_persisted_raw_records'],'prior_input_closure':closure['status']}))
if __name__=='__main__':main()
