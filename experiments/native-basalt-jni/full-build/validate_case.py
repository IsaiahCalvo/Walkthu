"""MIT. Correlate actual GNU C ABI replies to fixed inputs, never to position truth."""
def require(ok,reason):
 if not ok:raise ValueError(reason)
def ns(value):
 require(type(value)is str and value.isascii()and value.isdecimal()and len(value)<=19 and str(int(value))==value and 0<=int(value)<=2**63-1,'canonical-int64-host-clock')
 return int(value)
def validate(rows,case,artifact_sha256,declaration):
 frames=case['frames'];n=len(frames);actions=[r.get('action')for r in rows if 'action'in r]
 require(actions==['create','creation']+['submit','pump']*n+['close'],'exact-CABI-actions-no-missing-duplicates')
 require(len(rows)==len(actions)+2,'exact-provenance-replies-terminal-denominator')
 require(rows[-1].get('status')=='completed-ABI-calls-only'and rows[-1].get('submitted_frames')==n,'actual-consumer-terminal')
 replies=[r['response']for r in rows if 'action'in r]
 require(all(r['abi_code']==0 for r in rows if 'action'in r),'zero-actual-ABI-failures')
 created=replies[0];registration=created.get('continuity_registration',{})
 require(created['status']=='created'and registration.get('complete')is True,'actual-preframe-creation-registration')
 require(replies[1]==created,'creation-witness-exact-copy')
 context=created['native_context'];scope={k:declaration[k]for k in ['source_clock','clock_epoch','frame_epoch']}
 require(all(context.get(k)==declaration[k]for k in ['source_clock','clock_epoch','frame_epoch','source_vector_frame','image_processing_identity','processing_implementation_sha256','profile_restart_key','calibration_sha256','config_sha256']),'independent-declaration-scope-processing-profile-binding')
 require(all(registration.get(k)==v for k,v in scope.items()),'independent-preframe-registration-scope')
 require(registration.get('context')=={k:declaration[k]for k in ['calibration_sha256','config_sha256','image_processing_identity']},'preframe-registration-model-binding')
 require(context['artifact_sha256']==artifact_sha256,'actual-loaded-host-file-image-identity')
 require(context['calibration_sha256']==case['model']['calibration']['sha256']and context['config_sha256']==case['model']['config']['sha256'],'actual-owned-model-byte-binding')
 require(context['native_qualified']is False and context['physical_accuracy']is None and context['camera_imu_mapping_qualification']is None,'no-physical-or-clock-authority')
 emitted=[];last_host_clock=-1
 for index,frame in enumerate(frames):
  waiting,pump=replies[2+2*index:4+2*index]
  require(waiting['status']=='waiting-imu','actual-current-frame-waits-before-first-later-source-row')
  require(pump['status']=='emitted','actual-incremental-emission-after-declared-pump')
  d=pump['diagnostic_output'];target=frame['source_ns'];consumed=frame['pump_batches'][0][-1][0]
  require(d['target_ns']==target and d['capture_id']==frame['capture_id']and d['consumed_imu_ns']==consumed,'exact-target-capture-consumed-source-correlation')
  require(type(d['revision'])is int and d['revision']==0 and d['finite']is True,'single-finite-actual-emission')
  require(all(d[k]==v for k,v in scope.items())and d['native_context']==context,'exact-owned-clock-frame-context')
  host_emit=ns(d['emission_steady_ns']);host_receipt=ns(d['receipt_steady_ns'])
  require(last_host_clock<host_emit and 0<=host_emit<=host_receipt,'actual-host-emission-receipt-order');last_host_clock=host_emit
  require(d['native_qualified_position']is False and d['sensor_to_host_mapping']is None and d['physical_up_qualification']is None,'no-native-model-or-up-qualification')
  continuity=d['solver_continuity']
  require(continuity.get('complete')is True and continuity.get('registration')==registration and continuity.get('target_ns')==target and continuity.get('frame_sequence')==str(index+1),'actual-per-target-continuity-binding')
  emitted.append({'target_ns':target,'consumed_imu_ns':consumed,'capture_id':frame['capture_id'],'finite':d['finite']})
 retirement=replies[-1].get('continuity_retirement',{})
 require(replies[-1]['status']=='destroyed'and retirement.get('retired')is True and retirement.get('complete')is True and retirement.get('eof_finished')is True and retirement.get('pending_camera_discarded')is False,'actual-complete-drained-retirement')
 require(retirement.get('registration')==registration and retirement.get('last_target_ns')==frames[-1]['source_ns']and retirement.get('last_frame_sequence')==str(n),'exact-final-target-owned-retirement')
 return {'schema':'walkthu-GNU-public-core-validation/v1','frames':n,'actions':len(actions),'emissions':len(emitted),'actual_waiting_before_pump':n,'emitted_targets':emitted,'drained_retirement':True,'loaded_file_image_sha256':artifact_sha256,'Android_executed':False,'physical_accuracy':None,'full_rank_observability':None,'native_qualified':False,'metric_pose':None,'latency_qualified':False}
