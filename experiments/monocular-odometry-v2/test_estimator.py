from decimal import Decimal
import contextlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import cv2
import numpy as np
from estimator import QualifiedMonocularOdometry,rotation_explanation,rotation_degrees,project,v1
from fixtures import CAL,K,scene,render
import replay


class GeometryTests(unittest.TestCase):
    def setUp(self):cv2.setNumThreads(1);cv2.setRNGSeed(504)

    def test_noiseless_rotation_model_recovers_rotation(self):
        rng=np.random.default_rng(504)
        world=np.column_stack((rng.uniform(-1.2,1.2,100),rng.uniform(-.8,.8,100),rng.uniform(3,8,100)))
        rotation,_=cv2.Rodrigues(np.array([.02,.08,-.01]))
        a,_=project(world,np.eye(3),np.zeros(3),K);b,_=project(world,rotation,np.zeros(3),K)
        fit=rotation_explanation(a,b,K)
        self.assertIsNotNone(fit)
        self.assertLess(rotation_degrees(fit['rotation'].T@rotation),1e-5)
        self.assertLess(fit['median_px'],1e-8)
        self.assertEqual(fit['support_fraction'],1.)

    def test_rotation_and_homography_gates_prevent_bootstrap(self):
        world,patches=scene();e=QualifiedMonocularOdometry(CAL)
        results=[]
        for i in range(30):
            rotation,_=cv2.Rodrigues(np.array([0.,.003*i,0.]))
            results.append(e.accept(str(Decimal('1')+Decimal(i)*Decimal('.03')),render(world,patches,rotation=rotation),frame_id=str(i)))
        self.assertFalse(any(r['state']=='tracking' for r in results))
        self.assertTrue(any(r['reason'] in ('v2-rotation-explains-motion','v2-planar-or-rotation-dominated') for r in results))
        self.assertTrue(all(r['metric_position'] is None and r['walking_heading'] is None for r in results))

    def test_unavailable_rotation_has_no_positive_evidence(self):
        self.assertIsNone(rotation_explanation(np.zeros((3,2)),np.zeros((3,2)),K))

    def test_temporal_promotion_needs_three_frames_and_duration_no_retroactive_pose(self):
        e=QualifiedMonocularOdometry(CAL)
        e.pending=dict(start_clock=Decimal('1'),valid_frames=0)
        def candidate(clock,*args,**kwargs):
            return dict(state='tracking',reason='v2-pnp-qualified',pose=np.eye(4),metric_position=None,walking_heading=None)
        results=[]
        with patch.object(v1.MonocularOdometry,'accept',side_effect=candidate):
            for raw in ('1.03','1.06','1.09','1.12'):
                results.append(e.accept(raw,np.zeros((100,100),np.uint8),frame_id=raw))
        self.assertEqual([r['state'] for r in results],['initializing']*3+['tracking'])
        self.assertTrue(all(r['pose'] is None for r in results[:3]))
        self.assertIsNone(e.pending)
        self.assertEqual(results[-1]['pose_effective_source_clock_raw'],'1.12')
        self.assertEqual(results[-1]['consumed_source_watermark']['raw_clock'],'1.12')
        self.assertEqual(results[-1]['output_delay']['future_input_frames'],0)
        self.assertIsNone(results[-1]['output_delay']['acquisition_to_publication_wall_ms'])
        self.assertEqual(results[-1]['reason'],'v2-temporal-bootstrap-accepted')

    def test_source_geometry_does_not_rebase_clock(self):
        world,patches=scene();image=render(world,patches);e=QualifiedMonocularOdometry(CAL)
        e.accept('100',image,frame_id='a',epoch='one',frame='one',clock_domain='clock')
        bad=e.accept('1',image[:200],frame_id='b',epoch='one',frame='two',clock_domain='clock')
        self.assertEqual(bad['reason'],'nonincreasing-clock');self.assertEqual(e.last_clock,Decimal('100'))
        self.assertEqual(bad['consumed_source_watermark']['raw_clock'],'100')
        self.assertEqual(bad['consumed_source_watermark']['source_frame'],'one')
        self.assertIsNone(bad['pose_effective_source_clock_raw'])
        good=e.accept('1',image,frame_id='c',epoch='two',frame='two',clock_domain='clock')
        self.assertEqual(good['reason'],'source-identity-change');self.assertEqual(good['source_epoch'],'two')

    def test_gap_clears_pending_without_pose(self):
        world,patches=scene();image=render(world,patches);e=QualifiedMonocularOdometry(CAL)
        e.accept('1',image,frame_id='a');e.pending=dict(start_clock=Decimal('1'),valid_frames=2)
        row=e.accept('2',image,frame_id='b')
        self.assertIsNone(e.pending);self.assertIsNone(row['pose']);self.assertEqual(row['reason'],'source-gap')

    def test_nonincreasing_packet_cannot_promote_temporal_candidate(self):
        world,patches=scene();image=render(world,patches);e=QualifiedMonocularOdometry(CAL)
        e.accept('1',image,frame_id='a');e.pending=dict(start_clock=Decimal('1'),valid_frames=2)
        row=e.accept('1',image,frame_id='b')
        self.assertEqual(row['state'],'unknown');self.assertEqual(e.pending['valid_frames'],2)

    def test_causal_prefix_unchanged_by_future_image_mutation(self):
        world,patches=scene()
        def run(changed):
            cv2.setRNGSeed(504);e=QualifiedMonocularOdometry(CAL);rows=[]
            for i in range(22):
                image=render(world,patches,i*.025)
                if changed and i>=12:image[:]=0
                rows.append(e.accept(str(Decimal('1')+Decimal(i)*Decimal('.03')),image,frame_id=str(i)))
            return rows
        a,b=run(False),run(True)
        self.assertEqual(replay.base.fingerprint(a[:12]),replay.base.fingerprint(b[:12]))


class RetentionTests(unittest.TestCase):
    def test_empty_budget_is_explicit_not_emitted_unknown(self):
        result=replay.summary([],[],180)
        self.assertEqual(result['processed_queries'],0);self.assertEqual(result['unprocessed_queries'],180)
        self.assertEqual(result['states'],{});self.assertEqual(result['status'],'not-executed-budget-exhausted')

    def test_failure_output_saved_before_raising(self):
        with tempfile.TemporaryDirectory() as tmp:
            output=Path(tmp)/'failure.json';argv=['replay.py','--cache',tmp,'--xyz-cache',tmp,'--output',str(output)]
            with patch.object(sys,'argv',argv),patch.object(replay.base,'verified_inputs',side_effect=ValueError('authored-input-check-failure')):
                with self.assertRaisesRegex(ValueError,'authored-input-check-failure'):replay.main()
            report=json.loads(output.read_text())
            self.assertEqual(report['execution_error']['type'],'ValueError')
            self.assertFalse(report['gates']['execution_completed'])


if __name__=='__main__':unittest.main()
