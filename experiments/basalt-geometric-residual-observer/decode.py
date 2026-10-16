"""MIT. Strict bounded optional diagnostic decoder; grants no pose authority."""
import json
import math

SCHEMA='walkthu-current-observation-reprojection-v1'
STATUSES=('unassociated','stored-current-absent','missing-state','invalid-key','invalid-calibration',
          'invalid-projection','nonfinite-residual','finite-residual','invalid-host','nonfinite-state')
EDGES=(.5,1,2,4,8,16,32,64,128)
UNITS='raw calibrated-image pixels and squared pixels; no robust weighting'
PHASE_SCOPE=['PRE: stored existing current observations before triangulation/optimization',
             'POST: stored current observations after optimize_and_marg']
BIN_RULE='first inclusive upper edge; final bin greater than128px'
MOMENT_FIELDS={'finite_count','sse_px2','rmse_px','maximum_norm_px','at_or_below_existing_huber_transition',
               'squared_error_overflows','sse_complete','norm_bin_counts'}
KEY_FIELDS={'camera','id','status','associated','stored_current','host_source_ns','host_camera','host_kind',
            'calibrated_width','calibrated_height','norm_px','squared_error_px2'}
PHASE_FIELDS={'metadata_complete','contract_valid','helper_flags','source_key_count_known','source_keys','retained_keys','dropped_keys',
              'associated_among_retained','stored_current_among_retained','statuses','all','host_self','older_host',
              'other_camera_same_time','residual_available_for_every_stored_current',
              'valid_projection_fraction_of_stored_current','huber_transition_px','observation_stddev_px','keys'}
TOP_FIELDS={'schema','available','diagnostic_target_ns','binding_complete','metadata_complete','binding',
            'diagnostic_owner_epoch','calibration_sha256','config_sha256','restart_key','image_processing_identity',
            'image_processing_scope_known','binding_authority','phase_scope','pre','post','callback_faults_before_seal',
            'dropped_frames','norm_bin_upper_edges_px','norm_bin_rule','units','geometric_inlier_verification',
            'visual_observability','same_world_recovery_qualification','physical_pose_covariance',
            'native_qualified_position','qualification'}


def integer(v,cap=2**64-1):
    if type(v) is not int or not 0<=v<=cap: raise ValueError('bounded exact integer required')
    return v


def finite(v):
    if type(v) not in (int,float) or not math.isfinite(v) or v<0: raise ValueError('nonnegative finite scalar required')
    return v


def clock(v):
    if type(v) is not str or not v or len(v)>19 or not v.isascii() or not v.isdecimal() or (len(v)>1 and v[0]=='0'):
        raise ValueError('canonical source ns string required')
    return integer(int(v),2**63-1)


def same(a,b):
    return type(a) in (int,float) and type(b) in (int,float) and math.isclose(a,b,rel_tol=1e-12,abs_tol=1e-12)


def check_moments(value,keys,huber):
    if type(value) is not dict or set(value)!=MOMENT_FIELDS: raise ValueError('moments object required')
    norms=[k['norm_px'] for k in keys if k['status']=='finite-residual']
    if integer(value['finite_count'],4096)!=len(norms): raise ValueError('finite denominator mismatch')
    bins=[0]*10; sum_squares=0.; overflow=0; complete=True
    for norm in norms:
        which=next((i for i,edge in enumerate(EDGES) if norm<=edge),9); bins[which]+=1
        squared=norm*norm
        if not math.isfinite(squared) or squared>float.fromhex('0x1.fffffffffffffp+1023')-sum_squares:
            overflow+=1; complete=False
        elif complete: sum_squares+=squared
    actual=value['norm_bin_counts']
    if type(actual) is not list or len(actual)!=10 or [integer(n,4096) for n in actual]!=bins:
        raise ValueError('norm bins do not reconcile')
    if type(value['sse_complete']) is not bool or value['sse_complete']!=complete or integer(value['squared_error_overflows'],4096)!=overflow:
        raise ValueError('overflow/completeness mismatch')
    if complete:
        if not same(finite(value['sse_px2']),sum_squares): raise ValueError('squared-pixel sum mismatch')
        expected=math.sqrt(sum_squares/len(norms)) if norms else None
        if expected is None:
            if value['rmse_px'] is not None: raise ValueError('empty denominator cannot yield zero RMSE')
        elif not same(finite(value['rmse_px']),expected): raise ValueError('RMSE mismatch')
    elif value['sse_px2'] is not None or value['rmse_px'] is not None:
        raise ValueError('overflow must remain unknown')
    if (not norms and value['maximum_norm_px'] is not None) or (norms and not same(finite(value['maximum_norm_px']),max(norms))):
        raise ValueError('maximum pixel norm mismatch')
    expected_huber=sum(n<=huber for n in norms) if huber is not None else 0
    if integer(value['at_or_below_existing_huber_transition'],4096)!=expected_huber:
        raise ValueError('Huber counter mismatch; never a statistical inlier label')


def check_phase(p,target):
    if p is None: return False
    if type(p) is not dict or set(p)!=PHASE_FIELDS: raise ValueError('phase object required')
    for key in ('metadata_complete','contract_valid','source_key_count_known','residual_available_for_every_stored_current'):
        if type(p[key]) is not bool: raise ValueError('explicit diagnostic boolean required')
    flags=integer(p['helper_flags'],15); kept=integer(p['retained_keys'],4096)
    if p['source_key_count_known'] != ((flags & 7)==0): raise ValueError('source-denominator availability mismatch')
    if p['source_key_count_known']:
        source=integer(p['source_keys'])
        if source-kept!=integer(p['dropped_keys']): raise ValueError('retained/source/drop denominator mismatch')
    elif p['source_keys'] is not None or p['dropped_keys'] is not None or kept:
        raise ValueError('unknown source denominator must remain null')
    keys=p['keys']
    if type(keys) is not list or len(keys)!=kept: raise ValueError('key cap/denominator mismatch')
    statuses={s:0 for s in STATUSES}; seen=set(); associated=stored=0
    for k in keys:
        if type(k) is not dict or set(k)!=KEY_FIELDS or k['status'] not in statuses: raise ValueError('unknown key schema/status')
        camera=integer(k['camera'],7); status=k['status']; statuses[status]+=1
        for name in ('associated','stored_current'):
            if type(k[name]) is not bool: raise ValueError('key booleans required')
        associated+=k['associated']; stored+=k['stored_current']
        if k['stored_current'] and not k['associated']: raise ValueError('stored key must be associated')
        if k['id'] is None:
            if status!='invalid-key' or k['associated'] or k['stored_current']: raise ValueError('invalid ID metadata contradiction')
        else:
            identity=(camera,integer(k['id'],2**31-1))
            if identity in seen or status=='invalid-key': raise ValueError('duplicate/invalid key')
            seen.add(identity)
        kind=integer(k['host_kind'],3)
        if k['host_source_ns'] is None:
            if k['host_camera'] is not None or kind: raise ValueError('unknown host has no invented identity')
        else:
            host=clock(k['host_source_ns']); hc=integer(k['host_camera'],2**32-1)
            if not k['associated'] or host>target or not kind: raise ValueError('host scope mismatch')
            if (kind==1 and (host!=target or hc!=camera)) or (kind==2 and host>=target) or (kind==3 and (host!=target or hc==camera)):
                raise ValueError('host classification mismatch')
        if status=='unassociated' and (k['associated'] or k['stored_current'] or kind): raise ValueError('unassociated key contradiction')
        if status=='stored-current-absent' and (not k['associated'] or k['stored_current']): raise ValueError('stored absence contradiction')
        if status in ('finite-residual','invalid-projection','nonfinite-residual','missing-state','nonfinite-state','invalid-calibration') and not k['stored_current']:
            raise ValueError('projection/state status requires actual stored current observation')
        if status=='finite-residual':
            if not kind: raise ValueError('finite residual needs known host')
            for name in ('calibrated_width','calibrated_height'): integer(k[name],2**31-1)
            if not k['calibrated_width'] or not k['calibrated_height']: raise ValueError('finite residual requires calibrated dimensions')
            norm=finite(k['norm_px']); square=norm*norm
            if math.isfinite(square):
                if not same(finite(k['squared_error_px2']),square): raise ValueError('key squared error mismatch')
            elif k['squared_error_px2'] is not None: raise ValueError('key squared error overflow must be null')
        elif k['norm_px'] is not None or k['squared_error_px2'] is not None:
            raise ValueError('invalid/unknown projection cannot claim a numeric residual')
    if p['statuses']!=statuses or any(type(v) is not int for v in p['statuses'].values()): raise ValueError('status denominators mismatch')
    if integer(p['associated_among_retained'],4096)!=associated or integer(p['stored_current_among_retained'],4096)!=stored:
        raise ValueError('association/current-storage denominator mismatch')
    huber=p['huber_transition_px']
    if huber is not None and finite(huber)<=0: raise ValueError('positive Huber metadata required')
    noise=p['observation_stddev_px']
    if noise is not None and finite(noise)<=0: raise ValueError('positive noise metadata required')
    groups={'all':keys,'host_self':[k for k in keys if k['host_kind']==1],
            'older_host':[k for k in keys if k['host_kind']==2],'other_camera_same_time':[k for k in keys if k['host_kind']==3]}
    for name,subset in groups.items(): check_moments(p[name],subset,huber)
    count=statuses['finite-residual']
    if p['residual_available_for_every_stored_current']!=(stored>0 and count==stored): raise ValueError('coverage mismatch')
    ratio=p['valid_projection_fraction_of_stored_current']
    if stored:
        if not same(finite(ratio),count/stored): raise ValueError('projection fraction mismatch')
    elif ratio is not None: raise ValueError('zero denominator must yield null')
    if p['metadata_complete'] and (not p['contract_valid'] or flags or p['dropped_keys'] or not all(p[g]['sse_complete'] for g in groups)):
        raise ValueError('incomplete phase promoted')
    return p['metadata_complete']


def decode(raw,expected_binding=None):
    if raw is None:
        return {'available':False,'metadata_complete':False,'reason':'extension-absent-not-in-old-artifact','qualification':None}
    if type(raw) not in (bytes,str) or len(raw)>4*1024*1024: raise ValueError('bounded JSON bytes/text required')
    def unique(pairs):
        out={}
        for key,value in pairs:
            if key in out: raise ValueError('duplicate JSON key')
            out[key]=value
        return out
    packet=json.loads(raw,object_pairs_hook=unique,parse_constant=lambda _: (_ for _ in ()).throw(ValueError('nonfinite JSON')))
    if type(packet) is not dict or set(packet)!=TOP_FIELDS or packet.get('schema')!=SCHEMA: raise ValueError('diagnostic schema mismatch')
    for name in ('geometric_inlier_verification','visual_observability','same_world_recovery_qualification','physical_pose_covariance'):
        if packet.get(name,'missing') is not None: raise ValueError('diagnostics cannot grant physical authority')
    if packet.get('native_qualified_position') is not False or packet.get('qualification')!='diagnostic-only': raise ValueError('qualification promotion')
    if packet['units']!=UNITS or packet['phase_scope']!=PHASE_SCOPE or packet['norm_bin_rule']!=BIN_RULE:
        raise ValueError('pixel units or PRE/POST scope changed')
    if packet['binding_authority']!='caller must verify actual files/scope; no physical calibration claim':
        raise ValueError('unrecognized binding authority')
    for name in ('available','binding_complete','metadata_complete','image_processing_scope_known'):
        if type(packet[name]) is not bool: raise ValueError('explicit packet booleans required')
    binding=packet['binding']
    if type(binding) is not dict or set(binding)!={'target_ns','consumed_raw_imu_ns','source_clock','clock_epoch','frame_epoch','local_instance_epoch','source_emission_revision','reactor_handle'}:
        raise ValueError('binding object required')
    clock(packet['diagnostic_owner_epoch'])
    if packet['available'] and packet['diagnostic_owner_epoch']=='0': raise ValueError('registered owner epoch missing')
    for name in ('calibration_sha256','config_sha256'):
        value=packet[name]
        if value not in ('',None) and (type(value) is not str or len(value)!=64 or set(value)-set('0123456789abcdef')):
            raise ValueError('malformed file hash')
    target=clock(packet['diagnostic_target_ns']) if packet['diagnostic_target_ns'] is not None else None
    for name in ('target_ns','consumed_raw_imu_ns','local_instance_epoch'):
        if binding.get(name) is not None: clock(binding[name])
    if binding.get('target_ns') is not None and clock(binding['target_ns'])!=target: raise ValueError('diagnostic/emission target mismatch')
    if target is None and (packet['pre'] is not None or packet['post'] is not None): raise ValueError('phase target unavailable')
    if packet['binding_complete']:
        for name in ('target_ns','consumed_raw_imu_ns','local_instance_epoch'): clock(binding[name])
        if integer(binding['source_emission_revision'])!=0: raise ValueError('revision mismatch')
        integer(binding['reactor_handle'],2**32-1)
        for name in ('source_clock','clock_epoch','frame_epoch'):
            if type(binding[name]) is not str or not 1<=len(binding[name])<=256: raise ValueError('exact source scope required')
        for name in ('calibration_sha256','config_sha256'):
            value=packet[name]
            if type(value) is not str or len(value)!=64 or set(value)-set('0123456789abcdef'): raise ValueError('file hash binding missing')
        if not packet['image_processing_scope_known'] or type(packet['image_processing_identity']) is not str or not packet['image_processing_identity']:
            raise ValueError('unknown image processing scope cannot be complete')
        if type(packet['restart_key']) is not str or not packet['restart_key']: raise ValueError('restart identity required')
    if expected_binding is not None and binding!=expected_binding: raise ValueError('caller emission binding mismatch')
    if packet['norm_bin_upper_edges_px']!=list(EDGES): raise ValueError('fixed diagnostic bins changed')
    pre=check_phase(packet['pre'],target); post=check_phase(packet['post'],target)
    faults=integer(packet['callback_faults_before_seal']); drops=integer(packet['dropped_frames'])
    if packet['metadata_complete'] and (not packet['available'] or not packet['binding_complete'] or not pre or not post or faults or drops):
        raise ValueError('incomplete packet promoted')
    return packet


if __name__=='__main__':
    import argparse
    from pathlib import Path
    parser=argparse.ArgumentParser(description=__doc__); parser.add_argument('packet',type=Path)
    path=parser.parse_args().packet
    if path.stat().st_size>4*1024*1024: raise SystemExit('packet byte cap exceeded')
    result=decode(path.read_bytes())
    print(json.dumps({'available':result['available'],'metadata_complete':result['metadata_complete'],
        'native_qualified_position':result.get('native_qualified_position',False),'raw_coordinates_exposed':False}))
