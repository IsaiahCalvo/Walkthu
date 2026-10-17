#!/usr/bin/env python3
"""Separate practical compiler stages; never rerun successful controls or javac."""
import pathlib,json,hashlib,copy
HERE=pathlib.Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
p=json.loads((HERE/'owner-v2-completion-plan.json').read_text());pins=p['inputs']
for path,m in pins.items():
 f=pathlib.Path(path);assert str(f.resolve())==m['realpath']and f.stat().st_size==m['bytes']and sha(f)==m['sha256'],path
r=pathlib.Path('/tmp/walkthu-native-basalt-android-host-external/698e8a54-6405-466a-ba58-37b591a952dc');receipt=json.loads((r/'receipt.json').read_text())
assert receipt['source_final_held']and receipt['remaining_owned']==[]and [x['exit_code']for x in receipt['phases'][:2]]==[0,0]
header=r/'headers/org_walkthu_nativebasalt_NativeBatch.h';facade=r/'java/org/walkthu/nativebasalt/NativeBatch.class'
assert sha(header)==p['reviewed_generated_header_sha256']and sha(facade)=='391378c08d51fa620ca3d7de8342419276831b7382c08dd03bd10e41e463ca80'
for f in [pathlib.Path(__file__).resolve(),r/'receipt.json',r/'publication-controls.stdout',header,facade]:pins[str(f)]={'realpath':str(f.resolve()),'bytes':f.stat().st_size,'sha256':sha(f)}
base={**p,'schema':'native-basalt-owned-remaining-compiler-plan/v1','receipt_schema':'native-basalt-owned-remaining-compiler-receipt/v1','inputs':pins,'status':'frozen-unrun-held-during-exclusive-ndk',
 'reused_successful_stages':{'publication_controls':4,'verification_controls':4,'source_control_groups':5,'actual_javac_facade_commands':1,'metadata_header_identity_comparisons':1,'java_output':str(facade),'java_output_sha256':sha(facade),'source_and_tool_bodies_unchanged':True},
 'retained_failed_wholes_s':[19.86,71.57], 'cause':'Kotlin50s childcap with empty logs/core directory; no specific compiler failure established.'}
base.pop('reviewed_generated_header_sha256')
for kind in ['core','api']:
 q=copy.deepcopy(base)
 if kind=='core':
  q['whole_cap_s']=180;q['work_cap_s']=150;q['outer']='Bash time -p; timeout --signal=TERM --kill-after=5s 175s'
  q['commands']=[c for c in q['commands']if c['label']in ['compile-authored-core','run-authored-core','run-authored-lease']]
  q['commands'][0]['cap_s']=90;q['counts']={'new_pure_core_controls':24,'new_native_lease_controls':12,'android_expo_api_variants':0}
 else:
  q['commands']=[c for c in q['commands']if c['label'].startswith('javac-')and c['label']!='javac-exact-facade'or c['label'].startswith('compile-real-api-')]
  for c in q['commands']:
   c['argv']=[arg.replace('{OUT}/java',str(r/'java'))for arg in c['argv']]
   if c['label'].startswith('compile-real-api-'):c['cap_s']=100
  q['counts']={'new_android_expo_api_variants':2,'new_compiled_buildconfig_fixtures':2,'pure_core_controls_this_stage':0}
  q['separate_core_controls']='Not executed here. Genuine24+12 PASS must be independently evidenced before any combined host qualification.'
 data=(json.dumps(q,sort_keys=True,indent=2)+'\n').encode();out=HERE/('owner-v2-'+kind+'-remaining-plan.json');out.write_bytes(data);print(json.dumps({'kind':kind,'plan_sha256':hashlib.sha256(data).hexdigest(),'inputs':len(pins),'counts':q['counts'],'whole_s':q['whole_cap_s'],'work_s':q['work_cap_s']}))
