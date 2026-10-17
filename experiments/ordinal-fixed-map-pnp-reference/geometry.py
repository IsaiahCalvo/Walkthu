"""MIT. Analytic arbitrary-gauge pose / ALL-cohort cheirality and reprojection diagnostics."""
import math
import numpy as np

def metrics(pose,pairs,K,target=None):
    R=np.asarray(pose['R'],dtype=np.float64).reshape(3,3);t=np.asarray(pose['t'],dtype=np.float64).reshape(3)
    if not np.isfinite(R).all()or not np.isfinite(t).all():return{'status':'unknown-nonfinite-pose'}
    X=np.asarray([p['world']for p in pairs],dtype=np.float64);uv=np.asarray([p['image']for p in pairs],dtype=np.float64);q=(R@X.T).T+t
    K=np.asarray(K,dtype=np.float64).reshape(3,3);projected=(K@q.T).T;good=np.isfinite(projected).all(axis=1)&(np.abs(projected[:,2])>1e-12)
    errors=np.full(len(pairs),np.inf);errors[good]=np.linalg.norm(projected[good,:2]/projected[good,2:]-uv[good],axis=1)
    positive=np.isfinite(q).all(axis=1)&(q[:,2]>.01);fit=positive&(errors<=2.);values=errors[np.isfinite(errors)]
    out={'status':'authored-fixed-map-gauge-diagnostic','fullInputDenominator':len(pairs),'positiveDepthAllInputs':int(positive.sum()),'positiveDepthReprojection2pxAllInputs':int(fit.sum()),
        'reprojectionAllFinite':{'count':len(values),'medianPx':float(np.median(values))if len(values)else None,'maxPx':float(values.max())if len(values)else None},
        'analyticPoseAuthority':target is not None,'metresError':None,'scaleFit':False,'rotationFit':False}
    if target is not None:
        truthR=np.asarray(target['R']).reshape(3,3);trutht=np.asarray(target['t']);cos=float((np.trace(R.T@truthR)-1)/2)
        out.update(rotationErrorDeg=math.degrees(math.acos(max(-1.,min(1.,cos)))),maxRotationElementError=float(np.abs(R-truthR).max()),
            translationErrorUnitBaselineGauge=float(np.linalg.norm(t-trutht)),maxTranslationElementErrorUnitBaselineGauge=float(np.abs(t-trutht).max()))
    return out
