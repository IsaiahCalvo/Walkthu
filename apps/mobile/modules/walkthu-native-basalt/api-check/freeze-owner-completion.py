#!/usr/bin/env python3
"""Reuse actual source/verification controls; only repair the publication fixture loader."""
import pathlib,json,hashlib
HERE=pathlib.Path(__file__).resolve().parent;MODULE=HERE.parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=json.loads((HERE/'owner-v2-plan.json').read_text());pins=prior['inputs'];fixture=MODULE/'controls/PublicationControls.py'
for path,meta in pins.items():
 p=pathlib.Path(path)
 if p==fixture:
  body=p.read_text();start=body.index('# Match the production');end=body.index('def case(')
  original=body[:start].replace("spec=importlib.util.spec_from_file_location('native_host_api_runner',path);module=importlib.util.module_from_spec(spec)\n","spec=importlib.util.spec_from_file_location('native_host_api_runner',path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)\n")+body[end:]
  assert hashlib.sha256(original.encode()).hexdigest()==meta['sha256'],'fixture-import-context-only reversal'
 else:assert str(p.resolve())==meta['realpath']and p.stat().st_size==meta['bytes']and sha(p)==meta['sha256'],path
 pins[path]={'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
r=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/b58ed52a-613d-4a72-97bb-c29bda7dbdcf');receipt=json.loads((r/'receipt.json').read_text());assert [x['exit_code']for x in receipt['phases'][:2]]==[0,0]and receipt['remaining_owned']==[]and receipt['source_final_held']
for p in [pathlib.Path(__file__).resolve(),r/'receipt.json',r/'verification-controls.stderr',r/'source-controls.stdout',r/'publication-controls.stderr']:
 pins[str(p)]={'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
plan={**prior,'schema':'native-basalt-owned-android-api-completion-plan/v1','receipt_schema':'native-basalt-owned-android-api-completion-receipt/v1','commands':[c for c in prior['commands']if c['label']not in ['verification-controls','source-controls']],
 'counts':{'reused_actual_source_control_groups':5,'reused_actual_verification_controls':4,'new_authored_publication_controls':4,'new_authored_core_controls':24,'new_authored_lease_controls':12,'new_java_header_comparisons':1,'new_android_expo_api_variants':2},
 'reused_evidence':{'receipt':str(r/'receipt.json'),'sha256':sha(r/'receipt.json'),'whole_status':'failed-before-compiler','source_and_verification_control_sources_unchanged':True},
 'change':'Authored PublicationControls loader adds actual production directory to local import context and asserts the real helper path. No runner/helper/Java/Kotlin/runtime/guard changes.', 'inputs':pins}
data=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();(HERE/'owner-v2-completion-plan.json').write_bytes(data)
print(json.dumps({'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(pins),'counts':plan['counts']}))
