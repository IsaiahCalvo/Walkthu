"""MIT. Source-only reversible parallel v2 glue. Original ABI1/prepared files never written."""
import argparse,hashlib,json
from pathlib import Path
H=Path(__file__).resolve().parent;OLD=H.parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def generate(out):
 if out.exists():raise ValueError('fresh-v2-source-output-required')
 plan=json.loads((H/'source-plan.json').read_bytes())
 for p,v in plan['pins'].items():
  b=Path(p).read_bytes()
  if len(b)!=v['bytes']or sha(b)!=v['sha256']:raise ValueError('frozen-v2-source-drift')
 out.mkdir(parents=True);(out/'include').mkdir();records=[]
 for p in sorted((OLD/'include').iterdir()):
  if p.is_file():
   raw=p.read_bytes();body=raw
   if p.name=='exports.map':body=(H/'exports.map').read_bytes()
   if p.name=='batch.h':
    body=b'#pragma once\n#include "batch_v2.h"\n'+b'\n'.join(('#define '+old+' '+new).encode()for old,new in [('WB_BATCH_ABI','WB2_BATCH_ABI'),('WB_MAX_GRAY','WB2_MAX_GRAY'),('WB_MAX_IMU','WB2_MAX_IMU'),('WB_MAX_REPLY','WB2_MAX_REPLY'),*[(x,x.replace('wb_','wb2_'))for x in ['wb_imu','wb_scope','wb_frame','wb_reply','wb_create','wb_creation','wb_submit','wb_pump','wb_close','wb_reject']]])+b'\n'
    (out/'include/batch_v2.h').write_bytes((H/'batch_v2.h').read_bytes());(out/'batch_v2.h').write_bytes((H/'batch_v2.h').read_bytes())
   (out/'include'/p.name).write_bytes(body);(out/p.name).write_bytes(body);records.append({'source':str(p),'target':'include/'+p.name,'original_sha256':sha(raw),'derived_sha256':sha(body),'parallel_internal_v2_compatibility_header':p.name=='batch.h','parallel_export_whitelist':p.name=='exports.map'})
 # Numerics/frontend remain the original exact prepared bytes. Symbol renaming
 # is explicit in the new internal compatibility header, not a math change.
 for name in ['frontend.cpp','inputs.cmake','residual_integration.h']:(out/name).write_bytes((OLD/'prepared'/name).read_bytes())
 original=(OLD/'prepared/backend.cpp').read_text();oldAppend=(OLD/'src/backend_batch.inc').read_text();assert original.endswith(oldAppend)
 body=oldAppend
 changes=[
  ('#include "reply_buffer.hpp"','#include "reply_buffer.hpp"\n#include "witness.hpp"'),
  ('if(current->pending){reply("backpressure",4,Json{{"reason","one-pending-camera"}});return;}', 'if(current->pending){reply("backpressure",4,Json{{"reason","one-pending-camera"}});response=wb2::envelope(response,nativeFrontendWitness);return;}'),
  ('uint64_t nativeRequests=0;','uint64_t nativeRequests=0;\nJson nativeFrontendWitness=nullptr;'),
  ('created["native_runtime_contract"]="walkthu-native-jni-batch/v1";','created["native_runtime_contract"]="walkthu-native-jni-batch/v2";'),
  ('ingestTyped(values,count);auto front=wb_front_frame(*f,current->scope);Json points=Json::array();','std::vector<wb_imu> ownedImu;if(count)ownedImu.assign(values,values+count);\n  wb2::OwnedFrame ownedFrame(*f);wb::models()->checkScope(ownedFrame.frame.scope);nativeOwner.frame(ownedFrame.frame,current->calibration.resolution[0].x(),current->calibration.resolution[0].y());\n  auto front=wb_front_frame(ownedFrame.frame,current->scope);\n  // This snapshot/hash/copy precedes the first backend camera enqueue below.\n  nativeFrontendWitness=wb2::snapshot(ownedFrame,front,current->genericContext,Json::parse(nativeCreation).at("continuity_registration"));\n  ingestTyped(ownedImu.data(),ownedImu.size());\n  Json points=Json::array();'),
  ('std::to_string(f->source_ns)},{"capture_id",std::string(f->capture_id,f->capture_id_bytes)},{"source_valid",f->source_valid==1}', 'std::to_string(ownedFrame.frame.source_ns)},{"capture_id",std::string(ownedFrame.frame.capture_id,ownedFrame.frame.capture_id_bytes)},{"source_valid",ownedFrame.frame.source_valid==1}'),
  ('nativeOwner.last_frame=f->source_ns;++nativeOwner.frames;', 'nativeOwner.last_frame=ownedFrame.frame.source_ns;++nativeOwner.frames;'),
  ('callOwned(Json{{"action","pump"}});wb::models()->verify();\n });','callOwned(Json{{"action","pump"}});wb::models()->verify();response=wb2::envelope(response,nativeFrontendWitness);\n });'),
  ('ingestTyped(values,count);callOwned(Json{{"action","pump"}});wb::models()->verify();});','ingestTyped(values,count);callOwned(Json{{"action","pump"}});wb::models()->verify();response=wb2::envelope(response,nativeFrontendWitness);});'),
 ]
 for before,after in changes:
  if body.count(before)!=1:raise ValueError('unique-v2-glue-anchor')
  body=body.replace(before,after)
 reverse=body
 for before,after in reversed(changes):reverse=reverse.replace(after,before)
 assert reverse==oldAppend
 derived=original[:-len(oldAppend)]+body;(out/'backend.cpp').write_text(derived)
 (out/'jni_v2.cpp').write_bytes((H/'jni_v2.cpp').read_bytes());(out/'witness.hpp').write_bytes((H/'witness.hpp').read_bytes());(out/'include/exports.map').write_bytes((H/'exports.map').read_bytes())
 records.append({'source':str(OLD/'prepared/backend.cpp'),'original_sha256':sha(original.encode()),'derived_sha256':sha(derived.encode()),'append_source':str(OLD/'src/backend_batch.inc'),'changes':[{'original':a,'replacement':b}for a,b in changes],'entire_original_backend_reverse_byte_exact':True,'numerical_equations_changed':False})
 (out/'derivation.json').write_text(json.dumps({'schema':'walkthu-parallel-native-frontend-v2-derivation/v1','records':records,'compiled':False,'old_ABI1_written':False},indent=2)+'\n')
 print(json.dumps({'status':'source-prepared-only','parallel_v2':True,'old_ABI1_written':False,'compiled':False}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);a=p.parse_args();generate(a.output)
