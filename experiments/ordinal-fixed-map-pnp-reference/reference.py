"""MIT. Cached EPNP-RANSAC/LM plus unselected SQPNP alternatives; no analytic truth read."""
import argparse,json
from pathlib import Path
import cv2
import numpy as np
from common import inputs,write

def pose(r,t):
    R,_=cv2.Rodrigues(r)
    if not np.isfinite(R).all()or not np.isfinite(t).all():raise ValueError('nonfinite-reference-pose')
    return {'R':R.reshape(-1).tolist(),'t':np.asarray(t).reshape(3).tolist()}
def main():
    q=argparse.ArgumentParser();q.add_argument('output',type=Path);a=q.parse_args()
    if cv2.__version__!='4.12.0'or np.__version__!='2.2.6':raise ValueError('cached-reference-version')
    cv2.setNumThreads(1);data,seal=inputs(a.output);rows=[]
    for c in data['cases']:
        cv2.setRNGSeed(504);pairs=c['pairs'];obj=np.asarray([p['world']for p in pairs],dtype=np.float64);img=np.asarray([p['image']for p in pairs],dtype=np.float64)
        K=np.asarray(c['model']['K'],dtype=np.float64).reshape(3,3);dist=np.zeros((4,1),dtype=np.float64)
        record={'id':c['id'],'inputPairs':len(pairs),'inputRemovedBeforeRANSAC':0,'status':'unknown-unattempted','inlierIds':[],
            'referenceConvergenceCertificate':None,'referencePoseIsNotPortableAcceptance':True,'genericAlternatives':[]}
        try:
            ok,r,t,idx=cv2.solvePnPRansac(obj,img,K,dist,useExtrinsicGuess=False,iterationsCount=100,reprojectionError=2.,confidence=.99,flags=cv2.SOLVEPNP_EPNP)
            if not ok or idx is None:record['status']='no-RANSAC-pose-returned'
            else:
                chosen=np.asarray(idx).reshape(-1).astype(int)
                if len(chosen)<4 or len(set(chosen.tolist()))!=len(chosen)or np.any(chosen<0)or np.any(chosen>=len(pairs)):raise ValueError('exact-RANSAC-inlier-index-domain')
                record['ransacPose']=pose(r,t);record['inlierIds']=[pairs[i]['id']for i in chosen];record['inlierDenominator']=len(pairs)
                # No new correspondence selection: refine ONLY actual RANSAC inliers.
                r,t=cv2.solvePnPRefineLM(obj[chosen],img[chosen],K,dist,r,t,criteria=(cv2.TERM_CRITERIA_COUNT|cv2.TERM_CRITERIA_EPS,12,1e-9))
                record.update(status='finite-reference-pose-returned-not-VO-qualified',refinedPose=pose(r,t),refinementInputCount=len(chosen),refinementInputSource='exact-RANSAC-inliers')
        except(AttributeError,cv2.error,ValueError)as error:
            record.update(status='unknown-reference-method-or-degeneracy',exceptionType=type(error).__name__)
        try:
            # Independent FULL-COHORT ambiguity diagnostic; never pick by analytic pose.
            result=cv2.solvePnPGeneric(obj,img,K,dist,flags=cv2.SOLVEPNP_SQPNP)
            if len(result)!=4:raise ValueError('unsupported-generic-return-shape')
            count,rvecs,tvecs,_=result
            if len(rvecs)!=len(tvecs)or int(count)!=len(rvecs):raise ValueError('generic-pose-count')
            record['genericAlternatives']=[{'index':i,**pose(r,t)}for i,(r,t)in enumerate(zip(rvecs,tvecs))]
            record['genericStatus']='returned-SQPNP-full-cohort-alternatives'if count else'no-generic-pose-returned'
            record['multiplePoseAmbiguity']=int(count)>1
            record['singleReturnedCandidateIsNotGlobalUniquenessProof']=True
        except(AttributeError,cv2.error,ValueError)as error:
            record.update(genericStatus='unknown-unsupported-or-degenerate',genericExceptionType=type(error).__name__,multiplePoseAmbiguity=None)
        rows.append(record)
    value={'schema':'walkthu-OpenCV-EPNP-RANSAC-LM-SQPNP-fixed-map-results/v1','input_sha256':seal['inputs']['sha256'],'truthFileOpened':False,'cases':rows,
        'methods':{'robust':'SOLVEPNP_EPNP+RANSAC(seed504,100,2px,.99)+LM(COUNT|EPS,12,1e-9)','ambiguity':'SOLVEPNP_SQPNP on full original cohort; alternatives retained unsorted/unselected','threads':1}}
    p=write(a.output/'opencv-results.json',value);write(a.output/'opencv-seal.json',{**p,'input_sha256':seal['inputs']['sha256'],'truthFileOpened':False});print('sealed-OpenCV-fixed-map-predictions11')
if __name__=='__main__':main()
