"""MIT. Opt-in, causal older-host reprojection compatibility; no physical authority."""
import copy
import hashlib
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from decode import decode,clock,integer
from verify_runtime_context import check

VERSION='older-host-full-huber-pre-post-v1'
HUBER_PX=1.0
SIGMA_PX=0.5
CONTEXT_FIELDS={'owner_token','artifact_sha256','calibration_sha256','config_sha256','image_processing_identity',
    'source_clock','clock_epoch','frame_epoch','local_instance_epoch','diagnostic_owner_epoch','reactor_handle','restart_key','camera_resolutions'}
CURRENT_FIELDS={'owner_token','target_ns','capture_id','capture_sequence','consumed_raw_imu_ns','source_clock','clock_epoch','frame_epoch','camera_keys'}


def text(value):
    if type(value) is not str or not 1<=len(value)<=256:raise ValueError('bounded exact text required')
    return value


def digest(value):
    if type(value) is not str or len(value)!=64 or set(value)-set('0123456789abcdef'):raise ValueError('exact lowercase SHA256 required')
    return value


def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
    return h.hexdigest()


def verified_context(receipt_path,expected_receipt_sha256,artifact_name,expected_artifact_sha256,
                     calibration_path,config_path,processing,owner):
    """Verify actual software input files, never hardware K or sensor origins.

    `owner` is from the independently owned real transport/engine lifecycle,
    not copied from an arbitrary diagnostic packet. No observer packet alone
    authenticates hardware, the caller, or a forged engine receipt.
    """
    path=Path(receipt_path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size>4*1024*1024:raise ValueError('bounded actual build receipt required')
    raw=path.read_bytes();check(raw,digest(expected_receipt_sha256),calibration_path,config_path,processing)
    receipt=json.loads(raw)
    if artifact_name not in ('support-native','reactor.wasm'):raise ValueError('explicit actual runtime kind required')
    artifact=receipt['artifacts'][artifact_name];p=Path(artifact['path'])
    if p.is_symlink() or not p.is_file() or not 0<p.stat().st_size<64*1024*1024 or artifact['sha256']!=digest(expected_artifact_sha256) or sha(p)!=artifact['sha256']:
        raise ValueError('actual runtime bytes differ')
    # Only these model/dimension fields are consumed; mocap/reference entries
    # sometimes present in a calibration file are never labels or inputs here.
    config=json.loads(Path(config_path).read_bytes())['value0']
    if (config.get('config.vio_linearization_type')!='ABS_QR' or
        type(config.get('config.vio_obs_std_dev')) not in (int,float) or config['config.vio_obs_std_dev']!=SIGMA_PX or
        type(config.get('config.vio_obs_huber_thresh')) not in (int,float) or config['config.vio_obs_huber_thresh']!=HUBER_PX):
        raise ValueError('unsupported declared model policy; no threshold adaptation')
    resolution=json.loads(Path(calibration_path).read_bytes())['value0']['resolution']
    if type(owner) is not dict:raise ValueError('independently owned lifecycle required')
    context={**owner,'artifact_sha256':artifact['sha256'],
        'calibration_sha256':receipt['runtime_context']['calibration']['sha256'],
        'config_sha256':receipt['runtime_context']['config']['sha256'],
        'image_processing_identity':processing,'camera_resolutions':resolution}
    validate_context(context)
    return context


def validate_context(context):
    if type(context) is not dict or set(context)!=CONTEXT_FIELDS:raise ValueError('exact independent runtime context required')
    for name in ('artifact_sha256','calibration_sha256','config_sha256'):digest(context[name])
    for name in ('owner_token','image_processing_identity','source_clock','clock_epoch','frame_epoch','restart_key'):text(context[name])
    for name in ('local_instance_epoch','diagnostic_owner_epoch'):
        if clock(context[name])==0:raise ValueError('actual registered instance epoch required')
    if integer(context['reactor_handle'],2**32-1)==0:raise ValueError('registered nonzero reactor handle required')
    resolutions=context['camera_resolutions']
    if type(resolutions) is not list or not 1<=len(resolutions)<=8:raise ValueError('bounded actual calibration cameras required')
    for value in resolutions:
        if type(value) is not list or len(value)!=2 or any(type(n) is not int or not 0<n<=65536 for n in value):raise ValueError('exact calibrated dimensions required')


class Qualifier:
    """One actual engine owner. Production defaults remain unchanged.

    Eligibility is only under the named *subset* model assumption. Combine it
    with the unchanged transport/support policy; it is no physical pose flag.
    New/unassociated and host-self observations are explicitly unverified.
    """
    def __init__(self,context=None,*,opt_in=False):
        if type(opt_in) is not bool:raise ValueError('explicit opt-in boolean required')
        self.enabled=opt_in;self.closed=False;self.failed=False;self.ever=False;self.lost=False
        self.last_target=None;self.last_sequence=None;self.last_fingerprint=None;self.last_result=None
        if opt_in:validate_context(context)
        self.context=copy.deepcopy(context) if opt_in else None

    def close(self):self.closed=True

    def result(self,status,reason,target=None,coverage=None):
        return {'schema':'walkthu-older-host-model-compatibility-v1','policy_version':VERSION,'status':status,'reason':reason,
            'target_ns':target,'model_compatibility_eligible':status=='compatible','model_lost_for_owner':self.lost,
            'scope':'evaluated stored older-host subset in each active camera; remaining current keys unverified',
            'coverage':coverage,'raw_huber_transition_px':HUBER_PX,'observation_stddev_px':SIGMA_PX,
            'statistical_inlier_verification':None,'physical_pose_covariance':None,'visual_observability':None,
            'physical_accuracy':None,'same_world_recovery_qualification':None,'native_qualified_position':False,
            'default_policy_changed':False,'qualification':'explicit-model-assumption-only'}

    def evaluate(self,raw_packet,emission,current):
        if not self.enabled:return self.result('disabled','explicit-opt-in-required')
        if self.closed:return self.result('failed','retired-engine-owner')
        if self.failed:return self.result('failed','prior-owner-contract-failure')
        if current is None or emission is None:return self.result('unknown','current-capture-or-emission-unavailable')
        target=None
        try:
            if type(current) is not dict or set(current)!=CURRENT_FIELDS or type(emission) is not dict:raise ValueError('exact independently admitted current capture required')
            context=self.context
            text(current['owner_token'])
            # An explicitly obsolete caller cannot poison the current owner.
            # A mismatching packet from the current caller is still terminal.
            if current['owner_token']!=context['owner_token']:return self.result('failed','stale-external-owner-ignored')
            target=text(current['target_ns']);ns=clock(target);consumed=clock(current['consumed_raw_imu_ns'])
            if consumed<=ns:raise ValueError('actual strict later raw lookahead required')
            text(current['capture_id']);sequence=integer(current['capture_sequence'],2**53-1)
            for name in ('source_clock','clock_epoch','frame_epoch'):
                text(current[name]);text(emission.get(name))
                if current[name]!=context[name] or emission.get(name)!=context[name]:raise ValueError('current-source-clock/frame-scope')
            for name in ('target_ns','capture_id','consumed_imu_ns'):text(emission.get(name))
            for name,expected in (('target_ns',target),('capture_id',current['capture_id']),('consumed_imu_ns',current['consumed_raw_imu_ns'])):
                if emission.get(name)!=expected:raise ValueError('actual-emission/current-capture-clock-identity')
            if emission.get('native_qualified_position') is not False or type(emission.get('finite')) is not bool:raise ValueError('existing explicit diagnostic authority required')
            cameras=current['camera_keys']
            if type(cameras) is not list or not 1<=len(cameras)<=len(context['camera_resolutions']):raise ValueError('actual current camera arrays required')
            expected_keys=set();active=set()
            for camera,ids in enumerate(cameras):
                if type(ids) is not list or len(ids)>512:raise ValueError('bounded current camera keyset')
                if ids:active.add(camera)
                for ident in ids:
                    integer(ident,2**31-1);key=(camera,ident)
                    if key in expected_keys:raise ValueError('duplicate current observation key')
                    expected_keys.add(key)
            if len(expected_keys)>4096:raise ValueError('current source key cap')
            if raw_packet is not None and type(raw_packet) not in (bytes,str):raise ValueError('serialized packet only; arbitrary getters refused')
            if raw_packet is not None and len(raw_packet)>4*1024*1024:raise ValueError('packet byte cap before fingerprint')
            fingerprint=hashlib.sha256((json.dumps(current,sort_keys=True)+str(raw_packet)).encode()).hexdigest()
            if self.last_target is not None:
                if ns==self.last_target:
                    if fingerprint!=self.last_fingerprint:raise ValueError('changed duplicate emission/current capture')
                    return copy.deepcopy(self.last_result)
                if ns<self.last_target or sequence<=self.last_sequence:raise ValueError('retrograde/reused-capture-sequence')
            expected_binding={name:context[name] for name in ('source_clock','clock_epoch','frame_epoch','local_instance_epoch','reactor_handle')}
            expected_binding.update(target_ns=target,consumed_raw_imu_ns=current['consumed_raw_imu_ns'],source_emission_revision=0)
            packet=decode(raw_packet)
            status='unknown';reason='missing-observer-extension';coverage=None
            if raw_packet is not None:
                missing=False
                if packet['diagnostic_target_ns'] is not None and packet['diagnostic_target_ns']!=target:raise ValueError('reused/stale-diagnostic-target')
                for name,expected in expected_binding.items():
                    actual=packet['binding'][name]
                    if actual is None:missing=True
                    elif actual!=expected:raise ValueError('actual-emission/packet-binding')
                for name in ('calibration_sha256','config_sha256','image_processing_identity','restart_key','diagnostic_owner_epoch'):
                    actual=packet.get(name)
                    if actual in ('',None) or (name=='diagnostic_owner_epoch' and actual=='0' and not packet['available']):missing=True
                    elif actual!=context[name]:raise ValueError('actual-model/registered-owner-binding')
                if missing:reason='missing-model/owner-binding'
                else:status,reason,coverage=self._classify(packet,expected_keys,active)
            if not emission['finite']:
                status,reason='incompatible','existing-state-nonfinite'
            if status=='incompatible' and self.ever:self.lost=True
            if self.lost:status,reason='incompatible','prior-model-incompatibility-for-owner'
            if status=='compatible':self.ever=True
            result=self.result(status,reason,target,coverage)
            self.last_target=ns;self.last_sequence=sequence;self.last_fingerprint=fingerprint;self.last_result=copy.deepcopy(result)
            return result
        except (ValueError,TypeError,KeyError,OverflowError,RecursionError) as error:
            self.failed=True
            return self.result('failed','contract-invalid:'+str(error),target)

    def _evidence(self,packet,expected_keys,active):
        if not packet['available'] or not packet['binding_complete'] or not packet['metadata_complete']:
            return None,'incomplete-observer-evidence',None
        phases={};counts={}
        for name in ('pre','post'):
            phase=packet[name]
            if phase is None or not phase['metadata_complete'] or not phase['contract_valid']:
                return None,'missing-or-incomplete-phase',None
            if phase['huber_transition_px']!=HUBER_PX or phase['observation_stddev_px']!=SIGMA_PX:raise ValueError('source model policy differs; no retuning')
            actual={(k['camera'],k['id']) for k in phase['keys']}
            if actual!=expected_keys or phase['source_keys']!=len(expected_keys) or phase['dropped_keys'] or phase['retained_keys']!=len(expected_keys):raise ValueError('current key/count/phase accounting')
            older={};unverified=0
            for key in phase['keys']:
                if key['host_kind']!=2 or not key['associated'] or not key['stored_current']:
                    unverified+=1;continue
                identity=(key['camera'],key['id']);older[identity]=key
                if key['status']!='invalid-calibration' and [key['calibrated_width'],key['calibrated_height']]!=self.context['camera_resolutions'][key['camera']]:raise ValueError('current calibrated-image dimension binding')
            phases[name]=older;counts[name]={'source_keys':len(expected_keys),'evaluated_older_host_keys':len(older),'unverified_other_keys':unverified,
                'active_cameras':len(active),'cameras_with_older_host_evidence':len({camera for camera,_ in older})}
        return phases,None,counts

    def _classify(self,packet,expected_keys,active):
        phases,reason,coverage=self._evidence(packet,expected_keys,active)
        if phases is None:return 'unknown',reason,coverage
        if not active or any(not phases[p] or {camera for camera,_ in phases[p]}!=active for p in phases):
            return 'unknown','no-older-host-evidence-in-each-active-camera',coverage
        if set(phases['pre'])!=set(phases['post']):return 'unknown','stored-older-host-evidence-changed-across-phases',coverage
        for older in phases.values():
            for key in older.values():
                if key['status'] in ('invalid-projection','nonfinite-residual','nonfinite-state'):
                    return 'incompatible','known-model-domain-or-nonfinite-residual',coverage
                if key['status']!='finite-residual':return 'unknown','older-host-residual-unavailable',coverage
                if key['norm_px']>HUBER_PX:return 'incompatible','outside-source-full-huber-weight-region',coverage
        return 'compatible','all-evaluated-older-host-keys-full-weight-in-both-phases',coverage


class SupportedQualifier(Qualifier):
    """POST-compatible subset; eight host identities across four emissions.

    This adds one necessary factor to the unchanged real provider. It does not
    replace its30/30/.05, solver, clock or graph checks, nor authorize a pose.
    The stricter all-PRE/POST variant remains a separate diagnostic comparator.
    """
    def __init__(self,context=None,*,opt_in=False):
        super().__init__(context,opt_in=opt_in);self.history=[]

    def result(self,*args,**kwargs):
        value=super().result(*args,**kwargs)
        value['policy_version']='post-full-huber-8-host-3-transitions-v1'
        value['requires_unchanged_existing_provider_eligibility']=True
        value['scope']='POST-compatible older-host subset with8 unique mature landmark-host identities across4 emissions; PRE errors retained without upper gate'
        return value

    def evaluate(self,raw_packet,emission,current):
        previous=self.last_target
        result=super().evaluate(raw_packet,emission,current)
        if self.last_target!=previous and result['status']=='unknown' and result['reason']!='warming-model-support-lineage':self.history=[]
        if result['status']=='failed':self.history=[]
        return result

    def _classify(self,packet,expected_keys,active):
        phases,reason,coverage=self._evidence(packet,expected_keys,active)
        if phases is None:return 'unknown',reason,coverage
        if not active or any({camera for camera,_ in phases[p]}!=active for p in phases):
            return 'unknown','no-older-host-evidence-in-each-active-camera',coverage
        if set(phases['pre'])!=set(phases['post']):return 'unknown','stored-older-host-evidence-changed-across-phases',coverage
        compatible=set();excluded=0
        for identity,post in phases['post'].items():
            pre=phases['pre'][identity]
            if (pre['host_source_ns'],pre['host_camera'])!=(post['host_source_ns'],post['host_camera']):
                raise ValueError('host-lineage-changed-inside-target')
            if pre['status']!='finite-residual' or post['status']!='finite-residual':
                return 'unknown','nonfinite-or-unavailable-older-host-accounting',coverage
            if post['norm_px']<=HUBER_PX:
                compatible.add((post['camera'],post['id'],post['host_source_ns'],post['host_camera']))
            else:excluded+=1
        # Four complete emissions, including the first, supply three actual
        # transitions. Pairwise-overlap union cannot manufacture continuity.
        self.history.append(compatible);self.history=self.history[-4:]
        chain=set.intersection(*self.history) if self.history else set()
        unique={(ident,host,host_camera) for _camera,ident,host,host_camera in chain}
        coverage['support']={'post_compatible_observation_keys':len(compatible),'post_outside_region_keys':excluded,
            'complete_emissions_in_window':len(self.history),'supported_transitions':max(0,len(self.history)-1),
            'continuous_unique_landmark_host_identities':len(unique),'minimum_identities':8,'required_transitions':3,
            'PRE_norms_upper_gated':False,'stereo_duplicate_landmarks_counted_once':True}
        if len(unique)<8:return 'incompatible','insufficient-post-compatible-host-lineage',coverage
        if len(self.history)<4:return 'unknown','warming-model-support-lineage',coverage
        return 'compatible','post-compatible8-host-identities-through3-transitions',coverage
