"""MIT. Authored synthetic controls; no public poses/reference opened."""
import copy
import math
import unittest
import score

PINS = {'provided-calibration.json':{'sha256':'cal'}, 'provided-config.json':{'sha256':'cfg'}}
BASE = 1000000000000000000

def finish(category):
    if category == 'not-attempted': return None
    return {'converged':category=='converged','terminated':category in ('converged','max-damping'), 'iterations':16 if category=='budget-exhausted' else 2,'rejected_iterations':1,
        'source_reason':score.MAX_DAMPING if category=='max-damping' else '', 'reason_bytes':len(score.MAX_DAMPING) if category=='max-damping' else 0, 'reason_truncated':False}

def fixture():
    rows=[]
    for i in range(601):
        target=BASE+i*50_000_000; consumed=target+1_000_000; category='not-attempted' if i<2 else 'max-damping' if i==3 else 'converged'
        state='waiting' if i<2 else 'conditional' if i==2 else 'lost'
        d={'target_ns':str(target),'consumed_imu_ns':str(consumed),'emission_steady_ns':str(target+2_000_000),'receipt_steady_ns':str(target+3_000_000),'maximum_consumed_imu_gap_ns':'5000000','revision':0,'capture_id':'room1-cam0-'+str(i),
            'source_clock':'TUMVI-author-common-nanoseconds','clock_epoch':'room1-author-export-1','frame_epoch':'basalt-frontend-comparison-world-tracking240','frame':'Basalt-local-world-from-IMU-body-T_world_imu','units':'m','native_qualified_position':False,'finite':True,'position':[i*.1,0,0],'quaternion_wxyz':[1,0,0,0]}
        packet={'abi_version':1,'available':True,'metadata_complete':True,'native_qualified_position':False,'invalid_event':False,'source_emission_revision':0,'duplicate_events':0,'dropped_events':0,'linearization_order_failures':0,'callback_faults_before_emit':0,'invalid_raw_clock_events':0,'dropped_frames':0,
            **{k:d[k] for k in ('source_clock','clock_epoch','frame_epoch','target_ns')},'consumed_raw_imu_ns':str(consumed),'maximum_consumed_raw_gap_ns':'5000000','emission_steady_ns':str(target+2_000_001),'unavailable_clock_fields':[],'reactor_handle':1,'local_instance_epoch':'1',
            'optimizer_begin':{'attempted':category!='not-attempted','active_states':3},'optimizer_finish':finish(category)}
        d['source_support_observer']=packet
        c=None
        if state=='conditional':
            c={'artifactSha256':score.ARTIFACT,'lineagePolicy':'rolling-four-mature-sets-v1','qualification':'conditional','nativeQualified':False,'targetNs':str(target),'consumedImuNs':str(consumed),'emissionSteadyNs':d['emission_steady_ns'],'receiptSteadyNs':d['receipt_steady_ns'],'captureId':d['capture_id'],
                'sourceClock':d['source_clock'],'clockEpoch':d['clock_epoch'],'frameEpoch':d['frame_epoch'],'worldEpoch':'basalt-frontend-first-origin-tracking240','reactorHandle':1,'observerInstanceEpoch':'1','profileId':'provided-room1-tracking240-native-floor-nearest-center-full512square-div256','profileRestartKey':'provided-calib:cal:config:cfg','xM':i*.1,'yM':0,'upM':0,'quaternionWxyz':[1,0,0,0],
                **{k:None for k in ('physicalUp','reportedErrorM','walkingHeading','physicalFloor','geometricInlierVerification','visualObservability','sameWorldRecoveryQualified')}}
        rows.append({'input':{'source_ns':str(target),'source_camera_index':i,'available_source_ns':str(consumed), 'imu':[{'source_ns':str(target-44_000_000+j*5_000_000),'source_csv_ordinal':i*10+j,'accel_unit':'m/s2','gyro_unit':'rad/s','source_vector_frame':'TUMVI-author-corrected-IMU-coordinate-frame','accel':[0,0,0],'gyro':[0,0,0]} for j in range(10)]},'output':d,'provider':{'state':state,'candidate':c,'reason':'authored','nativeQualified':False,'physicalAccuracy':None}})
    rule={'anchor_index':2,'expected_first_loss_index':3,'expected_provider_states':{'waiting':2,'conditional':1,'lost':598},'expected_solver_categories':{'not-attempted':2,'converged':598,'max-damping':1}}
    return rows,rule

def parsed():
    rows,rule=fixture();return score.parse_rows(rows,'tracking240',rule,PINS)

def truth(records):
    return [{'t_ns':r['t_ns'],'position':(r['index']*.1,0,0),'quaternion':(1,0,0,0)} for r in records]

class Controls(unittest.TestCase):
    def test_all601_and_full_suffix_lost_converged_denominators(self):
        records=parsed();out,_=score.assess(records,truth(records),2)
        self.assertEqual(out['all_query_count'],601);self.assertEqual(out['fixed_suffix']['queries'],599)
        self.assertEqual(out['strict_lost_by_solver']['converged']['queries'],597)
        self.assertEqual(out['by_strict_provider']['lost']['queries'],598)
        self.assertEqual(out['overall']['scored'],599);self.assertFalse(out['post_loss_candidate_revival'])
    def test_fixed_rotation_translation_scale_one(self):
        records=parsed();q=(math.sqrt(.5),0,0,math.sqrt(.5))
        for r in records:r['pose']={'position':(10,r['index']*.1+20,30),'quaternion':q}
        out,_=score.assess(records,truth(records),2)
        self.assertLess(out['overall']['error_m_including_anchor']['max'],1e-12);self.assertEqual(out['fixed_scale'],1)
    def test_no_later_scale_fit(self):
        records=parsed()
        for r in records:r['pose']['position']=(r['index']*.2,0,0)
        out,_=score.assess(records,truth(records),2)
        self.assertAlmostEqual(out['loss_boundary']['final_error_m'],59.8)
    def test_missing_anchor_keeps_every_error_unknown(self):
        records=parsed();records[2]['pose']=None;out,_=score.assess(records,truth(records),2)
        self.assertFalse(out['fixed_anchor_available']);self.assertEqual(out['overall']['unknown'],599)
        self.assertIsNone(out['overall']['error_m_including_anchor']['rmse'])
    def test_missing_anchor_reference_never_uses_a_later_match(self):
        records=parsed();refs=[r for r in truth(records) if r['t_ns']!=records[2]['t_ns']]
        out,_=score.assess(records,refs,2);self.assertFalse(out['fixed_anchor_available']);self.assertEqual(out['overall']['unknown'],599)
    def test_missing_raw_pose_does_not_shrink_denominator_or_bridge_step(self):
        records=parsed();records[400]['pose']=None;out,details=score.assess(records,truth(records),2)
        self.assertEqual(out['overall']['queries'],599);self.assertEqual(out['overall']['unknown'],1)
        self.assertIsNone(next(r for r in details if r['index']==401)['raw_step_m'])
    def test_closed_bracket_unavailable_not_extrapolated_or_reanchored(self):
        records=parsed();refs=truth(records);refs=[r for r in refs if r['t_ns']!=records[400]['t_ns']]
        out,_=score.assess(records,refs,2);self.assertEqual(out['overall']['unknown'],1)
    def test_every_solver_category_uses_actual_flags(self):
        for category in ('not-attempted','converged','max-damping','budget-exhausted'):
            self.assertEqual(score.classify({'optimizer_begin':{'attempted':category!='not-attempted'},'optimizer_finish':finish(category)}),category)
        f=finish('budget-exhausted');f['iterations']=3
        self.assertEqual(score.classify({'optimizer_begin':{'attempted':True},'optimizer_finish':f}),'other-unconverged')
        self.assertEqual(score.classify({}),'solver-unavailable')
    def test_convergence_without_accepted_step_rejected(self):
        f=finish('converged');f['rejected_iterations']=f['iterations']
        with self.assertRaises(ValueError):score.classify({'optimizer_begin':{'attempted':True},'optimizer_finish':f})
    def test_source_corruptions_fail_even_after_provider_loss(self):
        for field,value in [('source_clock','foreign'),('frame_epoch','foreign'),('target_ns','01'),('consumed_imu_ns',str(BASE+300*50_000_000+15_000_000)),('revision',True)]:
            rows,rule=fixture();rows[300]['output'][field]=value
            with self.subTest(field=field),self.assertRaises(ValueError):score.parse_rows(rows,'tracking240',rule,PINS)
    def test_observer_instance_change_after_loss_fails(self):
        rows,rule=fixture();rows[300]['output']['source_support_observer']['local_instance_epoch']='2'
        with self.assertRaises(ValueError):score.parse_rows(rows,'tracking240',rule,PINS)
    def test_exact_IMU_units_ordinals_and_available_watermark(self):
        for field,value in [('source_csv_ordinal',True),('gyro_unit','degrees/s'),('source_vector_frame','camera')]:
            rows,rule=fixture();rows[300]['input']['imu'][0][field]=value
            with self.subTest(field=field),self.assertRaises(ValueError):score.parse_rows(rows,'tracking240',rule,PINS)
    def test_candidate_must_equal_actual_raw_pose(self):
        rows,rule=fixture();rows[2]['provider']['candidate']['xM']+=1
        with self.assertRaises(ValueError):score.parse_rows(rows,'tracking240',rule,PINS)
    def test_provider_loss_is_not_recovered_by_solver_flags(self):
        rows,rule=fixture();rows[300]['provider']['state']='waiting'
        with self.assertRaises(ValueError):score.parse_rows(rows,'tracking240',rule,PINS)
    def test_all601_and_fixed_seal_counts_required(self):
        rows,rule=fixture()
        with self.assertRaises(ValueError):score.parse_rows(rows[:-1],'tracking240',rule,PINS)
        rule=copy.deepcopy(rule);rule['expected_solver_categories']['converged']-=1
        with self.assertRaises(ValueError):score.parse_rows(rows,'tracking240',rule,PINS)
    def test_exact_nonboolean_index_and_canonical_clock(self):
        for field,value in [('source_camera_index',False),('source_ns','01000000000000000000')]:
            rows,rule=fixture();rows[0]['input'][field]=value
            with self.subTest(field=field),self.assertRaises(ValueError):score.parse_rows(rows,'tracking240',rule,PINS)

if __name__=='__main__':unittest.main()
