import copy
import contextlib
import io
import sys
from unittest.mock import patch
import replay
from decimal import Decimal
from pathlib import Path
import tempfile
import unittest
import cv2
import numpy as np
from odometry import Calibration, MonocularOdometry, camera_pose, project, triangulate
from replay import fingerprint, score_after_generation


K = np.array([[220.,0,160],[0,220.,120],[0,0,1]])
CAL = Calibration('authored-fixture-not-device', K, np.zeros(5))


def geometry(count=140):
    rng = np.random.default_rng(504)
    world = np.column_stack((rng.uniform(-1.5,1.5,count), rng.uniform(-1,1,count), rng.uniform(3,8,count)))
    rotation, _ = cv2.Rodrigues(np.array([.02,-.03,.01]))
    translation = np.array([-.5,.03,.02])
    uv0, _ = project(world,np.eye(3),np.zeros(3),K)
    uv1, _ = project(world,rotation,translation,K)
    return world, rotation, translation, uv0, uv1


def scene(planar=False):
    rng=np.random.default_rng(515)
    pixels=np.array([(x,y) for y in range(20,225,16) for x in range(20,305,16)],dtype=float)
    depth=np.full(len(pixels),5.) if planar else rng.uniform(3,8,len(pixels))
    world=np.column_stack(((pixels[:,0]-160)/220*depth,(pixels[:,1]-120)/220*depth,depth))
    patches=rng.integers(20,256,(len(world),7,7),dtype=np.uint8)
    return world,patches


def render(world,patches,camera_x=0.,rotation=None):
    rotation=np.eye(3) if rotation is None else rotation
    translation=-rotation @ np.array([camera_x,0,0])
    pixels,depth=project(world,rotation,translation,K)
    image=np.zeros((240,320),dtype=np.uint8)
    for point,z,patch in zip(pixels,depth,patches):
        x,y=np.rint(point).astype(int)
        if z>0 and 4<=x<316 and 4<=y<236:
            image[y-3:y+4,x-3:x+4]=patch
    return image


class GeometryTests(unittest.TestCase):
    def setUp(self):
        cv2.setNumThreads(1);cv2.setRNGSeed(504)

    def test_triangulate_known_nonplanar_transform(self):
        world,r,t,a,b=geometry()
        recovered,valid=triangulate(a,b,np.eye(3),np.zeros(3),r,t,K)
        self.assertEqual(int(valid.sum()),len(world))
        self.assertLess(float(np.max(np.abs(recovered-world))),1e-10)

    def test_static_zero_baseline_cannot_create_points(self):
        _,_,_,a,_=geometry()
        _,valid=triangulate(a,a,np.eye(3),np.zeros(3),np.eye(3),np.zeros(3),K)
        self.assertFalse(valid.any())

    def test_behind_camera_and_bad_correspondence_rejected(self):
        world,r,t,a,b=geometry()
        b=b.copy();b[:50]+=70
        _,valid=triangulate(a,b,np.eye(3),np.zeros(3),r,t,K)
        self.assertLessEqual(int(valid.sum()),len(world)-50)
        world[:,2]*=-1
        a,_=project(world,np.eye(3),np.zeros(3),K);b,_=project(world,r,t,K)
        _,valid=triangulate(a,b,np.eye(3),np.zeros(3),r,t,K)
        self.assertFalse(valid.any())

    def test_actual_essential_initialization_has_arbitrary_baseline(self):
        world,r,t,a,b=geometry()
        e=MonocularOdometry(CAL)
        e.points=b.astype(np.float32);e.anchor_points=a.astype(np.float32)
        n=len(a)
        e.landmarks=np.full((n,3),np.nan);e.anchor_rotations=np.repeat(np.eye(3)[None],n,axis=0)
        e.anchor_translations=np.zeros((n,3));e.feature_ids=np.arange(n)
        ok,reason=e._initialize()
        self.assertTrue(ok,reason)
        self.assertAlmostEqual(float(np.linalg.norm(e.translation)),1.,places=8)
        self.assertLess(float(np.max(np.abs(e.rotation-r))),1e-4)
        self.assertGreater(len(e.landmarks),100)

    def test_actual_pnp_recovers_geometry_without_depth_input(self):
        world,r,t,a,b=geometry()
        e=MonocularOdometry(CAL);n=len(a)
        e.points=b.astype(np.float32);e.landmarks=world.copy();e.anchor_points=a.astype(np.float32)
        e.anchor_rotations=np.repeat(np.eye(3)[None],n,axis=0);e.anchor_translations=np.zeros((n,3));e.feature_ids=np.arange(n)
        ok,reason,inliers=e._track_pose()
        self.assertTrue(ok,reason);self.assertEqual(inliers,n)
        self.assertLess(float(np.max(np.abs(e.rotation-r))),1e-6)
        self.assertLess(float(np.max(np.abs(e.translation-t))),1e-6)

    def test_camera_pose_is_world_from_optical_camera(self):
        _,r,t,_,_=geometry();pose=camera_pose(r,t)
        self.assertTrue(np.allclose(pose[:3,:3],r.T))
        self.assertTrue(np.allclose(r@pose[:3,3]+t,np.zeros(3)))


class LifecycleTests(unittest.TestCase):
    def setUp(self):
        cv2.setNumThreads(1);cv2.setRNGSeed(504)
        self.world,self.patches=scene();self.image=render(self.world,self.patches)

    def test_blank_static_and_exact_duplicate_inputs_never_initialize(self):
        for kind in ('blank','static','duplicate'):
            e=MonocularOdometry(CAL)
            output=[]
            for i in range(20):
                clock='1.0' if kind=='duplicate' else str(Decimal('1')+Decimal(i)*Decimal('.03'))
                image=np.zeros_like(self.image) if kind=='blank' else self.image
                output.append(e.accept(clock,image,frame_id=str(i)))
            self.assertFalse(any(x['state']=='tracking' for x in output),kind)
            if kind=='duplicate':self.assertEqual(sum(x['reason']=='nonincreasing-clock' for x in output),19)

    def test_real_image_pipeline_tracks_and_remains_scale_unknown(self):
        e=MonocularOdometry(CAL);outputs=[]
        for i in range(30):
            outputs.append(e.accept(str(Decimal('1')+Decimal(i)*Decimal('.03')),
                                    render(self.world,self.patches,i*.025),frame_id=str(i)))
        tracked=[x for x in outputs if x['state']=='tracking']
        self.assertGreater(len(tracked),5)
        self.assertTrue(any(x['reason']=='pnp-tracked' for x in tracked))
        self.assertTrue(all(x['scale']=='unknown-arbitrary-unit' and x['metric_position'] is None and x['walking_heading'] is None for x in outputs))
        self.assertLessEqual(max(x['features'] for x in outputs),800)
        self.assertTrue(all(x['raw_clock']==str(Decimal('1')+Decimal(i)*Decimal('.03')) for i,x in enumerate(outputs)))

    def test_clock_rejection_does_not_advance_last_accepted_frame(self):
        e=MonocularOdometry(CAL);e.accept('1.0',self.image,frame_id='a')
        original=e.gray.copy()
        for clock in ('NaN','Infinity','-Infinity','not-clock','1.0','.99'):
            result=e.accept(clock,np.zeros_like(self.image),frame_id='bad')
            self.assertEqual(result['state'],'unknown')
            self.assertEqual(e.last_clock,Decimal('1.0'))
            self.assertTrue(np.array_equal(e.gray,original))
        self.assertEqual(e.accept(1.03,self.image,frame_id='bad')['reason'],'invalid-clock-type')

    def test_gap_and_source_identity_restart_segments(self):
        e=MonocularOdometry(CAL)
        a=e.accept('1.0',self.image,frame_id='a',epoch='one')
        b=e.accept('1.2',self.image,frame_id='b',epoch='one')
        c=e.accept('1.23',self.image,frame_id='c',epoch='two')
        d=e.accept('1.26',self.image[:200],frame_id='d',epoch='two')
        self.assertEqual([a['segment'],b['segment'],c['segment'],d['segment']],[0,1,2,3])
        self.assertEqual(b['reason'],'source-gap');self.assertEqual(c['reason'],'source-identity-change')

    def test_invalid_image_does_not_authorize_pose(self):
        e=MonocularOdometry(CAL)
        for image in (None,np.zeros((4,4),np.uint8),np.zeros((100,100),float),np.zeros((100,100,3),np.uint8)):
            result=e.accept('1',image,frame_id='bad')
            self.assertIsNone(result['pose']);self.assertEqual(result['reason'],'invalid-image')
        self.assertIsNone(e.last_clock)

    def test_future_mutation_cannot_change_prefix(self):
        def run(mutate):
            cv2.setRNGSeed(504);e=MonocularOdometry(CAL);out=[]
            for i in range(25):
                image=render(self.world,self.patches,i*.025)
                if mutate and i>=15:image[:]=0
                out.append(e.accept(str(Decimal('1')+Decimal(i)*Decimal('.03')),image,frame_id=str(i)))
            return out
        a,b=run(False),run(True)
        self.assertEqual(fingerprint(a[:15]),fingerprint(b[:15]))

    def test_new_epoch_or_clock_domain_can_restart_with_lower_clock(self):
        e=MonocularOdometry(CAL)
        e.accept('100',self.image,frame_id='a',epoch='one',clock_domain='one-clock')
        changed=e.accept('1',self.image,frame_id='b',epoch='two',clock_domain='two-clock')
        self.assertEqual(changed['reason'],'source-identity-change')
        self.assertEqual(changed['segment'],1)
        self.assertEqual(changed['source_epoch'],'two')
        self.assertEqual(changed['clock_domain'],'two-clock')
        rejected=e.accept('NaN',self.image,frame_id='c',epoch='three',frame='third-frame')
        self.assertEqual(rejected['source_epoch'],'three')
        self.assertEqual(rejected['source_frame'],'third-frame')
        self.assertEqual(e.identity[0],'two')
        self.assertEqual(e.last_clock,Decimal('1'))

    def test_geometry_change_cannot_rebase_same_clock(self):
        for geometry in ('dimensions','frame'):
            e=MonocularOdometry(CAL)
            e.accept('100',self.image,frame_id='a',epoch='one',frame='camera-one',clock_domain='same-clock')
            image=self.image[:200] if geometry=='dimensions' else self.image
            frame='camera-two' if geometry=='frame' else 'camera-one'
            rollback=e.accept('1',image,frame_id='b',epoch='one',frame=frame,clock_domain='same-clock')
            self.assertEqual(rollback['reason'],'nonincreasing-clock')
            self.assertEqual(e.last_clock,Decimal('100'))
            self.assertEqual(e.segment,0)
            advanced=e.accept('100.03',image,frame_id='c',epoch='one',frame=frame,clock_domain='same-clock')
            self.assertEqual(advanced['reason'],'source-identity-change')
            self.assertEqual(advanced['segment'],1)
            epoch=e.accept('1',image,frame_id='d',epoch='two',frame=frame,clock_domain='same-clock')
            self.assertEqual(epoch['reason'],'source-identity-change')
            self.assertEqual(epoch['segment'],2)

    def test_calibration_is_defensively_owned_and_invalid_calibration_rejected(self):
        matrix=K.copy();distortion=np.zeros(5)
        e=MonocularOdometry(Calibration('owned',matrix,distortion))
        matrix[0,0]=1;distortion[0]=100
        self.assertEqual(e.calibration.matrix[0,0],220.)
        self.assertEqual(e.calibration.distortion[0],0.)
        self.assertFalse(e.calibration.matrix.flags.writeable)
        with self.assertRaises(ValueError):MonocularOdometry(Calibration('bad',np.zeros((3,3)),np.zeros(5)))

    def test_authored_rotation_and_planar_stress_retain_unknown_metric_scale(self):
        # These are deliberately NOT assertions that noisy rotation is rejected.
        # The retained synthetic-controls artifact records false initialization.
        for planar,pure_rotation in [(False,True),(True,True),(True,False)]:
            world,patches=scene(planar=planar);e=MonocularOdometry(CAL)
            for i in range(30):
                rotation,_=cv2.Rodrigues(np.array([0.,i*.0015,0.]))
                image=render(world,patches,0. if pure_rotation else i*.025,
                             rotation if pure_rotation else None)
                result=e.accept(str(Decimal('1')+Decimal(i)*Decimal('.03')),image,frame_id=str(i))
                self.assertIsNone(result['metric_position'])
                self.assertIsNone(result['walking_heading'])
                self.assertEqual(result['scale'],'unknown-arbitrary-unit')

    def test_noiseless_rotation_geometry_abstains(self):
        world,_,_,a,_=geometry()
        rotation,_=cv2.Rodrigues(np.array([0.,.024,0.]))
        b,_=project(world,rotation,np.zeros(3),K)
        e=MonocularOdometry(CAL);n=len(a)
        e.points=b.astype(np.float32);e.anchor_points=a.astype(np.float32)
        e.landmarks=np.full((n,3),np.nan);e.anchor_rotations=np.repeat(np.eye(3)[None],n,axis=0)
        e.anchor_translations=np.zeros((n,3));e.feature_ids=np.arange(n)
        ok,_=e._initialize()
        self.assertFalse(ok)

    def test_returned_pose_is_copy(self):
        e=MonocularOdometry(CAL)
        for i in range(30):
            result=e.accept(str(Decimal('1')+Decimal(i)*Decimal('.03')),render(self.world,self.patches,i*.025),frame_id=str(i))
            if result['pose'] is not None:
                before=e.translation.copy();result['pose'][:]=500
                self.assertTrue(np.array_equal(before,e.translation));return
        self.fail('fixture never initialized')


class ScoringTests(unittest.TestCase):
    def test_truth_is_nearest_past_only_first_segment_and_oracle_scale_explicit(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'truth.txt'
            path.write_text('1.000 0 0 0 0 0 0 1\n1.030 2 0 0 0 0 0 1\n1.060 4 0 0 0 0 0 1\n')
            results=[]
            for i,(clock,segment,x) in enumerate([('1.001',0,0),('1.031',0,1),('1.059',0,2),('1.061',1,100)]):
                pose=np.eye(4);pose[0,3]=x
                results.append(dict(state='tracking',segment=segment,raw_clock=clock,pose=pose))
            result=score_after_generation(results,path)
            self.assertEqual(result['matched'],2)  # 1.059 does NOT borrow future 1.060
            self.assertEqual(result['first_segment_tracking_queries'],3)
            diagnostic=result['offline_scale_aligned_diagnostic']
            self.assertEqual(diagnostic['scalar_m_per_arbitrary_unit'],2.)
            self.assertTrue(diagnostic['fitted_using_future_truth'])
            self.assertEqual(diagnostic['errors_m']['maximum'],0.)
            self.assertEqual(result['orientation_error_degrees']['maximum'],0.)

    def test_failed_control_is_saved_before_nonzero_exit(self):
        # No image/pose mock is used to assess odometry here: this audits the
        # CLI's failure-evidence persistence after a control has failed.
        with tempfile.TemporaryDirectory() as tmp:
            output=Path(tmp)/'retained.json'
            row=dict(state='tracking',reason='fixture-control-failed',segment=0,
                     raw_clock='1',features=30,landmarks=30,pose=np.eye(4))
            generated=([row],[dict(wall_ms=0.,process_cpu_ms=0.)])
            argv=['replay.py','--cache',tmp,'--sequence','desk','--controls','--output',str(output)]
            with patch.object(sys,'argv',argv), patch.object(replay,'verified_inputs',return_value=([('1',Path(tmp)/'rgb.png','rgb.png')],Path(tmp)/'truth.txt',{})), patch.object(replay,'generate',return_value=generated), patch.object(replay,'score_after_generation',return_value={'status':'fixture-not-scored'}), contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit) as failure:replay.main()
            self.assertEqual(failure.exception.code,1)
            import json
            retained=json.loads(output.read_text())
            self.assertFalse(retained['controls']['frozen']['pass'])
            self.assertFalse(retained['gates']['negative_and_causality_controls_pass'])
            self.assertEqual(retained['causal_generation']['states']['tracking'],1)

    def test_unrequested_controls_remain_unknown(self):
        with tempfile.TemporaryDirectory() as tmp:
            output=Path(tmp)/'not-run.json'
            row=dict(state='initializing',reason='fixture',segment=0,
                     raw_clock='1',features=0,landmarks=0,pose=None)
            generated=([row],[dict(wall_ms=0.,process_cpu_ms=0.)])
            argv=['replay.py','--cache',tmp,'--sequence','planar','--output',str(output)]
            with patch.object(sys,'argv',argv), patch.object(replay,'verified_inputs',return_value=([('1',Path(tmp)/'rgb.png','rgb.png')],Path(tmp)/'truth.txt',{})), patch.object(replay,'generate',return_value=generated), patch.object(replay,'score_after_generation',return_value={'status':'fixture-not-scored'}), contextlib.redirect_stdout(io.StringIO()):
                replay.main()
            import json
            retained=json.loads(output.read_text())
            self.assertIsNone(retained['gates']['negative_and_causality_controls_pass'])
            self.assertFalse(retained['controls_requested'])
            self.assertEqual(retained['controls'],{})

    def test_no_tracking_is_explicit(self):
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'truth.txt';path.write_text('1 0 0 0 0 0 0 1\n')
            self.assertEqual(score_after_generation([],path)['status'],'no-tracking-pose')


if __name__=='__main__':unittest.main()
