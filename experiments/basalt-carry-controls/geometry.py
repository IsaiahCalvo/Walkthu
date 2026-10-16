"""Original ideal fixture geometry, not a position estimator or device API."""
import math
import numpy as np

G=np.array([0.,0.,-9.81])
CASES=['stationary-yaw','stationary-roll','straight-fixed','straight-yaw','straight-yaw-roll','co-rotated-basis','wrong-gravity','wrong-frame','empty-visual','lost-visual']

def rx(a):
 c,s=math.cos(a),math.sin(a);return np.array([[1.,0,0],[0,c,-s],[0,s,c]])
def rz(a):
 c,s=math.cos(a),math.sin(a);return np.array([[c,-s,0],[s,c,0],[0,0,1.]])
Q=rz(math.pi/2)
def hat(w):
 x,y,z=w;return np.array([[0,-z,y],[z,0,-x],[-y,x,0]])
def motion(case,t):
 if case not in CASES:raise ValueError('Unknown case')
 stationary=case.startswith('stationary')
 yaw=0. if case in ['stationary-roll','straight-fixed'] else math.pi/2
 roll=math.pi/3 if case=='stationary-roll' else math.pi/4 if case in CASES[4:] else 0.
 u=max(0.,t-1.);s=min(1.,u/5);S=10*s**3-15*s**4+6*s**5;dS=(30*s*s-60*s**3+30*s**4)/5 if 0<u<5 else 0.
 psi,phi=yaw*S,roll*S;R=rz(psi)@rx(phi)
 p=np.array([0. if stationary else .25*(u-math.sin(u)),0.,0.]);v=np.array([0. if stationary else .25*(1-math.cos(u)),0.,0.]);a=np.array([0. if stationary else .25*math.sin(u),0.,0.])
 gyro=np.array([roll*dS,yaw*dS*math.sin(phi),yaw*dS*math.cos(phi)])
 force=R.T@(a+G)if case=='wrong-gravity'else a-G if case=='wrong-frame'else R.T@(a-G)
 if case=='co-rotated-basis':R=R@Q;gyro=Q.T@gyro;force=Q.T@force
 return R,p,v,a,gyro,force

def qmatrix(q):
 q=np.asarray(q,dtype=float);norm=np.linalg.norm(q)
 if q.shape!=(4,)or not np.isfinite(q).all()or abs(norm-1)>1e-6:raise ValueError('Quaternion')
 w,x,y,z=q/norm
 return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def quaternion(R):
 # Symmetric eigen formulation avoids trace-only singularity at 180 degrees.
 a=R
 K=np.array([[a[0,0]-a[1,1]-a[2,2],a[1,0]+a[0,1],a[2,0]+a[0,2],a[2,1]-a[1,2]],[a[1,0]+a[0,1],a[1,1]-a[0,0]-a[2,2],a[2,1]+a[1,2],a[0,2]-a[2,0]],[a[2,0]+a[0,2],a[2,1]+a[1,2],a[2,2]-a[0,0]-a[1,1],a[1,0]-a[0,1]],[a[2,1]-a[1,2],a[0,2]-a[2,0],a[1,0]-a[0,1],a.trace()]])/3
 _,vectors=np.linalg.eigh(K);x,y,z,w=vectors[:,-1];q=np.array([w,x,y,z]);return q if w>=0 else -q
def transform(entry):
 T=np.eye(4);T[:3,:3]=qmatrix([entry['qw'],entry['qx'],entry['qy'],entry['qz']]);T[:3,3]=[entry['px'],entry['py'],entry['pz']];return T
def entry(T):
 w,x,y,z=quaternion(T[:3,:3]);return dict(px=float(T[0,3]),py=float(T[1,3]),pz=float(T[2,3]),qw=float(w),qx=float(x),qy=float(y),qz=float(z))
def affine(parameters,accel):
 b=np.asarray(parameters[:3]);M=np.zeros((3,3))
 if accel:M[:,0]=parameters[3:6];M[1,1]=parameters[6];M[2,1]=parameters[7];M[2,2]=parameters[8]
 else:M[:,:]=np.asarray(parameters[3:]).reshape((3,3),order='F')
 return b,np.eye(3)+M
def raw(parameters,desired,accel):
 bias,A=affine(parameters,accel);return np.linalg.solve(A,desired+bias)
def project(points,k):
 x,y,z=points.T;r2=x*x+y*y;d1=np.sqrt(r2+z*z);xi,alpha=k['xi'],k['alpha'];w1=(1-alpha)/alpha if alpha>.5 else alpha/(1-alpha);w2=(w1+xi)/math.sqrt(2*w1*xi+xi*xi+1)
 valid=z>-w2*d1;kk=xi*d1+z;denom=alpha*np.sqrt(r2+kk*kk)+(1-alpha)*kk
 with np.errstate(divide='ignore',invalid='ignore'):pixels=np.column_stack([k['fx']*x/denom+k['cx'],k['fy']*y/denom+k['cy']])
 return pixels,valid&np.isfinite(pixels).all(axis=1)
def unproject(pixels,k):
 mx=(pixels[:,0]-k['cx'])/k['fx'];my=(pixels[:,1]-k['cy'])/k['fy'];r2=mx*mx+my*my;alpha,xi=k['alpha'],k['xi'];mz=(1-alpha*alpha*r2)/(alpha*np.sqrt(1-(2*alpha-1)*r2)+1-alpha);scale=(mz*xi+np.sqrt(mz*mz+(1-xi*xi)*r2))/(mz*mz+r2)
 return np.column_stack([scale*mx,scale*my,scale*mz-xi])
