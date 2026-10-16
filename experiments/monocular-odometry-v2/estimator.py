"""Conservative causal geometry qualification; no metric or walking heading."""
from __future__ import annotations
from decimal import Decimal
import hashlib
import importlib.util
from pathlib import Path
import sys
import cv2
import numpy as np

V1_ROOT = Path(__file__).resolve().parent.parent / 'monocular-odometry'
V1_SHA = '0f16d9637cf262832be9eef18fa2e2ecbf75390166da2ad9e2ca5a290e726c53'
if hashlib.sha256((V1_ROOT/'odometry.py').read_bytes()).hexdigest() != V1_SHA:
    raise RuntimeError('v1 core changed; do not silently change frozen baseline')
spec = importlib.util.spec_from_file_location('walkthu_monocular_v1_core',V1_ROOT/'odometry.py')
v1 = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = v1
spec.loader.exec_module(v1)
Calibration, project, camera_pose = v1.Calibration, v1.project, v1.camera_pose


def rotation_degrees(rotation):
    return float(np.degrees(np.arccos(np.clip((np.trace(rotation)-1)/2,-1,1))))


def rotation_explanation(anchor,current,matrix):
    """Kabsch current=R*anchor, robust trimmed refinement, pixel residuals."""
    if len(anchor)<8:
        return None
    inverse=np.linalg.inv(matrix)
    rays0=(inverse@np.column_stack((anchor,np.ones(len(anchor)))).T).T
    rays1=(inverse@np.column_stack((current,np.ones(len(current)))).T).T
    rays0/=np.linalg.norm(rays0,axis=1)[:,None]
    rays1/=np.linalg.norm(rays1,axis=1)[:,None]
    selected=np.arange(len(anchor))
    rotation=np.eye(3)
    for iteration in range(4):
        u,_,vt=np.linalg.svd(rays1[selected].T@rays0[selected])
        correction=np.diag([1.,1.,np.linalg.det(u@vt)])
        rotation=u@correction@vt
        transformed=(matrix@rotation@rays0.T).T
        with np.errstate(divide='ignore',invalid='ignore'):
            projection=transformed[:,:2]/transformed[:,2:]
        residual=np.linalg.norm(projection-current,axis=1)
        residual[(transformed[:,2]<=0)|~np.isfinite(residual)]=np.inf
        if iteration<3:
            selected=np.argsort(residual,kind='stable')[:max(8,int(len(anchor)*.8))]
    if not np.all(np.isfinite(rotation)) or not np.isfinite(np.median(residual)):
        return None
    return dict(rotation=rotation,median_px=float(np.median(residual)),
                support_fraction=float(np.mean(residual<=1.5)))


class QualifiedMonocularOdometry(v1.MonocularOdometry):
    def __init__(self,calibration):
        self.pending=None
        self.bootstrap_ids=set()
        self.gates={}
        self.current_clock=None
        self.consumed_source_watermark=None
        super().__init__(calibration)

    def _seed(self,gray):
        super()._seed(gray)
        self.pending=None
        self.bootstrap_ids=set()

    def _initialize(self):
        if len(self.points)<40:
            return False,'v2-too-few-anchor-tracks'
        model=rotation_explanation(self.anchor_points,self.points,self.calibration.matrix)
        if model is None:
            return False,'v2-rotation-model-unavailable'
        homography,mask=cv2.findHomography(self.anchor_points,self.points,cv2.RANSAC,2.,
                                           maxIters=500,confidence=.995)
        h_fraction=float(np.mean(mask.astype(bool))) if mask is not None and homography is not None else None
        self.gates=dict(rotation_support_fraction=model['support_fraction'],
                        rotation_median_residual_px=model['median_px'],
                        homography_support_fraction=h_fraction)
        if model['support_fraction']>=.8 and model['median_px']<=1.:
            return False,'v2-rotation-explains-motion'
        if h_fraction is not None and h_fraction>=.85:
            return False,'v2-planar-or-rotation-dominated'
        names=('points','landmarks','anchor_points','anchor_rotations','anchor_translations',
               'feature_ids','rotation','translation','initialized')
        before={name:getattr(self,name).copy() if isinstance(getattr(self,name),np.ndarray)
                else getattr(self,name) for name in names}
        ok,reason=super()._initialize()
        if not ok:
            return ok,reason
        center=-self.rotation.T@self.translation
        rays0=self.landmarks
        rays1=self.landmarks-center
        cosine=np.sum(rays0*rays1,axis=1)/(np.linalg.norm(rays0,axis=1)*np.linalg.norm(rays1,axis=1))
        parallax=np.degrees(np.arccos(np.clip(cosine,-1,1)))
        height,width=self.gray.shape
        cells=set((min(3,int(x/width*4)),min(2,int(y/height*3))) for x,y in self.points)
        difference=rotation_degrees(model['rotation'].T@self.rotation)
        self.gates.update(bootstrap_landmarks=len(self.landmarks),
                          bootstrap_median_parallax_degrees=float(np.median(parallax)),
                          occupied_grid_cells=len(cells),rotation_model_difference_degrees=difference)
        rejection=('v2-too-few-landmarks' if len(self.landmarks)<40 else
                   'v2-insufficient-parallax' if np.median(parallax)<2 else
                   'v2-insufficient-image-coverage' if len(cells)<6 else
                   'v2-rotation-model-disagreement' if difference>3 else None)
        if rejection:
            for name,value in before.items():setattr(self,name,value)
            return False,rejection
        self.pending=dict(start_clock=self.current_clock,valid_frames=0)
        self.bootstrap_ids=set(int(value) for value in self.feature_ids)
        return True,'v2-provisional-bootstrap'

    def _track_pose(self):
        mapped_before=int(np.isfinite(self.landmarks[:,0]).sum())
        previous=self.rotation.copy()
        ok,reason,count=super()._track_pose()
        if not ok:return ok,reason,count
        step=rotation_degrees(self.rotation@previous.T)
        survivors=len(self.bootstrap_ids.intersection(int(value) for value in self.feature_ids))
        self.gates.update(pnp_inliers=count,mapped_before=mapped_before,
                          bootstrap_landmarks_remaining=survivors,rotation_step_degrees=step)
        if count<30 or count/max(1,mapped_before)<.7:
            return False,'v2-temporal-inliers-insufficient',count
        if step>10:
            return False,'v2-rotation-step-unqualified',count
        if self.pending is not None and survivors<30:
            return False,'v2-bootstrap-lineage-lost',count
        return True,'v2-pnp-qualified',count

    def accept(self,raw_clock,gray,**source):
        self.gates={}
        # Base validation owns malformed/nonincreasing clock decisions.
        try:self.current_clock=Decimal(raw_clock) if isinstance(raw_clock,str) else None
        except Exception:self.current_clock=None
        result=super().accept(raw_clock,gray,**source)
        if result['state']!='unknown':
            self.consumed_source_watermark=dict(raw_clock=raw_clock,
                clock_domain=source.get('clock_domain','unknown'),
                clock_semantics=source.get('clock_semantics','unknown'),
                source_epoch=source.get('epoch','unknown'),source_frame=source.get('frame','unknown'),
                frame_id=source.get('frame_id'),calibration_identity=self.calibration.identity)
        if result['state']=='tracking' and self.pending is not None:
            if result['reason']!='v2-provisional-bootstrap':
                self.pending['valid_frames']+=1
            elapsed=self.current_clock-self.pending['start_clock']
            self.gates.update(temporal_valid_frames=self.pending['valid_frames'],
                              temporal_elapsed_source_s=float(elapsed))
            if self.pending['valid_frames']>=3 and elapsed>=Decimal('.10'):
                self.pending=None
                result['reason']='v2-temporal-bootstrap-accepted'
            else:
                result.update(state='initializing',reason='v2-provisional-bootstrap',pose=None)
        result.update(consumed_source_watermark=(dict(self.consumed_source_watermark)
                          if self.consumed_source_watermark is not None else None),
                      pose_effective_source_clock_raw=raw_clock if result['pose'] is not None else None,
                      output_delay=dict(future_input_frames=0,backfilled=False,
                                        acquisition_to_publication_wall_ms=None,
                                        session_clock_mapping=None),
                      geometry_gates=dict(self.gates),variant='conservative-v2',
                      qualification='unqualified-experimental-geometry',
                      metric_position=None,walking_heading=None)
        return result
