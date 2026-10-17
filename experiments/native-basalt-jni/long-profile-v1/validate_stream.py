"""MIT. Independently correlate601 actual source-paced callbacks/CABI records. No position truth."""
import json,math
CORE='walkthu-gnu-source-paced-core/v1';TIMING='walkthu-gnu-replay-timing/v1'
def need(ok,why):
 if not ok:raise ValueError(why)
def ns(v):
 need(type(v)is str and v.isascii()and v.isdecimal()and len(v)<=19 and str(int(v))==v and 0<=int(v)<2**63,'canonical-int64-time');return int(v)
def validate(log,case,case_sha,elf_sha,declaration,original):
 core=[];timing=[]
 with log.open()as f:
  for line in f:
   value=json.loads(line);need(type(value)is dict,'protocol-object')
   if value.get('protocol')==CORE:core.append(value)
   elif value.get('protocol')==TIMING:timing.append(value)
   else:raise ValueError('unexpected-protocol-channel-content')
 need(len(case['frames'])==601 and len(core)==1207,'fixed601-source-denominator')
 need(core[0].get('input_case_sha256')==case_sha and core[0].get('input_derivation')==case['derivation']and core[0].get('expected_frames')==601,'actual-frozen-input-record')
 raw_validation=original(core,case,elf_sha,declaration)
 calls=[v for v in timing if v.get('kind')=='actual-CABI-call'];cameras=[v for v in timing if v.get('kind')=='camera-admission'];raw=[v for v in timing if v.get('kind')=='actual-author-paired-row-callback'];transactions=[v for v in timing if v.get('kind')=='frame-transaction'];summaries=[v for v in timing if v.get('kind')=='whole-replay-summary']
 need(len(timing)==len(calls)+len(cameras)+len(raw)+len(transactions)+len(summaries)and len(transactions)==601 and len(calls)==1205 and len(cameras)==601 and len(summaries)==1,'exact-timing-denominators')
 need([c.get('action')for c in calls]==['create','creation']+['submit','pump']*601+['close'],'actual-timed-call-order')
 summary=summaries[0];start=ns(summary['replay_start_steady_ns']);origin=ns(summary['source_origin_ns'])
 expected_raw=[r for frame in case['frames']for r in [*frame['paired_grid'],*frame['pump_batches'][0]]]
 need(len(raw)==len(expected_raw)==summary['raw_rows'],'raw-source-denominator-no-hidden-drop')
 by_source={};prior=-1;previous_receipt=-1
 for index,(observed,expected)in enumerate(zip(raw,expected_raw)):
  need(set(observed)=={'protocol','kind','source_ns','receipt_steady_ns','raw_signal_records','ordinal'}and type(observed['ordinal'])is int,'exact-raw-callback-schema')
  stamp=ns(observed['source_ns']);receipt=ns(observed['receipt_steady_ns'])
  need(observed.get('ordinal')==index and observed.get('raw_signal_records')==2 and observed['source_ns']==expected[0]and stamp>prior and receipt>=previous_receipt,'exact-author-row-callback-identity')
  need(receipt>=start+stamp-origin,'actual-callback-not-before-source-available');by_source[observed['source_ns']]=receipt;prior=stamp;previous_receipt=receipt
 durations=[];previous_end=-1
 for index,c in enumerate(calls):
  need(set(c)=={'protocol','kind','action','frame_index','began_steady_ns','finished_steady_ns','duration_ns','time_basis'}and c['time_basis']=='GNU-host-steady-software-replay-only'and type(c['frame_index'])is int,'exact-call-timing-schema')
  began=ns(c['began_steady_ns']);end=ns(c['finished_steady_ns']);duration=ns(c['duration_ns'])
  need(end>=began>=previous_end and duration==end-began and duration<=(5000000000 if c['action']=='create'else 900000000),'actual-call-duration900-or-init5000');durations.append(duration);previous_end=end
  expected_index=0 if index<2 else 601 if index==len(calls)-1 else(index-2)//2
  need(c['frame_index']==expected_index,'actual-call-index')
 ages=[];frame_walls=[];native_works=[]
 for index,(camera,frame)in enumerate(zip(cameras,case['frames'])):
  need(set(camera)=={'protocol','kind','frame_index','callback_steady_ns','admission_steady_ns','software_source_age_ns'}and type(camera['frame_index'])is int,'exact-camera-timing-schema')
  call=calls[2+index*2];pump=calls[3+index*2];receipt=ns(camera['callback_steady_ns']);admitted=ns(camera['admission_steady_ns']);target=ns(frame['source_ns']);age=ns(camera['software_source_age_ns'])
  need(camera['frame_index']==index and admitted>=receipt>=start+target-origin and age==admitted-start-(target-origin)and age<=250000000 and ns(call['began_steady_ns'])>=admitted,'actual-camera-availability-age250')
  need(all(by_source[r[0]]<=ns(call['began_steady_ns'])for r in frame['paired_grid']),'past-grid-callback-before-submit')
  later=by_source[frame['pump_batches'][0][0][0]]
  need(later<=ns(pump['began_steady_ns']),'actual-first-later-callback-before-pump');ages.append(age)
  transaction=transactions[index]
  need(set(transaction)=={'protocol','kind','frame_index','began_steady_ns','finished_steady_ns','native_work_ns','first_later_receipt_steady_ns'}and type(transaction['frame_index'])is int and transaction['frame_index']==index,'exact-frame-transaction-schema')
  wall=ns(transaction['finished_steady_ns'])-ns(transaction['began_steady_ns']);native_work=ns(transaction['native_work_ns'])
  need(ns(transaction['began_steady_ns'])==admitted and ns(transaction['finished_steady_ns'])==ns(pump['finished_steady_ns'])and ns(transaction['first_later_receipt_steady_ns'])==later and later<=admitted+100000000 and 0<=wall<=1000000000 and native_work==ns(call['duration_ns'])+ns(pump['duration_ns'])and native_work<=900000000,'same-wait100-nativework900-frame1000-gates')
  frame_walls.append(wall);native_works.append(native_work)
 need(summary['submitted_frames']==summary['scheduled_frames']==summary['pump_emissions_requested']==601 and 0<=summary['raw_pair_high_water']<=64 and summary['raw_signal_high_water']==summary['raw_pair_high_water']*2<=128 and summary['camera_mailbox_high_water']<=1,'unchanged-bounded-queue-no-hidden-evictions')
 need(summary['hardware_capture_and_preprocessing_costs_excluded']is True and summary['Android_executed']is False and summary['physical_accuracy']is None,'no-hardware-promotion')
 return {'schema':'walkthu-source-paced-GNU-core-validation/v1','frames':601,'emissions':601,'timed_calls':len(calls),'actual_raw_pair_callbacks':len(raw),'actual_raw_signal_records':2*len(raw),'source_span_ns':str(ns(case['frames'][-1]['source_ns'])-ns(case['frames'][0]['source_ns'])),'source_timestamps_preserved':True,'past_only_grid_and_first_later_callback_correlations':True,'raw_pair_high_water':summary['raw_pair_high_water'],'camera_mailbox_high_water':summary['camera_mailbox_high_water'],'maximum_native_call_wall_ms':max(durations)/1e6,'maximum_camera_software_source_age_ms':max(ages)/1e6,'maximum_frame_transaction_ms':max(frame_walls)/1e6,'maximum_combined_native_work_ms':max(native_works)/1e6,'maximum_observed_paired_callback_gap_ms':ns(summary['max_observed_paired_callback_gap_ns'])/1e6,'drained_retirement':True,'GNU_core_software_clock_only':True,'actual_capture_preprocessing_Service_Binder_JS_UI_excluded':True,'native_qualified':False,'physical_accuracy':None,'full_rank_observability':None,'metric_pose':None,'physical_clock_mapping':None,'latency_qualified_for_phone':False,'raw_validation':raw_validation}
