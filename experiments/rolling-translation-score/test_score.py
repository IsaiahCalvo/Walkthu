"""MIT. Authored adapter controls only; no real rows or reference access."""
import copy
import unittest
import score

RULE={'queries':4,'first_candidate':1,'last_candidate':2}
def fixtures():
    rows=[]
    for i in range(4):
        source=str(i*10_000_000)
        c={'qualification':'conditional','nativeQualified':False,'artifactSha256':score.MODULE_SHA,'targetNs':source,
           'consumedImuNs':source,'emissionSteadyNs':source,'receiptSteadyNs':source,'physicalUp':None,'reportedErrorM':None,'walkingHeading':None,'physicalFloor':None,
           'xM':float(i),'yM':0,'upM':0,'quaternionWxyz':[1,0,0,0], 'sourceClock':'TUMVI-author-common-nanoseconds','clockEpoch':'room1-author-export-1',
           'frameEpoch':'frame','worldEpoch':'world','profileId':'profile','profileRestartKey':'restart','reactorHandle':1,'observerInstanceEpoch':'observer'} if 1<=i<=2 else None
        output={'target_ns':source,'consumed_imu_ns':source,'emission_steady_ns':source,'receipt_steady_ns':source,'position':[float(i),0,0],'quaternion_wxyz':[1,0,0,0],
                'source_clock':'TUMVI-author-common-nanoseconds','clock_epoch':'room1-author-export-1','frame_epoch':'frame','native_qualified_position':False,'finite':True,'revision':0,
                'frame':'Basalt-local-world-from-IMU-body-T_world_imu','units':'m','source_support_observer':{'metadata_complete':True}}
        rows.append({'input':{'source_ns':source,'source_camera_index':i},'output':output,'provider':{'state':'conditional' if c else 'waiting' if i==0 else 'lost','candidate':c,'nativeQualified':False,'physicalAccuracy':None}})
    return rows

def truth():return [{'t_ns':i*10_000_000,'position':(float(i),0,0),'quaternion':(1,0,0,0)}for i in range(4)]
def leaf(raw):return [{'index':i,'sourceNs':r['input']['source_ns'],'result':copy.deepcopy(r['provider'])}for i,r in enumerate(raw)]
class AdapterControls(unittest.TestCase):
    def rejects(self,mutate):
        rows=fixtures();mutate(rows)
        with self.assertRaises((ValueError,KeyError,TypeError)):score.parse_rows(rows,RULE)
    def test_complete_denominator_unknown_not_filled(self):
        r=score.assess_case(score.parse_rows(fixtures(),RULE),truth())
        self.assertEqual(r['all201_denominator']['conditional_candidates'],2);self.assertEqual(r['all201_denominator']['lost_unknown'],1)
        self.assertEqual(r['all201_reference_extent']['camera_query_sampled_reference_path_m'],3);self.assertFalse(r['post_loss_positions_filled'])
    def test_rolling_exact_original_pose(self):
        raw=fixtures();self.assertEqual(score.parse_rows(leaf(raw),RULE,raw),score.parse_rows(raw,RULE))
    def test_rolling_cannot_borrow_different_original_row(self):
        raw=fixtures();rows=leaf(raw);rows[1]['sourceNs']='1'
        with self.assertRaises(ValueError):score.parse_rows(rows,RULE,raw)
    def test_rolling_cannot_change_original_pose(self):
        raw=fixtures();rows=leaf(raw);rows[1]['result']['candidate']['xM']=8
        with self.assertRaises(ValueError):score.parse_rows(rows,RULE,raw)
    def test_full_denominator_and_order(self):
        self.rejects(lambda r:r.pop());self.rejects(lambda r:r[1]['input'].update(source_camera_index=True));self.rejects(lambda r:r[2]['input'].update(source_ns=r[1]['input']['source_ns']))
    def test_exact_watermark_and_receipt_provenance(self):
        for key in ['targetNs','consumedImuNs','emissionSteadyNs','receiptSteadyNs']:
            self.rejects(lambda r:r[1]['provider']['candidate'].update({key:'1'}))
    def test_eligibility_and_sticky_loss(self):
        self.rejects(lambda r:r[3]['provider'].update(state='waiting'));self.rejects(lambda r:r[1]['provider'].update(candidate=None))
    def test_frame_and_scope_mix(self):
        for key in score.SCOPE:
            self.rejects(lambda r:r[2]['provider']['candidate'].update({key:2 if key=='reactorHandle'else 'other'}))
    def test_no_hardware_heading_or_scale_claim(self):
        self.rejects(lambda r:r[1]['provider'].update(nativeQualified=True));self.rejects(lambda r:r[1]['provider']['candidate'].update(walkingHeading=0));self.rejects(lambda r:r[1]['provider']['candidate'].update(artifactSha256='other'))
    def test_finite_unit_pose(self):
        def bad(r):r[1]['provider']['candidate']['xM']=float('nan');r[1]['output']['position'][0]=float('nan')
        self.rejects(bad);self.rejects(lambda r:r[1]['provider']['candidate'].update(quaternionWxyz=[2,0,0,0]));self.rejects(lambda r:r[1]['output'].update(revision=False))
    def test_exact_common_interval_and_no_later_anchor(self):
        parsed=score.parse_rows(fixtures(),RULE);r=score.common_score(parsed,truth(),1,2)
        self.assertEqual(r['candidate_queries'],2);self.assertEqual(r['translation_error_m_excluding_forced_anchor']['count'],1)
        with self.assertRaises(ValueError):score.common_score(parsed,truth(),0,2)
    def test_no_path_bridge_over_missing_reference(self):
        r=score.extent.full_reference_extent([0,10_000_000,20_000_000,30_000_000],[truth()[0],truth()[-1]])
        self.assertEqual(r['matched'],2);self.assertIsNone(r['camera_query_sampled_reference_path_m'])
