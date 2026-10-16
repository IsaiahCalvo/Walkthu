"""MIT. Read-only source/byte metadata reconciliation; no project imports or runtime."""
import hashlib,json,subprocess,time
from pathlib import Path
START=time.monotonic()
ROOT=Path('/workspace/scratch/indoor-runtime')
OWNER=Path('/workspace/scratch/indoor-basalt-generic-native-worker')
OUT=Path(__file__).with_name('source-evidence.json')
def need(v,r):
 if not v:raise ValueError(r)
def digest(path,cap=8*1024**2):
 p=Path(path);need(p.is_file()and p.stat().st_size<=cap,'bounded regular file '+str(p));h=hashlib.sha256()
 with p.open('rb') as f:
  for b in iter(lambda:f.read(65536),b''):
   need(time.monotonic()-START<20,'source metadata audit cap');h.update(b)
 return h.hexdigest()
folder=ROOT/'experiments/basalt-generic-native-worker'
proof=json.loads((folder/'host-static-proof.json').read_text())
host=Path(proof['source_path']);static=(folder/'host-static.mjs').read_bytes();host_bytes=host.read_bytes()
need(digest(host)==proof['source_sha256'],'declared current dc47 host bytes')
need(static==host_bytes+proof['static_suffix'].encode(),'static bootstrap exact prefix/export suffix')
need(digest(folder/'host-static.mjs')==proof['static_source_sha256'],'static source SHA')
receipt=ROOT/'docs/research/basalt-generic-context-qualified-public/receipt.json'
expected_receipt='594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3'
need(digest(receipt)==expected_receipt,'saved software qualification receipt')
r=json.loads(receipt.read_text());need(r['passed']is True and r['expected_public_emissions']==1202 and r['expected_authored_emissions']==6 and r['production_registry_admitted']is False and r['GT_read']is False,'exact saved qualification scope')
for label in ['tracking240','exploratory480']:
 s=r['steps'][label]['summary'];need(all(s[k]==601 for k in ['expected','completed','numericalParity','completeCertificates','contextMatches'])and s['nativeQualified']is False and s['physicalAccuracy']is None and s['disposed']is True,'saved public profile summary')
module=Path('/tmp/walkthu-basalt-generic-context-external/build-9f2bdb4e-cb39-4f60-92e0-2cf570ac6851/generic/reactor.wasm')
module_sha='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'
need(module.stat().st_size==5295052 and digest(module)==module_sha,'current declared module bytes')
derivation=json.loads((folder/'source-derivation.json').read_text());reversals={}
for name,item in derivation['files'].items():
 p=folder/name;need(digest(p)==item['derived_sha256'],'derived bytes '+name);text=p.read_text()
 for edit in reversed(item['edits']):
  need(text.count(edit['after'])==edit['occurrences'] if 'occurrences'in edit else text.count(edit['after'])>0,'declared exact or nonzero reversal count '+name)
  text=text.replace(edit['after'],edit['before'])
 need(hashlib.sha256(text.encode()).hexdigest()==item['original_sha256'],'whole original recovery '+name)
 reversals[name]=True
processing=folder/'processing-source.json';manifest=json.loads(processing.read_text())
for entry in manifest['sources']:
 p=ROOT/entry['path'];need(p.stat().st_size==entry['bytes']and digest(p)==entry['sha256'],'processing source pin')
need(digest(processing)in(folder/'software-artifact.mjs').read_text(),'processing manifest digest declaration')
selected=['backend.mjs','factory.mjs','pipeline.mjs','controller.mjs','input.mjs','candidate.mjs','native-source.ts','pins.mjs','software-artifact.mjs','host-static.mjs','processing-source.json','source-derivation.json']
source_pins={str(folder/name):digest(folder/name) for name in selected}
for p in [ROOT/'experiments/basalt-generic-context/loader.mjs',ROOT/'experiments/native-worker-vio/profile.mjs',ROOT/'experiments/native-worker-vio/developer-profile.ts',ROOT/'experiments/native-worker-vio/camera-prior-adapter.ts',ROOT/'packages/shared/src/indoor/android-camera-calibration-prior.ts',ROOT/'apps/web/src/components/viewer/indoor-tracking/native-auxiliary-decoder.ts',ROOT/'apps/web/src/components/viewer/indoor-tracking/native-provider.ts']:
 source_pins[str(p)]=digest(p)
amended=OWNER/'experiments/basalt-generic-native-worker/backend.mjs';text=amended.read_text()
need('native-restart-sha256:'+"'" in text and 'await crypto.subtle.digest' in text and 'retired||currentOwner!==owner' in text and 'restartKey:boundedRestart' in text,'corrected full-key binding source present')
result={'schema':'walkthu-generic-native-independent-source-evidence-v1','status':'source-and-saved-metadata-reviewed-only','root_head_observed':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'owner_head_observed':subprocess.check_output(['git','rev-parse','HEAD'],cwd=OWNER,text=True).strip(),'source_pins':source_pins,'amended_backend':{'path':str(amended),'sha256':digest(amended),'basis':'82bf467a full-key correction; project runtime unexecuted by reviewer'},'actual_current_bytes':{'module_sha256':module_sha,'module_bytes':module.stat().st_size,'host_sha256':proof['source_sha256'],'host_bytes':len(host_bytes),'static_prefix_then_export_only':True},'saved_qualification':{'receipt_sha256':expected_receipt,'reported_public_emissions':1202,'reported_authored_emissions':6,'production_registry_admitted':False,'physical_accuracy':None,'raw_rows_opened':False},'whole_original_reversals':reversals,'native_profile_scope':'explicit unmeasured Android logical-camera/body/time prior; not hardware qualification','auxiliary_journal':'one full envelope plus indexed actual decisions; first-decision slot explicitly labelled; core exception means failed/unknown unrecorded batch','project_imports':False,'Node_or_WASM_executed':False,'tests_executed':False,'app_source_modified':False,'raw_sensor_or_pose_rows_opened':False,'elapsed_s_lower_bound':time.monotonic()-START}
OUT.write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'status':result['status'],'output':str(OUT),'sha256':digest(OUT),'elapsed_s':time.monotonic()-START}))
