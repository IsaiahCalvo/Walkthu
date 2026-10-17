"""MIT. Host re-read of actual private Android bytes; returns only safe digests.

Pure validation is not runtime proof. The publisher separately requires the actual
whole-guest tool/owner/source/cleanup and exact installed-APK bindings. Authored
controls must never be passed to the publisher as genuine runtime observations.
"""
import base64
import hashlib
import json
import math
import re
import stat

SCOPE = ('source_clock', 'clock_epoch', 'frame_epoch')
IDENTITIES = ('engine_generation', 'source_owned_engine_generation', 'observer_local_instance_epoch', 'diagnostic_owner_epoch')


def need(ok, reason):
    if not ok: raise ValueError(reason)


def sha(body): return hashlib.sha256(body).hexdigest()


def parse(raw, cap=8*1024**2):
    need(type(raw) in (bytes, str), 'exact-json-bytes-or-text')
    body = raw.encode('utf-8') if type(raw) is str else raw
    need(0 < len(body) <= cap, 'bounded-json')
    def pairs(items):
        out = {}
        for k, v in items:
            need(k not in out, 'duplicate-json-key'); out[k] = v
        return out
    def number(v):
        n = float(v); need(math.isfinite(n), 'nonfinite-json-number'); return n
    def bad(_): raise ValueError('nonfinite-json-constant')
    return json.loads(body, object_pairs_hook=pairs, parse_float=number, parse_constant=bad)


def same(a, b):
    if type(a) is not type(b): return False
    if type(a) is dict: return a.keys() == b.keys() and all(same(v,b[k]) for k,v in a.items())
    if type(a) is list: return len(a) == len(b) and all(same(v,w) for v,w in zip(a,b))
    return a == b


def digest_object(value):
    return sha(json.dumps(value,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode())


def exact_int(value, low=0, high=2147483647):
    need(type(value) is int and low <= value <= high, 'exact-integer-domain'); return value


def text(value):
    need(type(value) is str, 'exact-string-domain'); return value


def ns(value):
    need(type(value) is str and re.fullmatch(r'0|[1-9][0-9]*',value) is not None and int(value)<=9223372036854775807, 'canonical-source-ns'); return int(value)


def generation(value):
    need(type(value) is str and re.fullmatch(r'[1-9][0-9]{0,19}',value) is not None and int(value)<=18446744073709551615, 'canonical-generation'); return value


def count(obj,key,value): need(type(obj.get(key)) is int and obj[key]==value,'exact-count:'+key)


def scope(obj, declaration, camel=False):
    for a,b in zip(('sourceClock','clockEpoch','frameEpoch') if camel else SCOPE,SCOPE):
        need(type(obj.get(a)) is str and obj[a]==declaration[b], 'source-clock-frame-join')


def registration(created, context, declaration):
    r=created['continuity_registration']
    need(r['contract']=='basalt-trial-continuity-registration-v1' and r['complete'] is True and r['physical_same_world'] is None, 'fresh-registration')
    for k,v in [('frame_sequence_at_registration',0),('initialization_count',1),('world_establishment_count',0)]: count(r,k,v)
    for k in IDENTITIES+('world_generation',): generation(r[k])
    need(r['world_generation']==r['source_owned_engine_generation'], 'fresh-world-generation')
    exact_int(r['handle'],1); need(same(r['handle'],created['handle']) and r['restart_key']==declaration['frame_epoch']+':'+str(r['handle']),'registered-handle')
    scope(r,declaration)
    need(set(r['context'])=={'calibration_sha256','config_sha256','image_processing_identity'} and all(r['context'][k]==context[k] for k in r['context']), 'registered-model')
    return r


def witness(envelope, context, registered, submit, gray_digest):
    need(set(envelope)=={'protocol','backend_reply','frontend_witness'} and envelope['protocol']=='walkthu-native-jni-batch/v2','exact-v2-envelope')
    w=envelope['frontend_witness']; need(set(w)=={'body_utf8','sha256'},'original-witness-wrapper')
    body=text(w['body_utf8']); need(sha(body.encode())==w['sha256'],'original-witness-digest'); value=parse(body,262144)
    keys={'schema','phase','native_context','registration','source_ns','capture_id','ordinal','resolution','source_row_stride','source_valid','owned_gray_layout','owned_gray_bytes','owned_gray_sha256','affine_layout','affines_utf8','affines_sha256','camera_keys','frontend_and_backend_artifact_sha256','source_artifact_scope','native_qualified','physical_accuracy'}
    need(set(value)==keys and value['schema']=='walkthu-native-prebackend-frontend-witness/v2' and value['phase']=='after-frontend-before-backend-camera-enqueue','original-prefeature-scope')
    need(same(value['native_context'],context) and same(value['registration'],registered),'witness-current-context-registration')
    need(type(value['source_ns']) is str and value['source_ns']==submit['sourceNs'] and type(value['capture_id']) is str and value['capture_id']==submit['captureId'],'witness-current-source-input')
    need(exact_int(value['ordinal'])==int(submit['ordinal']) and same(value['resolution'],[submit['width'],submit['height']]) and exact_int(value['source_row_stride'],64,16384)==submit['rowStride'],'witness-shape-ordinal')
    need(value['source_valid'] is True and value['owned_gray_layout']=='packed-row-major-original-row-order' and exact_int(value['owned_gray_bytes'],1,76800)==submit['width']*submit['height'] and value['owned_gray_sha256']==gray_digest,'independent-owned-gray')
    need(value['frontend_and_backend_artifact_sha256']==context['artifact_sha256'] and value['source_artifact_scope']=='same-loaded-ELF-file-image; exact-source-closure-in-separate-build-receipt' and value['native_qualified'] is False and value['physical_accuracy'] is None,'witness-artifact-and-uncertainty')
    need(value['affine_layout']=='Eigen-SE2-2x3-column-major; xy indices4,5','actual-affine-layout')
    affine=text(value['affines_utf8']); need(sha(affine.encode())==value['affines_sha256'],'original-affine-digest'); rows=parse(affine,131072)
    need(type(rows) is list and len(rows)<=512,'bounded-actual-affines'); ids=[]
    for pair in rows:
        need(type(pair) is list and len(pair)==2,'actual-affine-pair'); key=exact_int(pair[0]); need(key not in ids,'unique-affine-id'); ids.append(key)
        need(type(pair[1]) is list and len(pair[1])==6 and all(type(n) in (int,float) and math.isfinite(n) for n in pair[1]),'finite-six-affine-values')
    need(same(value['camera_keys'],[ids]),'camera-keys-from-actual-affines')
    return body,w['sha256']


def audit(journal, fixture, expected):
    """No I/O or proof publication. Audit exact original raw bytes and APK fixture."""
    need(type(journal) is bytes and 0<len(journal)<=8*1024**2,'bounded-original-private-journal')
    lines=journal.splitlines(); need(len(lines)==28,'exact-actual-journal-operation-count')
    records=[parse(line) for line in lines]
    need(all(type(r) is dict and set(r)=={'kind','value'} for r in records),'exact-journal-records')
    need(records[0]=={'kind':'authored-reader-controls-not-native-proof','value':{'rejected':15}},'authored-controls-distinct')
    loaded=records[1]; need(loaded['kind']=='loaded-extracted-identities','actual-load-identity-record'); loaded=loaded['value']
    need(loaded['ABI']=='x86_64' and loaded['Service_or_Binder_exercised'] is False and loaded['source_receipt_sha256']==expected['source_receipt_sha256'] and loaded['facade_sha256']==expected['facade_sha256'],'current-loaded-source')
    pid=exact_int(loaded['process_id'],1); android_api=exact_int(loaded['api'],24,1000)
    for key, name, hash_key, size in [('library','libwalkthu_basalt_batch_v2.so','artifact_sha256',1930408),('runtime','libc++_shared.so','runtime_sha256',1617608)]:
        identity=loaded[key]; need(identity['sha256']==expected[hash_key] and exact_int(identity['bytes'],64,134217728)==size and stat.S_ISREG(exact_int(identity['mode'],0,2**32-1)) and identity['scope']=='extracted-regular-readonly-file-not-mapped-page-attestation','actual-extracted-file-identity')
        path=text(identity['path']); need(path.startswith('/data/app/') and path.endswith('/'+name) and '/..' not in path and '!/' not in path,'actual-extracted-path')
        for field in ('device','inode','modified_seconds'): exact_int(identity[field],0,2**63-1)
    need(fixture['schema']=='walkthu-android-public8-smoke/v1' and fixture['case_sha256']==expected['case_sha256'] and len(fixture['frames'])==8,'independent-APK-fixture')
    create=fixture['create']; declaration=create['declaration']
    for key in ('calibration','config'):
        body=base64.b64decode(create[key+'Base64'],validate=True)
        need(sha(body)==expected['model'][key+'_sha256']==declaration[key+'_sha256'],'independent-model-bytes')
    def original(record, operation):
        need(record['kind']=='native-original','actual-native-record'); value=record['value']; need(value['operation']==operation,'actual-native-operation-order')
        raw=text(value['reply_utf8']); need(sha(raw.encode())==value['reply_sha256'],'original-native-reply-digest')
        need(ns(value['host_before_ns'])<=ns(value['host_after_ns']),'guest-elapsed-realtime-interval')
        return parse(raw,2*1024**2)
    created=original(records[2],'creation'); need(created['status']=='created' and created['native_runtime_contract']=='walkthu-native-jni-batch/v2' and created['fresh_private_service_process_required'] is True,'actual-V2-creation')
    context=created['native_context']; need(context['schema']=='walkthu-owned-native-model-context/v1' and context['trust_boundary']=='owned-native-process-verified-model-copies' and exact_int(context['process_id'],1)==pid and context['artifact_sha256']==expected['artifact_sha256'],'native-current-process-model')
    token=text(context['owner_token']); need(re.fullmatch('[0-9a-f]{32}',token) is not None,'actual-owner-token')
    for key in SCOPE+('source_vector_frame','image_processing_identity','processing_implementation_sha256','profile_restart_key','calibration_sha256','config_sha256'): need(type(context[key]) is str and context[key]==declaration[key],'model-source-context')
    need(context['native_qualified'] is False and all(context[k] is None for k in ('physical_accuracy','sensor_to_host_mapping','camera_imu_mapping_qualification','private_service_process_attestation','processing_qualification')),'preserve-model-source-unknowns')
    registered=registration(created,context,declaration); last_emission=-1
    for index,frame in enumerate(fixture['frames']):
        submit,pump,output=frame['submit'],frame['pump'],frame['expected']; scope(submit,declaration,True); scope(pump,declaration,True)
        for batch in (submit,pump):
            times=batch['pairedGridSourceNs']; vectors=batch['accelGyro']
            need(type(times) is list and 0<len(times)<=128 and type(vectors) is list and len(vectors)==len(times)*6,'original-paired-grid-shape')
            values=[ns(t) for t in times]; need(all(a<b for a,b in zip(values,values[1:])) and all(type(v) in (int,float) and math.isfinite(v) for v in vectors),'original-paired-grid-domain')
        need(ns(submit['ordinal'])==index and submit['sourceValid'] is True,'original-frame-ordinal-valid')
        width=exact_int(submit['width'],64,320); height=exact_int(submit['height'],64,240); stride=exact_int(submit['rowStride'],width,16384)
        gray=base64.b64decode(submit['grayBase64'],validate=True); need((height-1)*stride+width<=len(gray)<=307200,'original-gray-bounds')
        packed=b''.join(gray[row*stride:row*stride+width] for row in range(height)); digest=sha(packed)
        pre=records[3+index*3]; need(pre['kind']=='independent-pre-submit-input','pre-submit-record-before-native')
        need(same(pre['value'],{'ordinal':index,'source_ns':submit['sourceNs'],'capture_id':submit['captureId'],'packed_gray_sha256':digest,'source_provenance':submit['sourceProvenance']}),'independent-pre-submit-joins')
        sent=original(records[4+index*3],'submit'); emitted=original(records[5+index*3],'pump')
        need(sent['backend_reply']['status']=='waiting-imu' and witness(sent,context,registered,submit,digest)==witness(emitted,context,registered,submit,digest),'pump-original-submit-witness')
        reply=emitted['backend_reply']; need(reply['status']=='emitted','actual-emission'); d=reply['diagnostic_output']; scope(d,declaration)
        need(same(d['native_context'],context) and d['finite'] is True and exact_int(d['revision'])==0,'actual-current-emission-context')
        for key in ('target_ns','capture_id','consumed_imu_ns'): need(type(d[key]) is str and d[key]==output[key],'original-expected-consumption')
        consumed=ns(d['consumed_imu_ns']); target=ns(submit['sourceNs']); need(d['target_ns']==submit['sourceNs'] and d['capture_id']==submit['captureId'] and consumed==ns(pump['pairedGridSourceNs'][-1]) and target<consumed<=target+10000000,'current-source-target-consumed-grid')
        emission=ns(d['emission_steady_ns']); need(last_emission<emission<=ns(d['receipt_steady_ns']),'native-steady-order-only'); last_emission=emission
        need(d['native_qualified_position'] is False and d['sensor_to_host_mapping'] is None and d['physical_up_qualification'] is None,'unknown-physical-output')
        c=d['solver_continuity']; need(c['contract']=='basalt-trial-continuity-v1' and c['complete'] is True and same(c['registration'],registered),'current-continuity-registration')
        for key,n in [('initialization_count',1),('world_establishment_count',1),('source_emission_revision',0)]: count(c,key,n)
        need(c['phase']=='sealed-post-optimize-and-marginalize-emission' and type(c['frame_sequence']) is str and c['frame_sequence']==str(index+1),'single-world-emission-order')
        for key in IDENTITIES: need(generation(c[key])==registered[key],'registered-continuity-owner')
        need(same(c['handle'],registered['handle']) and c['physical_same_world'] is None and c['physical_accuracy'] is None and c['provider_recovery_authorized'] is False,'continuity-authority-scope')
        observer=d['source_support_observer']; scope(c,declaration); scope(observer,declaration)
        need(generation(observer['local_instance_epoch'])==registered['observer_local_instance_epoch'] and generation(d['current_observation_reprojection']['diagnostic_owner_epoch'])==registered['diagnostic_owner_epoch'] and same(observer['reactor_handle'],registered['handle']),'actual-observer-owner-join')
        for key,want in [('target_ns',d['target_ns']),('consumed_raw_imu_ns',d['consumed_imu_ns'])]: need(type(c[key]) is str and c[key]==want and type(observer[key]) is str and observer[key]==want,'source-owned-consumption-joins')
    closed=original(records[-1],'close'); need(closed['status']=='destroyed','actual-native-close'); retired=closed['continuity_retirement']
    need(retired['contract']=='basalt-trial-continuity-retirement-v1' and all(retired[k] is True for k in ('retired','complete','eof_finished')) and retired['pending_camera_discarded'] is False and same(retired['registration'],registered),'actual-drained-retirement')
    for key,n in [('initialization_count',1),('world_establishment_count',1)]: count(retired,key,n)
    for key in ('engine_generation','source_owned_engine_generation'): need(generation(retired[key])==registered[key],'retired-original-owner')
    need(type(retired['last_frame_sequence']) is str and retired['last_frame_sequence']=='8' and type(retired['last_target_ns']) is str and retired['last_target_ns']==fixture['frames'][-1]['expected']['target_ns'] and retired['physical_same_world'] is None and retired['provider_recovery_authorized'] is False,'retired-final-original-sequence')
    return {'android_api':android_api,'process_id':pid,'jni_calls':19,'witnesses':8,'emissions':8,'drained_close':True,'last_sequence':'8',
        **{k:True for k in ('all_pre_submit_inputs_verified','all_witness_bodies_verified','all_consumed_watermarks_verified','all_model_source_scopes_verified','registration_verified','installed_native_files_verified')},
        'context_sha256':digest_object(context),'registration_sha256':digest_object(registered),'owner_token_sha256':sha(token.encode()),'private_journal_sha256':sha(journal)}
