"""Small grid maze router (A*) for WT-1. Two signal layers (F=0, B=1); GND and +3V3 go to inner planes by vias."""
import json, sys, heapq, math, numpy as np
from matplotlib.path import Path
from scipy import ndimage
G=0.05                      # grid pitch, mm
W,H=44.0,48.0
CLR=0.18                    # clearance target (board rule 0.127, keep margin)
VIA_R=0.3; VIA_DRILL=0.3
EDGE=0.5
WIDTH={"VBUS":0.4,"VBAT":0.4,"VSYS":0.4,"GND":0.3,"+3V3":0.3}
DEF_W=0.2
PLANE={"GND","+3V3"}
nx,ny=int(W/G)+1,int(H/G)+1
d=json.load(open(sys.argv[1])); pads=d["pads"]
nets=sorted({p["net"] for p in pads if p["net"]})
nid={n:i+1 for i,n in enumerate(nets)}
# copper owner per layer: 0 free, -1 foreign/no-net copper, k net
own=np.zeros((2,ny,nx),np.int32)
X,Y=np.meshgrid(np.arange(nx)*G,np.arange(ny)*G)
pts=np.c_[X.ravel(),Y.ravel()]
padcells=[]
hard=np.zeros((ny,nx),bool)   # blocked on all layers (edge, holes)
hard[:, :int(EDGE/G)+1]=hard[:, -int(EDGE/G)-1:]=True; hard[:int(EDGE/G)+1,:]=hard[-int(EDGE/G)-1:,:]=True
for p in pads:
    poly=np.array(p["poly"]); 
    if p["hole"] and (p["npth"] or not p["net"]):
        hx,hy,hr=p["hole"]; hard|=(X-hx)**2+(Y-hy)**2<=(hr+0.27)**2
    if len(poly)<3: padcells.append(None); continue
    x0,y0=poly.min(0)-G; x1,y1=poly.max(0)+G
    i0,i1=max(0,int(x0/G)),min(nx,int(x1/G)+2); j0,j1=max(0,int(y0/G)),min(ny,int(y1/G)+2)
    sub=np.c_[X[j0:j1,i0:i1].ravel(),Y[j0:j1,i0:i1].ravel()]
    m=Path(poly).contains_points(sub,radius=G*0.5).reshape(j1-j0,i1-i0)
    if not m.any():
        m=np.zeros_like(m); m[int((p["y"]/G)-j0),int((p["x"]/G)-i0)]=True
    k=nid.get(p["net"],-1)
    for L in p["layers"]:
        v=own[L,j0:j1,i0:i1]; v[m]=np.where(v[m]==0,k,v[m])
    padcells.append((j0,i0,m))
    if p["hole"] and (p["npth"] or not p["net"]):
        hx,hy,hr=p["hole"]; hard|=(X-hx)**2+(Y-hy)**2<=(hr+0.27)**2
allpad=np.zeros((ny,nx),bool)
for pc in padcells:
    if pc: j0,i0,m=pc; allpad[j0:j0+m.shape[0],i0:i0+m.shape[1]]|=m
tracks=[]; vias=[]
def blocked_for(k,hw):
    """cells where a track centre of net k (half width hw) may not go, per layer"""
    r=(hw+CLR)/G
    out=np.zeros((2,ny,nx),bool)
    for L in range(2):
        foreign=(own[L]!=0)&(own[L]!=k)
        dist=ndimage.distance_transform_edt(~foreign)
        out[L]=(dist<=r)
    hd_=ndimage.distance_transform_edt(~hard)
    out|=(hd_<=(hw+0.05)/G)[None]
    return out
def via_ok_mask(k):
    r=(VIA_R+CLR)/G
    m=np.ones((ny,nx),bool)
    for L in range(2):
        foreign=(own[L]!=0)&(own[L]!=k)
        m&=ndimage.distance_transform_edt(~foreign)>r
    m&=ndimage.distance_transform_edt(~allpad)>(VIA_R+0.05)/G
    m&=ndimage.distance_transform_edt(~hard)>(VIA_R+0.05)/G
    vm_=np.zeros((ny,nx),bool)
    for (vx,vy,_) in vias: vm_[int(round(vy/G)),int(round(vx/G))]=True
    if vm_.any(): m&=ndimage.distance_transform_edt(~vm_)>(0.6+0.3)/G
    return m
def stamp_track(path,k,hw):
    for (L,j,i) in path:
        r=int(math.ceil(hw/G))
        jj,ii=np.ogrid[-r:r+1,-r:r+1]; disk=jj**2+ii**2<=(hw/G)**2
        j0,j1=max(0,j-r),min(ny,j+r+1); i0,i1=max(0,i-r),min(nx,i+r+1)
        sub=own[L,j0:j1,i0:i1]; dk=disk[(j0-(j-r)):(j1-(j-r)),(i0-(i-r)):(i1-(i-r))]
        sub[dk&(sub==0)]=k
def stamp_via(j,i,k):
    r=int(math.ceil(VIA_R/G)); jj,ii=np.ogrid[-r:r+1,-r:r+1]; disk=jj**2+ii**2<=(VIA_R/G)**2
    for L in range(2):
        sub=own[L,j-r:j+r+1,i-r:i+r+1]; sub[disk&(sub==0)]=k
DIRS=[(0,1,1),(1,0,1),(0,-1,1),(-1,0,1),(1,1,1.414),(1,-1,1.414),(-1,1,1.414),(-1,-1,1.414)]
VIA_COST=40
def astar(starts,goal_mask,blk,vmask,allow_via=True,goal_any_layer=False,maxexp=3_000_000):
    """starts: list of (L,j,i); goal_mask: (2,ny,nx) bool"""
    gi=np.argwhere(goal_mask)
    if len(gi)==0: return None
    gj=gi[:,1].astype(float); gii=gi[:,2].astype(float)
    cj,ci=gj.mean(),gii.mean()
    def h(j,i): return 0.0
    best={}; pq=[]
    for s in starts:
        best[s]=0; heapq.heappush(pq,(0,0,s,None))
    prev={}
    # heuristic: distance to nearest goal cell via EDT on combined goal
    gm=goal_mask.any(0)
    hd=ndimage.distance_transform_edt(~gm)
    n=0
    while pq:
        f,g,s,pr=heapq.heappop(pq)
        if best.get(s,1e18)<g: continue
        if s in prev: continue
        prev[s]=pr
        L,j,i=s
        if goal_mask[L,j,i]:
            path=[s]
            while prev[path[-1]] is not None: path.append(prev[path[-1]])
            return path[::-1]
        n+=1
        if n>maxexp: return None
        for dj,di,c in DIRS:
            jj,ii=j+dj,i+di
            if 0<=jj<ny and 0<=ii<nx and not blk[L,jj,ii]:
                t=(L,jj,ii); ng=g+c
                if ng<best.get(t,1e18):
                    best[t]=ng; heapq.heappush(pq,(ng+hd[jj,ii],ng,t,s))
        if allow_via and vmask[j,i]:
            t=(1-L,j,i); ng=g+VIA_COST
            if not blk[1-L,j,i] and ng<best.get(t,1e18):
                best[t]=ng; heapq.heappush(pq,(ng+hd[j,i],ng,t,s))
    return None
def pad_cells(idx):
    p=pads[idx]; j0,i0,m=padcells[idx]
    c=np.argwhere(m); return [(L,j0+a,i0+b) for L in p["layers"] for a,b in c]
def record(path,net,hw):
    seg=[]; 
    for a,b in zip(path,path[1:]):
        if a[0]!=b[0]:
            vias.append((a[2]*G,a[1]*G,net)); stamp_via(a[1],a[2],nid[net])
        else: seg.append((a,b))
    for a,b in seg: tracks.append((a[0],a[2]*G,a[1]*G,b[2]*G,b[1]*G,2*hw,net))
    stamp_track(path,nid[net],hw)
fails=[]
# 2) signal nets, shortest first
def span(net):
      xs=[p["x"] for p in pads if p["net"]==net]; ys=[p["y"] for p in pads if p["net"]==net]
      return (max(xs)-min(xs))+(max(ys)-min(ys))
order=sorted([n for n in nets if n not in PLANE],key=span)
if len(sys.argv)>3: 
      first=sys.argv[3].split(","); order=[n for n in first if n in order]+[n for n in order if n not in first]
def route_signals(order):
  for net in order:
      k=nid[net]; hw=WIDTH.get(net,DEF_W)/2
      idxs=[i for i,p in enumerate(pads) if p["net"]==net and padcells[i] is not None]
      if len(idxs)<2: continue
      tree=np.zeros((2,ny,nx),bool)
      for c in pad_cells(idxs[0]): tree[c]=True
      rest=idxs[1:]
      while rest:
          blk=blocked_for(k,hw); vm=via_ok_mask(k)
          # pick nearest remaining pad to tree
          tc=np.argwhere(tree)
          def dist(i): p=pads[i]; return np.min(np.hypot(tc[:,2]*G-p["x"],tc[:,1]*G-p["y"]))
          rest.sort(key=dist); i=rest.pop(0)
          st=pad_cells(i)
          # pad's own cells are never blocked for its own net
          for c in st: blk[c]=False
          tg=tree.copy()
          blk2=blk.copy(); blk2[tg]=False
          path=astar(st,tg,blk2,vm)
          if path is None: fails.append((net,pads[i]["ref"],pads[i]["num"])); continue
          record(path,net,hw)
          for c in path: tree[c]=True
          for c in st: tree[c]=True

early=[n for n in (sys.argv[4].split(",") if len(sys.argv)>4 else []) if n in order]
route_signals(early)
# 1) plane nets: each pad gets a short stub to its own via
for net in ["GND","+3V3"]:
    k=nid[net]; hw=WIDTH[net]/2
    for idx,p in enumerate(pads):
        if p["net"]!=net or padcells[idx] is None: continue
        if p["hole"] and not p["npth"]: continue  # plated through-hole touches planes already
        blk=blocked_for(k,hw); vm=via_ok_mask(k)
        L=p["layers"][0]
        goal=np.zeros((2,ny,nx),bool); goal[L]=vm&~blk[L]
        path=astar(pad_cells(idx),goal,blk,vm,allow_via=False,maxexp=400000)
        if path is None: fails.append((net,p["ref"],p["num"])); continue
        e=path[-1]; record(path,net,hw)
        vias.append((e[2]*G,e[1]*G,net)); stamp_via(e[1],e[2],k)

route_signals([n for n in order if n not in early])
json.dump({"tracks":tracks,"vias":vias,"fails":fails},open(sys.argv[2],"w"))
print("tracks",len(tracks),"vias",len(vias),"fails",fails)
