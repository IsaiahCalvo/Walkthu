"""Authored boundary controls, not new public-output selection or hardware truth."""
import copy
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from test_decode import packet,phase
from qualifier import Qualifier,SupportedQualifier,verified_context


def example(target=100,sequence=0,ids=range(8),pre=.5,post=.5,host='0',stereo=False):
    keys=[]
    for camera in range(2 if stereo else 1):
        for ident in ids:
            key=packet()['pre']['keys'][0]
            key.update(camera=camera,id=ident,host_source_ns=host,norm_px=pre,squared_error_px2=pre*pre);keys.append(key)
    p=packet(keys);p['diagnostic_target_ns']=str(target);p['binding'].update(target_ns=str(target),consumed_raw_imu_ns=str(target+1))
    postkeys=copy.deepcopy(keys)
    for key in postkeys:key.update(norm_px=post,squared_error_px2=post*post)
    p['post']=phase(postkeys)
    context={**{name:p[name] for name in ('calibration_sha256','config_sha256','image_processing_identity','restart_key','diagnostic_owner_epoch')},
        **{name:p['binding'][name] for name in ('source_clock','clock_epoch','frame_epoch','local_instance_epoch','reactor_handle')},
        'owner_token':'independently-owned-engine-A','artifact_sha256':'c'*64,'camera_resolutions':[[100,100] for _ in range(2 if stereo else 1)]}
    current={**{name:context[name] for name in ('owner_token','source_clock','clock_epoch','frame_epoch')},'target_ns':str(target),'capture_id':'capture-'+str(sequence),
        'capture_sequence':sequence,'consumed_raw_imu_ns':str(target+1),'camera_keys':[[*ids] for _ in range(2 if stereo else 1)]}
    emission={**{name:current[name] for name in ('target_ns','capture_id','source_clock','clock_epoch','frame_epoch')},'consumed_imu_ns':str(target+1),'finite':True,'native_qualified_position':False}
    return p,context,current,emission


def evaluate(qualifier,p,current,emission):return qualifier.evaluate(json.dumps(p) if p is not None else None,emission,current)


class QualifierControls(unittest.TestCase):
    def test_default_disabled_does_not_read_untrusted_payload(self):
        class Bad:
            def __str__(self):raise AssertionError('must not read')
        self.assertEqual(Qualifier().evaluate(Bad(),Bad(),Bad())['status'],'disabled')
    def test_strict_boundary_inclusive_and_id_zero(self):
        p,c,i,e=example(pre=1,post=1);out=evaluate(Qualifier(c,opt_in=True),p,i,e)
        self.assertEqual(out['status'],'compatible');self.assertFalse(out['native_qualified_position']);self.assertIsNone(out['statistical_inlier_verification'])
    def test_strict_above_region_is_not_statistical_inlier_claim(self):
        p,c,i,e=example(post=1.0001);out=evaluate(Qualifier(c,opt_in=True),p,i,e);self.assertEqual(out['status'],'incompatible');self.assertIsNone(out['physical_accuracy'])
    def test_absent_observer_unknown(self):
        _,c,i,e=example();self.assertEqual(evaluate(Qualifier(c,opt_in=True),None,i,e)['status'],'unknown')
    def test_missing_current_or_emission_unknown(self):
        p,c,i,e=example();q=Qualifier(c,opt_in=True);self.assertEqual(q.evaluate(json.dumps(p),None,i)['status'],'unknown')
    def test_missing_model_binding_unknown(self):
        p,c,i,e=example();p.update(config_sha256=None,binding_complete=False,metadata_complete=False)
        self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'unknown')
    def test_contradictory_config_failed(self):
        p,c,i,e=example();p['config_sha256']='d'*64;self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_missing_phase_unknown(self):
        p,c,i,e=example();p.update(post=None,metadata_complete=False);self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'unknown')
    def test_empty_source_unknown_not_zero_error_success(self):
        p,c,i,e=example(ids=[]);self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'unknown')
    def test_host_self_zero_is_not_temporal_evidence(self):
        p,c,i,e=example()
        for name in ('pre','post'):
            keys=p[name]['keys']
            for key in keys:key.update(host_kind=1,host_source_ns='100',norm_px=0,squared_error_px2=0)
            p[name]=phase(keys)
        self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'unknown')
    def test_wrong_external_owner_failed_before_packet(self):
        p,c,i,e=example();q=Qualifier(c,opt_in=True);i['owner_token']='old-owner';self.assertEqual(evaluate(q,p,i,e)['status'],'failed')
        i['owner_token']=c['owner_token'];self.assertEqual(evaluate(q,p,i,e)['status'],'compatible')
    def test_owner_value_getter_not_evaluated(self):
        class Bad:
            def __eq__(self,_):raise AssertionError('untrusted equality invoked')
        p,c,i,e=example();i['owner_token']=Bad();self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_source_clock_mismatch_failed(self):
        p,c,i,e=example();p['binding']['clock_epoch']='wrong';self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_capture_mismatch_failed(self):
        p,c,i,e=example();e['capture_id']='older';self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_wrong_consumed_raw_clock_failed(self):
        p,c,i,e=example();p['binding']['consumed_raw_imu_ns']='102';self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_bool_capture_sequence_failed(self):
        p,c,i,e=example();i['capture_sequence']=False;self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_reused_graph_target_cannot_be_relabelled_by_current(self):
        p,c,_,_=example();_,_,i,e=example(target=200,sequence=1);self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_phase_count_corruption_failed(self):
        p,c,i,e=example();p['post']['stored_current_among_retained']+=1;self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_wrong_current_raw_keyset_failed(self):
        p,c,i,e=example();i['camera_keys'][0][-1]=99;self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_wrong_pixel_dimension_model_binding_failed(self):
        p,c,i,e=example();c['camera_resolutions'][0]=[200,100];self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_no_unsupported_model_adaptation(self):
        p,c,i,e=example();p['pre']['huber_transition_px']=2;self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_exact_large_source_ns_not_float_conversion(self):
        p,c,i,e=example(target=9007199254740993);out=evaluate(Qualifier(c,opt_in=True),p,i,e);self.assertEqual(out['target_ns'],'9007199254740993');self.assertTrue(out['model_compatibility_eligible'])
    def test_oversize_packet_refused_before_hashing(self):
        _,c,i,e=example();self.assertEqual(Qualifier(c,opt_in=True).evaluate('x'*(4*1024*1024+1),e,i)['status'],'failed')
    def test_physical_authority_promotion_failed(self):
        p,c,i,e=example();p['native_qualified_position']=True;self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'failed')
    def test_projection_invalid_known_incompatible_strict(self):
        p,c,i,e=example();keys=p['post']['keys'];keys[0].update(status='invalid-projection',norm_px=None,squared_error_px2=None);p['post']=phase(keys)
        self.assertEqual(evaluate(Qualifier(c,opt_in=True),p,i,e)['status'],'incompatible')
    def test_retired_owner_cannot_return_compatible(self):
        p,c,i,e=example();q=Qualifier(c,opt_in=True);q.close();self.assertEqual(evaluate(q,p,i,e)['status'],'failed')
    def test_changed_duplicate_failed_immutable_previous_result(self):
        p,c,i,e=example();q=Qualifier(c,opt_in=True);old=evaluate(q,p,i,e);new=copy.deepcopy(p);new['post']=phase(example(post=.6)[0]['post']['keys'])
        self.assertEqual(evaluate(q,new,i,e)['status'],'failed');self.assertTrue(old['model_compatibility_eligible'])
    def test_identical_duplicate_idempotent_owned_result(self):
        p,c,i,e=example();q=Qualifier(c,opt_in=True);a=evaluate(q,p,i,e);a['status']='tampered';self.assertEqual(evaluate(q,p,i,e)['status'],'compatible')
    def test_nonincreasing_capture_sequence_failed(self):
        p,c,i,e=example();q=Qualifier(c,opt_in=True);evaluate(q,p,i,e);p,_,i,e=example(target=200,sequence=0);self.assertEqual(evaluate(q,p,i,e)['status'],'failed')
    def test_loss_after_compatibility_cannot_be_cleared_in_owner(self):
        p,c,i,e=example();q=Qualifier(c,opt_in=True);evaluate(q,p,i,e)
        p,_,i,e=example(target=200,sequence=1,post=5);self.assertTrue(evaluate(q,p,i,e)['model_lost_for_owner'])
        p,_,i,e=example(target=300,sequence=2);self.assertFalse(evaluate(q,p,i,e)['model_compatibility_eligible'])
    def test_startup_bad_prediction_is_not_permanent_loss(self):
        p,c,i,e=example(post=5);q=Qualifier(c,opt_in=True);self.assertFalse(evaluate(q,p,i,e)['model_lost_for_owner'])
        p,_,i,e=example(target=200,sequence=1);self.assertTrue(evaluate(q,p,i,e)['model_compatibility_eligible'])
    def test_real_cpp_authored_five_pixel_packet_rejected_without_new_math(self):
        path=Path('/workspace/scratch/basalt-geometric-residual-observer-external/finite-residual-label-controls/authored-packet.json')
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),'d49e76dfcf9f6c3f47d752824def0f2029724c1a323bd3e3756847b60f417a55')
        p=json.loads(path.read_bytes());_,c,i,e=example(ids=[0]);c['diagnostic_owner_epoch']='2'
        out=Qualifier(c,opt_in=True).evaluate(path.read_bytes(),e,i);self.assertEqual(out['status'],'incompatible');self.assertFalse(out['native_qualified_position'])


class UsableSupportControls(unittest.TestCase):
    def sequence(self,**kwargs):
        first=example(**kwargs);q=SupportedQualifier(first[1],opt_in=True);out=[]
        for n in range(4):
            p,_,i,e=example(target=100+n*100,sequence=n,**kwargs);out.append(evaluate(q,p,i,e))
        return out
    def test_three_transitions_need_four_real_emissions(self):
        out=self.sequence();self.assertEqual([v['status'] for v in out],['unknown','unknown','unknown','compatible'])
    def test_large_PRE_error_can_be_corrected_no_upper_gate(self):
        out=self.sequence(pre=5,post=.5);self.assertEqual(out[-1]['status'],'compatible');self.assertFalse(out[-1]['coverage']['support']['PRE_norms_upper_gated'])
    def test_one_downweighted_outlier_does_not_remove_eight_good_hosts(self):
        _,c,_,_=example(ids=range(9));q=SupportedQualifier(c,opt_in=True)
        for n in range(4):
            p,_,i,e=example(target=100+n*100,sequence=n,ids=range(9));keys=p['post']['keys'];keys[-1].update(norm_px=5,squared_error_px2=25);p['post']=phase(keys);out=evaluate(q,p,i,e)
        self.assertEqual(out['status'],'compatible');self.assertEqual(out['coverage']['support']['continuous_unique_landmark_host_identities'],8)
    def test_stereo_four_landmarks_are_not_eight(self):
        self.assertEqual(self.sequence(ids=range(4),stereo=True)[-1]['status'],'incompatible')
    def test_eight_landmarks_two_views_qualify_without_double_count(self):
        out=self.sequence(stereo=True)[-1];self.assertEqual(out['status'],'compatible');self.assertEqual(out['coverage']['support']['continuous_unique_landmark_host_identities'],8)
    def test_pairwise_overlap_cannot_accumulate_disjoint_global_lineage(self):
        _,c,_,_=example();q=SupportedQualifier(c,opt_in=True)
        for n,ids in enumerate((range(0,12),range(4,16),range(8,20),range(12,24))):
            p,_,i,e=example(target=100+n*100,sequence=n,ids=ids);out=evaluate(q,p,i,e)
        self.assertFalse(out['model_compatibility_eligible']);self.assertLess(out['coverage']['support']['continuous_unique_landmark_host_identities'],8)
    def test_recycled_ids_with_different_hosts_not_continuity(self):
        _,c,_,_=example();q=SupportedQualifier(c,opt_in=True)
        for n in range(4):
            p,_,i,e=example(target=100+n*100,sequence=n,host=str(n));out=evaluate(q,p,i,e)
        self.assertFalse(out['model_compatibility_eligible'])
    def test_duplicates_do_not_mature_temporal_window(self):
        p,c,i,e=example();q=SupportedQualifier(c,opt_in=True)
        for _ in range(6):out=evaluate(q,p,i,e)
        self.assertEqual(out['coverage']['support']['complete_emissions_in_window'],1);self.assertFalse(out['model_compatibility_eligible'])
    def test_missing_emission_cannot_bridge_lineage(self):
        p,c,i,e=example();q=SupportedQualifier(c,opt_in=True);evaluate(q,p,i,e)
        _,_,i,e=example(target=200,sequence=1);evaluate(q,None,i,e)
        for n in range(2,5):
            p,_,i,e=example(target=100+n*100,sequence=n);out=evaluate(q,p,i,e)
        self.assertFalse(out['model_compatibility_eligible']);self.assertEqual(out['coverage']['support']['complete_emissions_in_window'],3)
    def test_mature_support_loss_stays_lost_after_future_good_keys(self):
        _,c,_,_=example();q=SupportedQualifier(c,opt_in=True)
        for n in range(4):
            p,_,i,e=example(target=100+n*100,sequence=n);evaluate(q,p,i,e)
        p,_,i,e=example(target=500,sequence=4,post=5);out=evaluate(q,p,i,e);self.assertTrue(out['model_lost_for_owner'])
        for n in range(5,10):
            p,_,i,e=example(target=100+n*100,sequence=n);out=evaluate(q,p,i,e)
        self.assertFalse(out['model_compatibility_eligible']);self.assertTrue(out['requires_unchanged_existing_provider_eligibility'])


class FileContextControls(unittest.TestCase):
    def fixture(self,path):
        p,c,_,_=example();module=path/'reactor.wasm';module.write_bytes(b'\0asm\1\0\0\0')
        calibration=path/'calibration.json';calibration.write_text(json.dumps({'value0':{'resolution':[[100,100]],'T_mocap_world':'not consumed'}}))
        config=path/'config.json';config.write_text(json.dumps({'value0':{'config.vio_linearization_type':'ABS_QR','config.vio_obs_std_dev':.5,'config.vio_obs_huber_thresh':1,'config.vio_outlier_threshold':99}}))
        sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
        receipt={'status':'passed','compiled_artifacts_complete':True,'runtime_context':{'calibration':{'sha256':sha(calibration)},'config':{'sha256':sha(config)},'image_processing_identity':c['image_processing_identity']},'artifacts':{'reactor.wasm':{'path':str(module),'sha256':sha(module)}}}
        r=path/'receipt.json';r.write_text(json.dumps(receipt));owner={k:v for k,v in c.items() if k not in ('artifact_sha256','calibration_sha256','config_sha256','image_processing_identity','camera_resolutions')}
        return [r,sha(r),'reactor.wasm',sha(module),calibration,config,c['image_processing_identity'],owner],module
    def test_authored_byte_bound_context_ignores_inactive_outlier_field(self):
        with tempfile.TemporaryDirectory() as folder:
            args,_=self.fixture(Path(folder));context=verified_context(*args);self.assertEqual(context['camera_resolutions'],[[100,100]])
    def test_current_runtime_byte_change_cannot_reuse_receipt(self):
        with tempfile.TemporaryDirectory() as folder:
            args,module=self.fixture(Path(folder));module.write_bytes(b'changed')
            with self.assertRaises(ValueError):verified_context(*args)
    def test_current_calibration_change_cannot_reuse_compiled_context(self):
        with tempfile.TemporaryDirectory() as folder:
            args,_=self.fixture(Path(folder));args[4].write_text('{}')
            with self.assertRaises(ValueError):verified_context(*args)
    def test_wrong_processing_identity_not_relabelled(self):
        with tempfile.TemporaryDirectory() as folder:
            args,_=self.fixture(Path(folder));args[6]='other-resize-or-clock'
            with self.assertRaises(ValueError):verified_context(*args)


if __name__=='__main__':unittest.main()
