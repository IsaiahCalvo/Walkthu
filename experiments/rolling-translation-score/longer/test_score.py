"""MIT. Synthetic601 controls; no public rows/reference access."""
import copy
import unittest
import longer_score as score

def fixture(first=33,last=100):
    rows=[]
    for i in range(601):
        ns=str(i*50_000_000);conditional=first<=i<=last
        c={'qualification':'conditional','nativeQualified':False,'artifactSha256':score.parent.MODULE_SHA,'targetNs':ns,'consumedImuNs':ns,'emissionSteadyNs':ns,'receiptSteadyNs':ns,'physicalUp':None,'reportedErrorM':None,'walkingHeading':None,'physicalFloor':None,'xM':i*.02,'yM':0,'upM':0,'quaternionWxyz':[1,0,0,0],'sourceClock':'TUMVI-author-common-nanoseconds','clockEpoch':'room1-author-export-1','frameEpoch':'frame','worldEpoch':'world','profileId':'profile','profileRestartKey':'restart','reactorHandle':1,'observerInstanceEpoch':'observer'}if conditional else None
        out={'target_ns':ns,'consumed_imu_ns':ns,'emission_steady_ns':ns,'receipt_steady_ns':ns,'position':[i*.02,0,0],'quaternion_wxyz':[1,0,0,0],'source_clock':'TUMVI-author-common-nanoseconds','clock_epoch':'room1-author-export-1','frame_epoch':'frame','native_qualified_position':False,'finite':True,'revision':0,'frame':'Basalt-local-world-from-IMU-body-T_world_imu','units':'m','source_support_observer':{'metadata_complete':True}}
        rows.append({'input':{'source_ns':ns,'source_camera_index':i},'output':out,'provider':{'state':'conditional'if conditional else'waiting'if i<first else'lost','candidate':c,'nativeQualified':False,'physicalAccuracy':None}})
    return rows

def truth():return [{'t_ns':i*50_000_000,'position':(i*.02,0,0),'quaternion':(1,0,0,0)}for i in range(601)]
class LongerControls(unittest.TestCase):
    def test_complete601_unknown_never_backfilled(self):
        parsed=score.parse_rows(fixture(601,600));self.assertEqual(len(parsed[1]),601);self.assertEqual(parsed[0],[]);self.assertEqual(parsed[2],{'waiting':601})
    def test_partial601_rejected(self):
        with self.assertRaises(ValueError):score.parse_rows(fixture()[:-1])
    def test_exact_index_and_clock(self):
        for index,field,value in [(1,'source_camera_index',True),(2,'source_ns','50000000')]:
            rows=fixture();rows[index]['input'][field]=value
            with self.assertRaises(ValueError):score.parse_rows(rows)
    def test_sticky_loss_and_no_waiting_recovery(self):
        for replacement in ['waiting','conditional']:
            rows=fixture();rows[102]['provider']=copy.deepcopy(rows[99]['provider'])if replacement=='conditional'else{'state':'waiting','candidate':None,'nativeQualified':False,'physicalAccuracy':None}
            with self.assertRaises(ValueError):score.parse_rows(rows)
    def test_mixed_world_rejected(self):
        rows=fixture();rows[34]['provider']['candidate']['worldEpoch']='other'
        with self.assertRaises(ValueError):score.parse_rows(rows)
    def test_raw_pose_and_watermark_identity(self):
        for key,value in [('xM',100),('consumedImuNs','1')]:
            rows=fixture();rows[33]['provider']['candidate'][key]=value
            with self.assertRaises(ValueError):score.parse_rows(rows)
    def test_hardware_and_wrong_quaternion_forbidden(self):
        for key,value in [('physicalUp','known'),('quaternionWxyz',[0,0,0,0])]:
            rows=fixture();rows[33]['provider']['candidate'][key]=value
            with self.assertRaises(ValueError):score.parse_rows(rows)
    def test_full601_extent_and_denominator(self):
        r=score.translation(score.parse_rows(fixture()),truth());self.assertEqual(r['all601_denominator']['queries'],601);self.assertEqual(r['all601_denominator']['conditional_candidates'],68);self.assertEqual(r['all601_reference_extent']['matched'],601);self.assertAlmostEqual(r['all601_reference_extent']['camera_query_sampled_reference_path_m'],12)
    def test_common_uses_full_anchor_without_refitting(self):
        a=score.parse_rows(fixture(33,100));b=score.parse_rows(fixture(40,80));a[0][0]['position']=(a[0][0]['position'][0]+1,0,0)
        r=score.common_translation({'basalt':a,'jsfeat':b},truth());self.assertEqual(r['common_candidates'],41);self.assertEqual(r['candidate_index_ranges'],[[40,80]]);self.assertFalse(r['reanchored_on_common_interval']);self.assertEqual(r['unaltered_full_method_anchor_indices'],{'basalt':33,'jsfeat':40});self.assertAlmostEqual(r['errors_m']['basalt']['mean'],1);self.assertAlmostEqual(r['errors_m']['jsfeat']['max'],0)
    def test_direction_all601_and_common_intersection(self):
        rows={'basalt':fixture(33,100),'jsfeat':fixture(40,80)};r=score.directions(rows,{k:score.parse_rows(v)for k,v in rows.items()},truth())
        self.assertEqual(r['all601']['basalt']['queries'],601);self.assertEqual(r['common_candidate_indices']['count'],41);self.assertEqual(r['common_scored_direction_indices']['count'],31);self.assertFalse(r['causal_gate_uses_GT']);self.assertIsNone(r['walking_heading'])
