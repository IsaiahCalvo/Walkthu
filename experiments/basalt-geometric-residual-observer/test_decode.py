"""Authored contract/fault controls, not backend/hardware evidence. Unrun source."""
import copy
import json
import math
import unittest
from decode import decode,EDGES,STATUSES,UNITS,PHASE_SCOPE,BIN_RULE


def moments(keys,huber=1):
    norms=[k['norm_px'] for k in keys if k['status']=='finite-residual']; bins=[0]*10
    total=0.; complete=True; overflow=0
    for n in norms:
        bins[next((i for i,e in enumerate(EDGES) if n<=e),9)]+=1
        square=n*n
        if not math.isfinite(square) or square>float.fromhex('0x1.fffffffffffffp+1023')-total:
            overflow+=1; complete=False
        elif complete: total+=square
    return {'finite_count':len(norms),'sse_px2':total if complete else None,
        'rmse_px':math.sqrt(total/len(norms)) if complete and norms else None,
        'maximum_norm_px':max(norms) if norms else None,'at_or_below_existing_huber_transition':sum(n<=huber for n in norms),
        'squared_error_overflows':overflow,'sse_complete':complete,'norm_bin_counts':bins}


def phase(keys):
    groups={'all':keys,'host_self':[k for k in keys if k['host_kind']==1],
        'older_host':[k for k in keys if k['host_kind']==2],'other_camera_same_time':[k for k in keys if k['host_kind']==3]}
    stats={name:moments(rows) for name,rows in groups.items()}
    stored=sum(k['stored_current'] for k in keys); valid=stats['all']['finite_count']
    return {'metadata_complete':all(v['sse_complete'] for v in stats.values()),'contract_valid':True,
        'helper_flags':0,'source_key_count_known':True,'source_keys':len(keys),'retained_keys':len(keys),'dropped_keys':0,
        'associated_among_retained':sum(k['associated'] for k in keys),'stored_current_among_retained':stored,
        'statuses':{s:sum(k['status']==s for k in keys) for s in STATUSES},**stats,
        'residual_available_for_every_stored_current':stored>0 and stored==valid,
        'valid_projection_fraction_of_stored_current':valid/stored if stored else None,
        'huber_transition_px':1,'observation_stddev_px':.5,'keys':keys}


def packet(keys=None):
    if keys is None:
        keys=[{'camera':0,'id':0,'status':'finite-residual','associated':True,'stored_current':True,
            'host_source_ns':'0','host_camera':0,'host_kind':2,'calibrated_width':100,'calibrated_height':100,
            'norm_px':5.,'squared_error_px2':25.}]
    p=phase(keys)
    return {'schema':'walkthu-current-observation-reprojection-v1','available':True,'diagnostic_target_ns':'100',
        'binding_complete':True,'metadata_complete':p['metadata_complete'],'binding':{'target_ns':'100','consumed_raw_imu_ns':'101',
            'local_instance_epoch':'1','source_emission_revision':0,'reactor_handle':1,
            'source_clock':'authored-ns','clock_epoch':'epoch','frame_epoch':'frame'},
        'diagnostic_owner_epoch':'1','calibration_sha256':'a'*64,'config_sha256':'b'*64,'restart_key':'restart',
        'image_processing_identity':'authored-100x100-identity','image_processing_scope_known':True,
        'binding_authority':'caller must verify actual files/scope; no physical calibration claim',
        'phase_scope':PHASE_SCOPE,'pre':copy.deepcopy(p),'post':copy.deepcopy(p),'callback_faults_before_seal':0,
        'dropped_frames':0,'norm_bin_upper_edges_px':list(EDGES),'norm_bin_rule':BIN_RULE,'units':UNITS,
        'geometric_inlier_verification':None,'visual_observability':None,'same_world_recovery_qualification':None,
        'physical_pose_covariance':None,'native_qualified_position':False,'qualification':'diagnostic-only'}


class DecodeControls(unittest.TestCase):
    def check(self,p): return decode(json.dumps(p),p['binding'])

    def test_id_zero_valid_five_pixel_error_squared_units(self):
        out=self.check(packet()); self.assertEqual(out['post']['keys'][0]['id'],0)
        self.assertEqual(out['post']['all']['sse_px2'],25); self.assertEqual(out['post']['all']['rmse_px'],5)
        self.assertIsNone(out['geometric_inlier_verification']); self.assertFalse(out['native_qualified_position'])

    def test_zero_denominator_has_null_not_zero_error_or_health(self):
        out=self.check(packet([])); self.assertIsNone(out['pre']['all']['rmse_px'])
        self.assertIsNone(out['pre']['valid_projection_fraction_of_stored_current'])
        self.assertFalse(out['pre']['residual_available_for_every_stored_current'])

    def test_projection_invalid_is_counted_without_invented_numeric_error(self):
        p=packet(); key=p['pre']['keys'][0]; key.update(status='invalid-projection',norm_px=None,squared_error_px2=None)
        p['pre']=phase([key]); out=self.check(p)
        self.assertEqual(out['pre']['statuses']['invalid-projection'],1)
        self.assertIsNone(out['pre']['all']['rmse_px'])

    def test_missing_stored_post_does_not_reattach_input_measurement(self):
        p=packet(); key=p['post']['keys'][0]
        key.update(status='stored-current-absent',stored_current=False,norm_px=None,squared_error_px2=None)
        p['post']=phase([key]); out=self.check(p)
        self.assertEqual(out['post']['stored_current_among_retained'],0)
        self.assertEqual(out['pre']['stored_current_among_retained'],1)

    def test_unknown_actual_emission_clock_remains_incomplete(self):
        p=packet(); p['binding']['consumed_raw_imu_ns']=None; p.update(binding_complete=False,metadata_complete=False)
        out=self.check(p); self.assertFalse(out['metadata_complete']); self.assertIsNone(out['binding']['consumed_raw_imu_ns'])

    def test_old_artifact_without_extension_is_explicitly_unavailable(self):
        self.assertFalse(decode(None)['available'])

    def test_overflow_is_null_and_incomplete_without_censoring_count(self):
        p=packet(); key=p['pre']['keys'][0]; key.update(norm_px=1e308,squared_error_px2=None)
        p['pre']=phase([key]); p['metadata_complete']=False
        out=self.check(p); self.assertEqual(out['pre']['all']['finite_count'],1)
        self.assertIsNone(out['pre']['all']['sse_px2']); self.assertFalse(out['pre']['metadata_complete'])

    def test_wrong_target_or_external_binding_rejected(self):
        p=packet(); p['binding']['target_ns']='101'
        with self.assertRaises(ValueError): self.check(p)
        p=packet()
        with self.assertRaises(ValueError): decode(json.dumps(p),dict(p['binding'],frame_epoch='old'))

    def test_boolean_revision_and_unsafe_float_clock_rejected(self):
        for name,value in [('source_emission_revision',False),('consumed_raw_imu_ns',100.)]:
            p=packet(); p['binding'][name]=value
            with self.assertRaises(ValueError): self.check(p)

    def test_duplicate_id_and_raw_coordinate_field_rejected(self):
        p=packet(); key=copy.deepcopy(p['pre']['keys'][0]); p['pre']=phase([key,key])
        with self.assertRaises(ValueError): self.check(p)
        p=packet(); p['post']['keys'][0]['pixel_xy']=[1,2]
        with self.assertRaises(ValueError): self.check(p)

    def test_wrong_sse_bins_status_denominator_and_units_rejected(self):
        for change in ('sum','bin','status','units'):
            p=packet()
            if change=='sum': p['pre']['all']['sse_px2']=24
            if change=='bin': p['pre']['all']['norm_bin_counts'][0]+=1
            if change=='status': p['post']['statuses']['unassociated']=1
            if change=='units': p['units']='metres'
            with self.assertRaises(ValueError): self.check(p)

    def test_dropped_keys_faults_and_missing_phase_cannot_promote(self):
        for change in ('keys','fault','post'):
            p=packet()
            if change=='keys': p['post'].update(source_keys=2,dropped_keys=1)
            if change=='fault': p['callback_faults_before_seal']=1
            if change=='post': p['post']=None
            with self.assertRaises(ValueError): self.check(p)

    def test_no_physical_inlier_covariance_or_native_promotion(self):
        for name in ('geometric_inlier_verification','visual_observability','same_world_recovery_qualification','physical_pose_covariance','native_qualified_position'):
            p=packet(); p[name]=True
            with self.assertRaises(ValueError): self.check(p)

    def test_duplicate_json_and_nan_input_rejected(self):
        with self.assertRaises(ValueError): decode('{"schema":"x","schema":"y"}')
        with self.assertRaises(ValueError): decode('{"x":NaN}')

    def test_unknown_source_count_is_null_not_empty_success(self):
        p=packet([])
        for name in ('pre','post'):
            p[name].update(metadata_complete=False,contract_valid=False,helper_flags=4,
                source_key_count_known=False,source_keys=None,dropped_keys=None)
        p['metadata_complete']=False
        out=self.check(p); self.assertIsNone(out['post']['source_keys']); self.assertFalse(out['metadata_complete'])


if __name__=='__main__': unittest.main()
