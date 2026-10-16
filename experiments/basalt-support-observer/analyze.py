"""Derived graph/status diagnostics only; no truth input or position use."""
import math,statistics


def describe(values,unknown=0):
    return {'count':len(values),'unknown_count':unknown,
            'min':min(values)if values else None,'median':statistics.median(values)if values else None,
            'max':max(values)if values else None}


def summarize(outputs,targets,session):
    expected=set(targets);source_index={target:index for index,target in enumerate(targets)}
    actual=[];violations=0;available=0;complete=0;warmup=0;attempted=0;finished=0;converged=0;known_failed=0
    before=[];after=[];created=[];errors=[];lookahead=[];phases_missing=0;epochs=set();revisions=0;clock_conflicts=0
    bands={name:{'source_queries':count,'emitted_states':0,'metadata_complete':0,'before_associated_ids':[],'after_associated_ids':[],'optimizer_converged':0}for name,count in [('before-index40',min(len(targets),40)),('indices40-through49',max(0,min(len(targets)-40,10))),('index50-and-later',max(0,len(targets)-50))]}
    for row in outputs:
        target=row.get('target_ns');actual.append(target)
        packet=row.get('source_support_observer',{})
        if row.get('native_qualified_position')or packet.get('native_qualified_position'):violations+=1
        if row.get('observer_session_id')!=session:violations+=1
        if row.get('source_clock')!='authored-shared-nanoseconds'or row.get('clock_epoch')!='authored-clock-1'or row.get('frame_epoch')!='authored-initial-imu-world-1':violations+=1
        if not isinstance(target,int)or isinstance(target,bool)or target not in expected:violations+=1;continue
        index=source_index[target];band=bands['before-index40'if index<40 else'indices40-through49'if index<50 else'index50-and-later']
        band['emitted_states']+=1
        if not packet.get('available'):continue
        available+=1;epochs.add(packet.get('local_instance_epoch'))
        if packet.get('target_ns')!=target:violations+=1
        for field in ['geometric_inlier_verification','visual_observability','same_world_recovery_qualification']:
            if packet.get(field)is not None:violations+=1
        if packet.get('metadata_complete'):complete+=1;band['metadata_complete']+=1
        revision=packet.get('source_emission_revision')
        if type(revision)is not int or revision!=0:revisions+=1
        consumed=packet.get('consumed_raw_imu_ns');emitted=packet.get('emission_steady_ns')
        legacy_consumed=row.get('consumed_imu_ns');legacy_emitted=row.get('emission_steady_ns');receipt=row.get('receipt_steady_ns')
        clock=all(type(value)is int and value>=0 for value in [consumed,emitted,legacy_consumed,legacy_emitted,receipt])and consumed>=target and consumed==legacy_consumed and legacy_emitted<=emitted<=receipt
        if type(row.get('revision'))is not int or row.get('revision')!=0:clock=False
        if not clock:clock_conflicts+=1
        if type(consumed)is int:lookahead.append((consumed-target)/1e6)
        graph_before=packet.get('graph_before');graph_after=packet.get('graph_after')
        if graph_before is None or graph_after is None:phases_missing+=1
        else:
            pre_ids={key['internal_lmdb_id']for key in graph_before['observation_keys']}
            post_ids={key['internal_lmdb_id']for key in graph_after['observation_keys']}
            if len(pre_ids)!=graph_before['unique_associated_ids']or len(post_ids)!=graph_after['unique_associated_ids']:violations+=1
            before.append(len(pre_ids));after.append(len(post_ids));created.append(len(post_ids-pre_ids))
            band['before_associated_ids'].append(len(pre_ids));band['after_associated_ids'].append(len(post_ids))
        begin=packet.get('optimizer_begin');finish=packet.get('optimizer_finish')
        if begin is not None:
            if begin['attempted']:attempted+=1
            else:warmup+=1
        if finish is not None:
            finished+=1
            if finish['converged']:converged+=1;band['optimizer_converged']+=1
            else:known_failed+=1
        for record in packet.get('linearizations',[]):
            value=record.get('linearization_error')
            if isinstance(value,(int,float))and math.isfinite(value):errors.append(value)
    for band in bands.values():
        for field in ['before_associated_ids','after_associated_ids']:band[field]=describe(band[field],max(0,band['source_queries']-len(band[field])))
    unexpected=sum(target not in expected for target in actual)
    return {'source_camera_queries':len(targets),'emitted_states':len(outputs),
        'finite_states':sum(bool(row.get('finite'))for row in outputs),
        'missing_output_queries':len(expected-set(actual)),'unexpected_output_queries':unexpected,
        'duplicate_target_outputs':len(actual)-len(set(actual)),
        'exact_ordered_target_coverage':len(actual)==len(targets)and all(type(actual_target)is int and actual_target==source_target for actual_target,source_target in zip(actual,targets)),
        'legacy_raw_point_latch_supported':sum(bool(row.get('synthetic_support_eligible'))for row in outputs),
        'observer_available':available,'metadata_complete':complete,'metadata_missing_or_incomplete':len(outputs)-complete,
        'observer_graph_phase_missing':phases_missing,'local_instance_epoch_count':len(epochs),
        'observer_emission_revised_or_unknown':revisions,'observer_legacy_clock_conflicts':clock_conflicts,
        'pretriangulation_unique_associated_software_ids':describe(before,max(0,len(targets)-len(before))),
        'postoptimization_unique_associated_software_ids':describe(after,max(0,len(targets)-len(after))),
        'postoptimization_ids_absent_from_pre_graph':describe(created,max(0,len(targets)-len(created))),
        'optimizer_attempted':attempted,'optimizer_warmup_skipped':warmup,'optimizer_finished':finished,
        'optimizer_converged':converged,'optimizer_known_not_converged':known_failed,
        'linearization_error_diagnostic_only':describe(errors),
        'consumed_source_lookahead_ms':describe(lookahead),
        'source_clock_frame_or_qualification_violations':violations,'bands':bands,
        'geometric_inlier_verification_available':False,'visual_observability_qualification_available':False,
        'same_world_recovery_qualification_available':False,'reported_native_qualification_claims':sum(bool(row.get('native_qualified_position')or row.get('source_support_observer',{}).get('native_qualified_position'))for row in outputs),'native_qualified_positions':0,
        'scope':'authored-source-diagnostics-no-trajectory-error-or-reference-read-no-new-tracking-gate'}
