"""MIT. Seal actual successful metadata/current bytes into the fixed consumer execution binding.
No execution, dataset archive, image, GT, scorer, or independently fabricated audit capability.
"""
import time
START=time.monotonic()
import argparse,hashlib,json
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/tmp/walkthu-basalt-solver-health-external')
def need(v,r):
 if not v:raise ValueError(r)
def sha(path):
 h=hashlib.sha256()
 with Path(path).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):
   need(time.monotonic()-START<120,'metadata-seal-cap');h.update(b)
 return h.hexdigest()
def pin(p,cap):
 p=Path(p).absolute();s=p.lstat();need(p.is_file()and not p.is_symlink()and s.st_size<=cap,'regular-bounded-input');return{'path':str(p),'bytes':s.st_size,'sha256':sha(p)}
def exact(p,d,cap=16*1024**2):
 r=pin(p,cap);need(r['sha256']==d,'externally-expected-metadata');return json.loads(Path(p).read_bytes()),r
def main():
 a=argparse.ArgumentParser()
 for key in ['build-plan','build-receipt','replay-plan','replay-receipt','independent-review']:
  a.add_argument('--'+key,required=True,type=Path);a.add_argument('--'+key+'-sha256',required=True)
 a.add_argument('--source-plan-sha256',required=True);a.add_argument('--output',required=True,type=Path);c=a.parse_args()
 source,sourcePin=exact(HERE/'source-plan.json',c.source_plan_sha256)
 need(source.get('source_root')==str(HERE.parents[2]),'run-from-reviewed-isolated-tree')
 for name,d in source['source_pins'].items():need(sha(name)==d,'frozen-consumer-source')
 bp,bpp=exact(c.build_plan,c.build_plan_sha256);br,brp=exact(c.build_receipt,c.build_receipt_sha256);rp,rpp=exact(c.replay_plan,c.replay_plan_sha256);rr,rrp=exact(c.replay_receipt,c.replay_receipt_sha256);review,reviewPin=exact(c.independent_review,c.independent_review_sha256)
 need(br.get('status')=='completed-continuity-producer-build'and br.get('passed')is True and br.get('source_unchanged')is True and br.get('baseline_byte_exact')is True and br.get('remaining_owned')==[],'actual-successful-build')
 need(br.get('plan_sha256')==bpp['sha256']and rr.get('plan_sha256')==rpp['sha256'],'actual-plans')
 need(rr.get('status')=='completed-exact-certified-continuity-replay'and rr.get('passed')is True and rr.get('source_unchanged')is True and rr.get('remaining_owned')==[],'actual-successful-replay')
 need(review.get('schema')=='walkthu-basalt-trial-continuity-compiled-closure-review-v1'and review.get('status')=='passed-current-byte-closure'and review.get('build_receipt_sha256')==brp['sha256']and review.get('replay_receipt_sha256')==rrp['sha256'],'independent-actual-review-not-prepared-proof')
 need(set(rp['cases'])=={'tracking240','exploratory480'}and rr['expected_emissions']==1202,'fixed-two-profiles')
 need(c.replay_receipt.parent.parent==BASE and c.build_receipt.parent.parent==BASE,'fixed-external-producer-namespace')
 result={'schema':'walkthu-certified-continuity-analysis-binding-v1','source_plan_sha256':sourcePin['sha256'],'source_pins':source['source_pins'],'analysis_entry_path':str(HERE/'evaluate.mjs'),'build_receipt':brp,'replay_receipt':rrp,'independent_review':reviewPin,'host':rp['host'],'cases':{},'GT_read':False,'actual_estimator_execution':False,'same_world_recovery_qualified':False,'native_qualified_positions':0}
 for label in ['tracking240','exploratory480']:
  selected=rp['cases'][label];report=rr['steps'][label]['summary'];need(report['status']=='completed-exact-continuity-source-replay'and all(report[k]==601 for k in ['completed','numericalParity','completeCertificates'])and report['disposed']is True and report['retirement']['complete']is True,'complete-fixed-profile')
  folder=c.replay_receipt.parent/label;transport=pin(folder/'actual-creation-admission.json',65536);t=json.loads(Path(transport['path']).read_bytes());need(t['schema']=='basalt-continuity-host-registration-evidence-v1'and t['status']=='actual-created-before-first-frame','actual-create-transport-only')
  module=pin(selected['module']['path'],8*1024**2);need(module==selected['module']and br['artifacts'][label]==module,'actual-artifact-exact')
  reg=t['actual_response']['continuity_registration'];cal=pin(selected['calibration']['path'],65536);config=pin(selected['config']['path'],65536);need(cal==selected['calibration']and config==selected['config'],'same-loaded-model-files');calValue=json.loads(Path(cal['path']).read_bytes())
  originalSummary=json.loads(Path(selected['original_summary']['path']).read_bytes());need(sha(selected['original_summary']['path'])==selected['original_summary']['sha256'],'sealed-original-profile-declaration');kind=originalSummary['profile']['kind'];need(kind=='native-floor-nearest-center-full512square-div256','fixed-old-raster-kind')
  profile={'label':label,'artifact_sha256':module['sha256'],'calibration_sha256':cal['sha256'],'config_sha256':config['sha256'],'image_processing_identity':selected['processing_identity'],'source_clock':'TUMVI-author-common-nanoseconds','clock_epoch':'room1-author-export-1','frame_epoch':'basalt-frontend-comparison-world-'+label,'creation_evidence_sha256':transport['sha256'],'camera_resolutions':calValue['value0']['resolution']}
  declared={'worldEpoch':'basalt-frontend-first-origin-'+label,'profileId':'provided-room1-'+label+'-'+kind,'profileRestartKey':'provided-calib:'+cal['sha256']+':config:'+config['sha256'],'coordinateBasis':'Basalt-world-XY-and-positive-Z-from-configured-gravity-model','lineagePolicy':'rolling-four-mature-sets-v1'}
  raw=pin(folder/'raw.jsonl',192*1024**2);tape=pin(folder/'actual-abi-tape.jsonl',32*1024**2);observed=review['profiles'][label]
  need(observed['raw_sha256']==raw['sha256']and observed['actual_tape_sha256']==tape['sha256']and observed['creation_evidence_sha256']==transport['sha256'],'independent-reviewed-case-bytes');need(report['tape']['sha256']==tape['sha256'],'actual-terminal-tape-record')
  result['cases'][label]={'profile':profile,'provider_owner':declared,'transport':transport,'module':module,'raw':raw,'tape':tape,'original_raw_sha256':selected['raw']['sha256']}
 need(not c.output.exists()and c.output.parent==Path('/tmp'),'fresh-external-binding');c.output.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'status':'sealed-actual-metadata-only','binding_sha256':sha(c.output),'elapsed_s_lower_bound':time.monotonic()-START,'actual_consumer_or_estimator_execution':False}))
if __name__=='__main__':main()
