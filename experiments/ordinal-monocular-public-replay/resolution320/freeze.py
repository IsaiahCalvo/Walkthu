"""MIT. Freeze source+existing metadata only. Never opens a PNG/tool binary."""
import hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parent;OLD=H.parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(p):
 p=pathlib.Path(p);body=p.read_bytes();return{'path':str(p),'realpath':str(p.resolve()),'bytes':len(body),'sha256':sha(body)}
def main():
 raw=(OLD/'v2/plan.json').read_bytes();assert sha(raw)=='3171ca770ab00e4aec740c244380e88a539b43050ab9f9416455be7cc4014af9';base=json.loads(raw)
 proof=json.loads((H/'derivation.json').read_text());assert len(proof['files'])==4
 for item in proof['files']:
  body=(H/item['derived']).read_bytes();assert sha(body)==item['derived_sha256'];text=body.decode()
  for edit in reversed(item['edits']):assert text.count(edit['after'])==edit['count'];text=text.replace(edit['after'],edit['before'])
  assert sha(text.encode())==item['source_sha256']and text.encode()==pathlib.Path(item['source']).read_bytes()
 selected=[]
 for item in base['source_inputs']:
  p=item['path']
  if '/experiments/visual-features/'in p or '/experiments/basalt-carry-controls/geometry.py'in p or p.endswith('double_sphere_camera.hpp')or p.endswith('BASALT-LICENSE.txt')or p.endswith('/ordinal-monocular-public-replay/LICENSE')or p.endswith('OPENCV-LICENSE.txt'):
   source=pathlib.Path(p);original_root=pathlib.Path(base['producer_path']).parent
   if source.is_relative_to(original_root):source=OLD/source.relative_to(original_root)
   current=pin(source);assert current['sha256']==item['sha256'];selected.append(current)
 selected+=[pin(OLD/'v2/plan.json'),pin(OLD/'producer.py'),pin(OLD/'producer.test.py'),pin(OLD.parent/'iphone-motion-check/camera-observations/local-feature-port.js'),pin(OLD.parent/'iphone-motion-check/camera-observations/local-feature-port.test.js'),pin(OLD/'v2/runtime/results/completed/safe-aggregate.json'),pin(OLD/'v2/runtime/results/completed/feature-count-projection.json')]
 for p in sorted(H.iterdir()):
  if p.is_file()and p.name not in ['plan.json','processing.json']:selected.append(pin(p))
 selected=list({item['path']:item for item in selected}.values())
 original_K=base['virtual_K'];K=[original_K[0]*2,0,2*(original_K[2]+.5)-.5,0,original_K[4]*2,2*(original_K[5]+.5)-.5,0,0,1]
 processing={'schema':'walkthu-provided-DS-current-Go-frontend-resolution320/v1','resolution':[320,240],'source_calibration_sha256':base['calibration']['sha256'],'virtual_K':K,'source_dtype_requirement':'uint16 512x512','quantization':'floor(/256) BEFORE remap','resampling':'INTER_LINEAR source-pinned DS float32 maps','physical_calibration_or_capture_authority':False,'derivation_sha256':pin(H/'derivation.json')['sha256'],'canonical_tracker_path':base['tracker_path'],'frontend_driver_sha256':pin(H/'frontend-driver.mjs')['sha256'],'port_sha256':pin(H/'local-feature-port.cjs')['sha256'],'backend':None,'sources':selected}
 (H/'processing.json').write_text(json.dumps(processing,indent=2,sort_keys=True)+'\n');processing_sha=sha((json.dumps(processing,sort_keys=True,separators=(',',':'))+'\n').encode())
 runtime=json.loads((OLD/'v2/runtime/plan.json').read_text());runtime_inputs={k:v for k,v in runtime['inputs'].items()if '/rgbd-odometry-venv/'in k};assert runtime_inputs
 plan={'schema':'ordinal-public-resolution320-frontend-plan/v1','status':'source-prepared-runtime-held','old160_plan_sha256':sha(raw),'old160_safe_result':pin(OLD/'v2/runtime/results/completed/safe-aggregate.json'),'source_selection':base['source_selection'],'cases':base['cases'],'transactions':185,'frames':base['frames'],'camera_csv':base['camera_csv'],'calibration':base['calibration'],'virtual_K':K,'resolution':{'width':320,'height':240,'channels':4},'packet_limits':{'pixel_bytes':307200,'header_bytes':4096,'prefix_bytes':4,'packet_bytes':311300},'pixel_transform_id':'provided-room1-ds512-to-virtual320x240-quantize-then-linear/v1','processing_sha256':processing_sha,'source_inputs':selected+[pin(H/'processing.json')],'cached_runtime_metadata_plan':pin(OLD/'v2/runtime/plan.json'),'cached_runtime_input_metadata':runtime_inputs,'tools':base['tools'],'python':base['python'],'tracker_path':base['tracker_path'],'observation_adapter_path':base['observation_adapter_path'],'local_port_path':str(H/'local-feature-port.cjs'),'producer_path':str(H/'producer.py'),'frontend_driver_path':str(H/'frontend-driver.mjs'),'frontend_runtime_admission':None,'streaming_backend_admission':None,'streaming_controls28_proof':None,'streaming_backend_source':None,'frontend_controls':{'status':'UNRUN','port_cases':8,'packet_cases':5,'authored_projection_cases':4,'inverse_case':1,'total':18},'thresholds_or_current_tracker_changed':False,'raw_capture_clock':None,'ordinal_receipt_authority':'authored-deterministic-receipt-only-not-source-capture-clock','GT_to_driver_or_estimator':False,'physical_calibration_or_scale_up_heading':False,'complete_OS_DSO_python_distribution_closure_known':False,'future_resource_proposal':{'cpu':1,'node_old_space_mib':192,'physical_estimate_bytes':1073741824,'owned_sampled_rss_bytes':805306368,'whole_s':180,'work_s':150,'replay_s':105,'output_total_bytes':16777216,'row_bytes':65536,'case_bytes':8388608,'watch_s':.5,'conservative_shared_cap_bytes':16106127360,'tmp_floor_bytes':536870912,'workspace_floor_bytes':134217728,'resource_reservation_or_quota':False}}
 assert plan['frames']==base['frames']and plan['cases']==base['cases']and plan['camera_csv']==base['camera_csv']and plan['calibration']==base['calibration'];body=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(H/'plan.json').write_bytes(body)
 print(json.dumps({'plan_sha256':sha(body),'processing_sha256':processing_sha,'source_inputs':len(plan['source_inputs']),'cached_runtime_metadata_inputs':len(runtime_inputs),'controls_UNRUN':18,'images_or_numerical_runtime_executed':False,'frontend_and_streaming_admission':None}))
if __name__=='__main__':main()
