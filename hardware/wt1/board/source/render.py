import trimesh, numpy as np, matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
from mpl_toolkits.mplot3d.art3d import Poly3DCollection
def load(n): return trimesh.load(f"out/case/{n}.stl")
base,lid,clip=load("wt1-case-base"),load("wt1-case-lid"),load("wt1-belt-clip")
Zb=1.6+5.2+0.8
board=trimesh.creation.box((44,53.7,1.0)); board.apply_translation((22,(48-5.7)/2,Zb+0.5))
module=trimesh.creation.box((18,25.5,3.1)); module.apply_translation((22,7.05,Zb+1+1.55))
bat=trimesh.creation.box((34,50,5)); bat.apply_translation((23,21.2,1.6+2.6))
def draw(ax,m,c,a=1.0,dz=0):
    v=m.vertices.copy(); v[:,2]+=dz
    n=m.face_normals; Lg=np.array([0.4,-0.5,0.8]); Lg/=np.linalg.norm(Lg)
    k=0.45+0.55*np.clip(n@Lg,0,1)
    cols=np.c_[np.outer(k,c),np.full(len(k),a)]
    pc=Poly3DCollection(v[m.faces]); pc.set_facecolor(cols); pc.set_edgecolor('none'); ax.add_collection3d(pc)
fig=plt.figure(figsize=(14,7))
for k,(elev,az,expl) in enumerate([(30,-60,22),(55,-90,0)]):
    ax=fig.add_subplot(1,2,k+1,projection="3d")
    if expl:
        draw(ax,base,(0.85,0.85,0.88)); draw(ax,bat,(0.3,0.5,0.8),dz=0)
        draw(ax,board,(0.1,0.5,0.25),dz=expl*0.5); draw(ax,module,(0.75,0.75,0.75),dz=expl*0.5)
        draw(ax,lid,(0.95,0.6,0.25),0.9,dz=expl); draw(ax,clip,(0.3,0.3,0.3),dz=-8)
    else:
        draw(ax,base,(0.85,0.85,0.88)); draw(ax,lid,(0.95,0.6,0.25)); draw(ax,clip,(0.3,0.3,0.3))
    ax.set_xlim(-8,52); ax.set_ylim(-10,52); ax.set_zlim(-20,40); ax.view_init(elev,az); ax.set_box_aspect((60,62,60)); ax.axis("off")
plt.tight_layout(); plt.savefig("case.png",dpi=110)
