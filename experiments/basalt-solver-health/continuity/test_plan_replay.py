"""MIT. Authored metadata admission controls; fake bytes are never instantiated as WASM."""
from pathlib import Path
import copy,json,tempfile
from plan_replay import pin,sha,verify_build_closure
checks=0
def reject(build,receipt,reason):
 global checks
 try:verify_build_closure(build,receipt)
 except ValueError as error:
  assert str(error)==reason,(str(error),reason);checks+=1;return
 raise AssertionError('unexpected-admission:'+reason)
with tempfile.TemporaryDirectory()as directory:
 root=Path(directory);header=root/'authored-header';model=root/'authored-model';a=root/'authored-module-a';b=root/'authored-module-b';alias=root/'authored-tool-alias'
 header.write_text('aa');model.write_text('{}');a.write_text('AUTHORED-NOT-WASM-A');b.write_text('AUTHORED-NOT-WASM-B');alias.symlink_to(header)
 expected={str(header):sha(header),str(model):sha(model)}
 build={'known_sha256':{str(header):sha(header)},'sources':[pin(model)],'tool_realpaths':{str(alias):str(header)},'commands':[{'name':'authored-compile'}],'reuse_estimator':True,'reuse_bridges':[{'stage':'support-bridge'}],'reuse_wrappers':[{'stage':'tracking240-reactor'}]}
 actual={'status':'completed-continuity-producer-build','passed':True,'source_unchanged':True,'baseline_byte_exact':True,'remaining_owned':[],'elapsed_s':1,'post_publication_checkpoint_s':2,'source_before':expected.copy(),'source_after':expected.copy(),'steps':{name:{'status':'passed'}for name in ['authored-compile','sdk-verify','estimator-reuse','support-bridge-reuse','tracking240-reactor-reuse']},'tracking240_relink_byte_exact':True,'artifacts':{'tracking240':pin(a),'exploratory480':pin(b)}}
 assert len(verify_build_closure(build,actual))==2;checks+=1
 header.write_text('bb');reject(build,actual,'post-build-source-model-cache-drift');header.write_text('aa')
 model.write_text('[]');reject(build,actual,'post-build-source-model-cache-drift');model.write_text('{}')
 changed=copy.deepcopy(actual);changed['passed']=False;reject(build,changed,'successful-actual-build-required')
 changed=copy.deepcopy(actual);changed['source_before'].pop(str(header));reject(build,changed,'actual-build-entire-guarded-closure')
 changed=copy.deepcopy(actual);changed['source_after'][str(header)]='f'*64;reject(build,changed,'actual-build-entire-guarded-closure')
 modified=copy.deepcopy(build);modified['known_sha256'][str(model)]='f'*64;reject(modified,actual,'build-manifest-conflict')
 a.write_text('MUTATED');reject(build,actual,'actual-current-module-identity');a.write_text('AUTHORED-NOT-WASM-A')
 changed=copy.deepcopy(actual);changed['steps']['authored-compile']['status']='not-executed';reject(build,changed,'actual-build-step-incomplete')
 changed=copy.deepcopy(actual);changed['steps']['estimator-reuse']['status']='failed';reject(build,changed,'actual-estimator-reuse-incomplete')
 changed=copy.deepcopy(actual);changed['steps']['support-bridge-reuse']['status']='pending';reject(build,changed,'actual-other-reuse-incomplete')
 alias.unlink();alias.symlink_to(model);reject(build,actual,'post-build-tool-alias-drift');alias.unlink();alias.symlink_to(header)
 changed=copy.deepcopy(actual);changed['elapsed_s']=900;reject(build,changed,'actual-build-timing')
 changed=copy.deepcopy(actual);changed['post_publication_checkpoint_s']=float('nan');reject(build,changed,'actual-build-timing')
 changed=copy.deepcopy(actual);changed['artifacts'].pop('exploratory480');reject(build,changed,'fixed-built-module-denominator')
 changed=copy.deepcopy(actual);changed['tracking240_relink_byte_exact']=False;reject(build,changed,'actual-completed240-relink')
print(json.dumps({'authored_metadata_assertions':checks,'estimator_or_frontend_executed':False,'actual_artifact_admission':False}))
