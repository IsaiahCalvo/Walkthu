"""MIT. Verify original Service/native evidence, not poses/GT or a candidate gate."""
import base64,hashlib,json,math,re

def need(ok,why):
    if not ok: raise ValueError(why)
def sha(b):return hashlib.sha256(b).hexdigest()
def canonical(v):return json.dumps(v,sort_keys=True,separators=(',',':'),allow_nan=False)
def same(a,b):return canonical(a)==canonical(b)
def ns(x):
    need(type(x)is str and re.fullmatch('0|[1-9][0-9]{0,18}',x)is not None and int(x)<2**63,'canonical-source-int64');return int(x)
def integer(x,n):need(type(x)is int and x==n,'actual-integer-counter')
def generation(x):need(type(x)is str and re.fullmatch('[1-9][0-9]{0,19}',x)is not None and int(x)<2**64,'positive-generation')
def obj(raw):
    def pairs(items):
        d={}
        for k,v in items:need(k not in d,'duplicate-json-key');d[k]=v
        return d
    def bad(_):raise ValueError('nonfinite-json')
    x=json.loads(raw,object_pairs_hook=pairs,parse_constant=bad);need(type(x)is dict,'JSON-object');return x

SCOPE=('source_clock','clock_epoch','frame_epoch')
GEN=('engine_generation','source_owned_engine_generation','observer_local_instance_epoch','diagnostic_owner_epoch')

def audit(data,case,expected,marker):
    need(0<len(data)<=8*1024**2 and data.endswith(b'\n'),'complete-bounded-private-journal')
    rows=[obj(line)for line in data.splitlines()];cursor=0;calls=0;owner=epoch=None;lastHost=-1
    def take(kind):
        nonlocal cursor
        need(cursor<len(rows)and set(rows[cursor])=={'kind','value'}and rows[cursor]['kind']==kind,'exact-chronological-journal')
        v=rows[cursor]['value'];cursor+=1;need(type(v)is dict,'journal-value-object');return v
    def call(operation,payload):
        nonlocal calls,owner,epoch,lastHost
        v=take('production-client-original-reply');need(v['operation']==operation,'exact-Service-operation-order')
        rawRequest=v['request_utf8'];need(type(rawRequest)is str and len(rawRequest.encode())<=2*1024**2,'bounded-original-request')
        need(same(obj(rawRequest),payload),'actual-request-equals-frozen-APK-input')
        t=v['transport'];calls+=1
        need(t['protocol']=='walkthu-native-basalt-service/v2'and t['requestId']==str(calls),'current-Service-sequence')
        need(t['receiptAcknowledged']is True and t['nativeFailed']is False and t['nativeQualified']is False and t['hardwareQualified']is False,'actual-transport-completion')
        if owner is None:owner=t['owner'];epoch=t['processEpoch']
        need(type(owner)is str and owner and type(epoch)is str and epoch and t['owner']==owner and t['processEpoch']==epoch,'immutable-Service-owner-epoch')
        need(t['requestSha256']==sha(rawRequest.encode()),'actual-request-digest')
        if operation!='close':need(same(obj(t['sourceProvenanceUtf8']),payload['sourceProvenance']),'unchanged-source-provenance')
        before,after=v['guest_monotonic_before_ms'],v['guest_monotonic_after_ms']
        need(type(before)is int and type(after)is int and before>=lastHost and after>=before,'guest-monotonic-order-no-source-mapping');lastHost=after
        raw=t['nativeReplyUtf8'];need(type(raw)is str and len(raw.encode())<=2*1024**2 and sha(raw.encode())==t['nativeReplySha256'],'exact-native-original-body')
        return obj(raw),t
    need(case['schema']=='walkthu-android-public8-smoke/v1'and case['case_sha256']==expected['case_sha256']and len(case['frames'])==8,'actual-built-eight-frame-asset')
    create=case['create'];d=create['declaration']
    for name in ('calibration','config'):
        b=base64.b64decode(create[name+'Base64'],validate=True);need(sha(b)==expected['model'][name+'_sha256']==d[name+'_sha256'],'actual-model-bytes')
    created,_=call('create',create);need(created['status']=='created'and created['native_runtime_contract']=='walkthu-native-jni-batch/v2'and created['fresh_private_service_process_required']is True,'actual-created-V2-Service')
    c=created['native_context'];r=created['continuity_registration'];need(c['artifact_sha256']==expected['artifact_sha256'],'actual-current-ELF')
    for k in SCOPE+('source_vector_frame','image_processing_identity','processing_implementation_sha256','profile_restart_key','calibration_sha256','config_sha256'):need(c[k]==d[k],'actual-source-model-context')
    need(c['schema']=='walkthu-owned-native-model-context/v1'and c['trust_boundary']=='owned-native-process-verified-model-copies'and c['native_qualified']is False,'actual-owned-native-context')
    need(c['elf_identity_scope']=='dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation'and c['processing_hash_scope']=='caller-declared-external-processing-source-not-runtime-code-attestation','truthful-source-identity-scope')
    for k in ('physical_accuracy','sensor_to_host_mapping','camera_imu_mapping_qualification','private_service_process_attestation','processing_qualification'):need(k in c and c[k]is None,'unknown-physical-authority')
    need(re.fullmatch('[0-9a-f]{32}',c['owner_token'])is not None,'actual-native-owner-token')
    need(r['contract']=='basalt-trial-continuity-registration-v1'and r['complete']is True,'actual-registration')
    for k,n in [('frame_sequence_at_registration',0),('initialization_count',1),('world_establishment_count',0)]:integer(r[k],n)
    need(r['physical_same_world']is None and type(r['handle'])is int and 0<r['handle']<2**31 and type(created['handle'])is int and r['handle']==created['handle'],'actual-registered-handle')
    for k in GEN+('world_generation',):generation(r[k])
    need(r['world_generation']==r['source_owned_engine_generation']and r['restart_key']==d['frame_epoch']+':'+str(r['handle']),'registration-generation-restart')
    for k in SCOPE:need(r[k]==d[k],'registration-source')
    need(same(r['context'],{k:c[k]for k in ('calibration_sha256','config_sha256','image_processing_identity')}),'registration-model')
    opened=take('created-service-owner-observation');pid=c['process_id'];ticks=opened['start_ticks']
    need(type(pid)is int and pid>0 and opened['process_id']==pid and type(ticks)is str and ticks.isascii()and ticks.isdigit()and int(ticks)>0,'actual-Service-process-start')
    need(type(opened['android_api'])is int and opened['android_api']>=28,'actual-tested-Android-API')
    need(opened['client_owner']==owner and opened['process_epoch']==epoch,'actual-client-native-owner-join')
    lib=opened['library_identity'];need(lib['artifactSha256']==expected['artifact_sha256']and lib['sourceReceiptSha256']==expected['source_receipt_sha256']and lib['nativeRuntimeProofSha256']==expected['level1_proof_sha256'],'actual-extracted-file-identity')
    priorTarget=priorConsumed=priorEmission=priorReceipt=-1
    for i,f in enumerate(case['frames']):
        s=f['submit'];pre=take('independent-before-service-submit');target=s['sourceNs'];capture=s['captureId']
        width,height,stride=s['width'],s['height'],s['rowStride']
        need(all(type(x)is int for x in (width,height,stride))and 64<=width<=320 and 64<=height<=240 and width<=stride<=16384 and s['sourceValid']is True and s['ordinal']==str(i),'independent-frame-geometry')
        gray=base64.b64decode(s['grayBase64'],validate=True);need(len(gray)>= (height-1)*stride+width,'owned-gray-bounds')
        packed=b''.join(gray[y*stride:y*stride+width]for y in range(height))
        integer(pre['ordinal'],i)
        need(pre['ordinal']==i and pre['source_ns']==target and pre['capture_id']==capture and pre['packed_gray_sha256']==sha(packed)and same(pre['source_provenance'],s['sourceProvenance']),'independent-pre-IPC-frame')
        submitted,_=call('submit',s);need(submitted['backend_reply']['status']=='waiting-imu','actual-submit-status')
        def witness(e):
            need(set(e)=={'protocol','backend_reply','frontend_witness'}and e['protocol']=='walkthu-native-jni-batch/v2','original-V2-envelope')
            wrap=e['frontend_witness'];body=wrap['body_utf8'];need(type(body)is str and len(body.encode())<=262144 and sha(body.encode())==wrap['sha256'],'original-prebackend-witness-hash')
            w=obj(body);need(w['schema']=='walkthu-native-prebackend-frontend-witness/v2'and w['phase']=='after-frontend-before-backend-camera-enqueue','actual-prebackend-phase')
            need(same(w['native_context'],c)and same(w['registration'],r)and w['source_ns']==target and w['capture_id']==capture,'current-prebackend-context-input')
            integer(w['ordinal'],i);need(same(w['resolution'],[width,height])and w['source_row_stride']==stride and w['source_valid']is True,'witness-current-size-source')
            need(w['owned_gray_layout']=='packed-row-major-original-row-order'and w['owned_gray_bytes']==len(packed)and w['owned_gray_sha256']==sha(packed),'actual-prebackend-owned-gray')
            need(w['frontend_and_backend_artifact_sha256']==c['artifact_sha256']and w['native_qualified']is False and w['physical_accuracy']is None,'same-artifact-no-physical-authority')
            aff=w['affines_utf8'];need(type(aff)is str and len(aff.encode())<=131072 and sha(aff.encode())==w['affines_sha256'],'actual-affine-body-hash')
            pairs=obj('{"rows":'+aff+'}')['rows'];need(type(pairs)is list and len(pairs)<=512,'bounded-affine-set')
            ids=[]
            for pair in pairs:
                need(type(pair)is list and len(pair)==2 and type(pair[0])is int and 0<=pair[0]<2**31 and pair[0]not in ids,'original-camera-key-including-zero');ids.append(pair[0])
                need(type(pair[1])is list and len(pair[1])==6 and all(type(x)in(int,float)and math.isfinite(x)for x in pair[1]),'actual-finite-six-affines')
            need(same(w['camera_keys'],[ids])and w['affine_layout']=='Eigen-SE2-2x3-column-major; xy indices4,5','exact-frontend-key-layout')
            return body
        original=witness(submitted);pumped,_=call('pump',f['pump']);need(witness(pumped)==original,'immutable-submit-pump-witness')
        e=pumped['backend_reply'];need(e['status']=='emitted','actual-emission');diag=e['diagnostic_output'];want=f['expected'];consumed=diag['consumed_imu_ns']
        for k in ('target_ns','capture_id','consumed_imu_ns'):need(diag[k]==want[k],'actual-consumed-not-ACK')
        need(diag['target_ns']==target and diag['capture_id']==capture and consumed==f['pump']['pairedGridSourceNs'][-1],'actual-selected-frame-grid')
        t,con,em,rc=ns(target),ns(consumed),ns(diag['emission_steady_ns']),ns(diag['receipt_steady_ns'])
        need(priorTarget<t<con<=t+10000000 and con>priorConsumed and em>priorEmission and rc>=em and rc>=priorReceipt,'actual-source-consumption-and-native-clock-order');priorTarget,priorConsumed,priorEmission,priorReceipt=t,con,em,rc
        need(same(diag['native_context'],c)and diag['finite']is True and type(diag['revision'])is int and diag['revision']==0,'current-emitted-context')
        need(diag['native_qualified_position']is False and diag['sensor_to_host_mapping']is None and diag['physical_up_qualification']is None,'no-physical-pose-claim')
        cert=diag['solver_continuity'];obs=diag['source_support_observer'];rep=diag['current_observation_reprojection']
        need(cert['contract']=='basalt-trial-continuity-v1'and cert['complete']is True and same(cert['registration'],r)and cert['phase']=='sealed-post-optimize-and-marginalize-emission'and cert['frame_sequence']==str(i+1),'current-emission-certificate')
        for k,n in [('initialization_count',1),('world_establishment_count',1),('source_emission_revision',0)]:integer(cert[k],n)
        for k in GEN:need(cert[k]==r[k],'stable-emission-generation')
        if 'world_generation'in cert:need(cert['world_generation']==r['world_generation'],'stable-world-generation')
        need(cert['handle']==r['handle']and obs['reactor_handle']==r['handle']and obs['local_instance_epoch']==r['observer_local_instance_epoch']and rep['diagnostic_owner_epoch']==r['diagnostic_owner_epoch'],'actual-observer-owner-join')
        for k in SCOPE:need(diag[k]==r[k]==cert[k]==obs[k],'exact-emission-source-scope')
        for x in (cert,obs):need(x['target_ns']==target and x['consumed_raw_imu_ns']==consumed,'actual-current-target-watermark')
        need(cert['physical_same_world']is None and cert['physical_accuracy']is None and cert['provider_recovery_authorized']is False,'no-physical-recovery')
    closed,tr=call('close',{});ret=closed['continuity_retirement']
    need(closed['status']=='destroyed'and ret['contract']=='basalt-trial-continuity-retirement-v1'and ret['complete']is True and ret['retired']is True and ret['eof_finished']is True and ret['pending_camera_discarded']is False,'actual-drained-native-close')
    need(same(ret['registration'],r)and ret['last_frame_sequence']=='8'and ret['last_target_ns']==case['frames'][-1]['expected']['target_ns'],'full-eight-retirement')
    for k,n in [('initialization_count',1),('world_establishment_count',1)]:integer(ret[k],n)
    for k in ('engine_generation','source_owned_engine_generation'):need(ret[k]==r[k],'retirement-generation')
    need(ret['physical_same_world']is None and ret['provider_recovery_authorized']is False,'retirement-not-world-truth')
    end=take('closed-service-owner-observation');integer(end['owner_withdrawals'],1);need(cursor==len(rows)and calls==18,'no-extra-missing-or-reordered-native-calls')
    need(end['process_id']==pid and end['start_ticks']==ticks and end['owner_withdrawals']==1 and end['late_retired_call_rejected']is True and end['installed_native_file_rechecked']is True and same(end['library_identity'],lib),'final-owner-life-and-file-join')
    for k in ('binderDeathObserved','processExitObserved','disposed'):need(tr[k]is True,'actual-client-lifecycle-exit')
    need(end['binder_death_observed']is True and end['old_process_absent']is True,'independent-old-process-absence')
    need(marker['private_service_pid']==str(pid)and marker['private_service_start_ticks']==ticks and marker['private_journal_sha256']==sha(data),'actual-marker-journal-process-join')
    facts={k:True for k in ('all_pre_submit_inputs_verified','all_witness_bodies_verified','all_consumed_watermarks_verified','all_model_source_scopes_verified','registration_verified','installed_native_files_verified','all_request_sequence_epoch_digests_verified','binder_death_observed','old_process_absent','late_retired_call_rejected')}
    return dict(facts,android_api=opened['android_api'],calls=18,witnesses=8,emissions=8,owner_withdrawals=1,drained_close=True,last_sequence='8',process_id=pid,process_start_ticks=ticks,context_sha256=sha(canonical(c).encode()),registration_sha256=sha(canonical(r).encode()),owner_token_sha256=sha(c['owner_token'].encode()),private_journal_sha256=sha(data))
