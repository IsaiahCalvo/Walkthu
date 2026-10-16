"""Original authored v1 fixtures, retained unchanged in geometry and seeds."""
import cv2
import numpy as np
from estimator import Calibration,project
K=np.array([[220.,0,160],[0,220.,120],[0,0,1]])
CAL=Calibration('authored-fixture-not-device',K,np.zeros(5))


def scene(planar=False):
    rng=np.random.default_rng(515)
    pixels=np.array([(x,y) for y in range(20,225,16) for x in range(20,305,16)],dtype=float)
    depth=np.full(len(pixels),5.) if planar else rng.uniform(3,8,len(pixels))
    world=np.column_stack(((pixels[:,0]-160)/220*depth,(pixels[:,1]-120)/220*depth,depth))
    patches=rng.integers(20,256,(len(world),7,7),dtype=np.uint8)
    return world,patches


def render(world,patches,camera_x=0.,rotation=None):
    rotation=np.eye(3) if rotation is None else rotation
    translation=-rotation@np.array([camera_x,0,0])
    pixels,depth=project(world,rotation,translation,K)
    image=np.zeros((240,320),dtype=np.uint8)
    for point,z,patch in zip(pixels,depth,patches):
        x,y=np.rint(point).astype(int)
        if z>0 and 4<=x<316 and 4<=y<236:image[y-3:y+4,x-3:x+4]=patch
    return image
