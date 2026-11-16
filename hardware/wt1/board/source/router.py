"""Small grid maze router (A*) for WT-1. Two signal layers (F=0, B=1); GND and +3V3 go to inner planes by vias.
Usage: router.py pads.json routes.json [nets to route before the plane stubs, comma separated]
Env: ROUTE_RIPS (default 400) = how many rip-up retries in all; ROUTE_ROUNDS (default 4) = extra rounds for nets still open.
The antenna-reserve end (y >= design.ANT_Y) has no planes, so GND and +3V3 pads there run a track out to a via above it."""
import json, sys, os, heapq, math, time, numpy as np
from matplotlib.path import Path
from scipy import ndimage
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design
G=0.05                      # grid pitch, mm
W,H=44.0,48.0
CLR=0.18                    # clearance target (board rule 0.127, keep margin)
VIA_R=0.3; VIA_DRILL=0.3
EDGE=0.5
# 0.3 mm is the widest track that still clears the neighbours of a 0.5 mm-pitch QFN pad; good for about 1 A on an outer layer
WIDTH={"VBUS":0.3,"VBAT":0.3,"VSYS":0.3,"MOTOR_N":0.3,"GND":0.25,"+3V3":0.25}
DEF_W=0.2
PLANE=["GND","+3V3"]
ANT_Y=design.ANT_Y-0.5       # plane vias must sit above this line (planes stop at ANT_Y - 0.3)
VIA_COST=40
nx,ny=int(W/G)+1,int(H/G)+1
d=json.load(open(sys.argv[1])); pads=d["pads"]
nets=sorted({p["net"] for p in pads if p["net"]})
nid={n:i+1 for i,n in enumerate(nets)}
X,Y=np.meshgrid(np.arange(nx)*G,np.arange(ny)*G)
has_plane=(Y<=ANT_Y)
# ---- fixed copper: pads, holes, board edge ----
own0=np.zeros((2,ny,nx),np.int32)     # copper owner per layer: 0 free, -1 foreign/no-net copper, k net
padcells=[]
hard=np.zeros((ny,nx),bool)           # blocked on all layers (edge, holes)
hard[:, :int(EDGE/G)+1]=hard[:, -int(EDGE/G)-1:]=True; hard[:int(EDGE/G)+1,:]=hard[-int(EDGE/G)-1:,:]=True
# footprint keep-out areas: no track or via may enter; pad cells closer than KO_M to one are not used as track starts
KO_M=0.15
ko=np.zeros((2,ny,nx),bool)
for z in d.get("keepouts",[]):
    poly=np.array(z["poly"]); m=Path(poly).contains_points(np.c_[X.ravel(),Y.ravel()],radius=0).reshape(ny,nx)
    for L in z["layers"]: ko[L]|=m
ko_dist=np.array([ndimage.distance_transform_edt(~ko[L]) if ko[L].any() else np.full((ny,nx),1e6) for L in range(2)])   # in cells
ko_near=ko_dist<=KO_M/G
for p in pads:
    poly=np.array(p["poly"])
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
        v=own0[L,j0:j1,i0:i1]; v[m]=np.where(v[m]==0,k,v[m])
    if len(p["layers"])==1:
        m2=m&~ko_near[p["layers"][0],j0:j1,i0:i1]
        if m2.any(): m=m2
    padcells.append((j0,i0,m))
allpad=np.zeros((ny,nx),bool)
for pc in padcells:
    if pc: j0,i0,m=pc; allpad[j0:j0+m.shape[0],i0:i0+m.shape[1]]|=m
hard_dist=ndimage.distance_transform_edt(~hard)
allpad_dist=ndimage.distance_transform_edt(~allpad)
# exposed pads with their own plated thermal vias (same part, same pad number) already touch the planes
pth_same={(p["ref"],p["num"],p["net"]) for p in pads if p["hole"] and not p["npth"] and p["net"]}
DIRS=[(0,1,1),(1,0,1),(0,-1,1),(-1,0,1),(1,1,1.414),(1,-1,1.414),(-1,1,1.414),(-1,-1,1.414)]

class Board:
    def __init__(s):
        s.own=own0.copy(); s.trk=np.zeros((2,ny,nx),np.int32); s.tracks=[]; s.vias=[]; s.viamap=np.zeros((ny,nx),bool); s.fails=[]
    def win(s,cells,margin):
        """window (j0,j1,i0,i1) around a list of (L,j,i) cells; margin in mm; None = whole board"""
        if margin is None: return (0,ny,0,nx)
        js=[c[1] for c in cells]; is_=[c[2] for c in cells]; m=int(margin/G)
        return (max(0,min(js)-m),min(ny,max(js)+m+1),max(0,min(is_)-m),min(nx,max(is_)+m+1))
    def _grow(s,w,r):
        j0,j1,i0,i1=w; r=int(math.ceil(r))+2
        J0,J1,I0,I1=max(0,j0-r),min(ny,j1+r),max(0,i0-r),min(nx,i1+r)
        return (J0,J1,I0,I1),(slice(j0-J0,j1-J0),slice(i0-I0,i1-I0))
    def blocked_for(s,k,hw,w):
        """cells in window w where a track centre of net k (half width hw) may not go, per layer"""
        r=(hw+CLR)/G; (J0,J1,I0,I1),crop=s._grow(w,r); j0,j1,i0,i1=w
        out=np.zeros((2,j1-j0,i1-i0),bool)
        for L in range(2):
            sub=s.own[L,J0:J1,I0:I1]; foreign=(sub!=0)&(sub!=k)
            out[L]=(ndimage.distance_transform_edt(~foreign)<=r)[crop]
        out|=(hard_dist[j0:j1,i0:i1]<=(hw+0.05)/G)[None]
        out|=ko_dist[:,j0:j1,i0:i1]<=(hw+0.03)/G
        return out
    def via_ok(s,k,w,extra=0.0):
        """extra > 0 keeps the via that much further from other nets, so a track can still pass between"""
        r=(VIA_R+CLR+extra)/G; (J0,J1,I0,I1),crop=s._grow(w,max(r,18)); j0,j1,i0,i1=w
        m=np.ones((j1-j0,i1-i0),bool)
        for L in range(2):
            sub=s.own[L,J0:J1,I0:I1]; foreign=(sub!=0)&(sub!=k)
            m&=(ndimage.distance_transform_edt(~foreign)>r)[crop]
        m&=allpad_dist[j0:j1,i0:i1]>(VIA_R+0.05)/G
        m&=hard_dist[j0:j1,i0:i1]>(VIA_R+0.05)/G
        m&=(ko_dist[:,j0:j1,i0:i1]>(VIA_R+0.03)/G).all(0)
        vm=s.viamap[J0:J1,I0:I1]
        if vm.any(): m&=(ndimage.distance_transform_edt(~vm)>(0.6+0.3)/G)[crop]
        return m
    def stamp_track(s,path,k,hw):
        r=int(math.ceil(hw/G)); jj,ii=np.ogrid[-r:r+1,-r:r+1]; disk=jj**2+ii**2<=(hw/G)**2
        for (L,j,i) in path:
            j0,j1=max(0,j-r),min(ny,j+r+1); i0,i1=max(0,i-r),min(nx,i+r+1)
            sub=s.own[L,j0:j1,i0:i1]; dk=disk[(j0-(j-r)):(j1-(j-r)),(i0-(i-r)):(i1-(i-r))]
            f=dk&(sub==0); sub[f]=k; s.trk[L,j0:j1,i0:i1][f]=k
    def add_via(s,j,i,net):
        k=nid[net]; s.vias.append((i*G,j*G,net)); s.viamap[j,i]=True
        r=int(math.ceil(VIA_R/G)); jj,ii=np.ogrid[-r:r+1,-r:r+1]; disk=jj**2+ii**2<=(VIA_R/G)**2
        for L in range(2):
            sub=s.own[L,j-r:j+r+1,i-r:i+r+1]; f=disk&(sub==0); sub[f]=k; s.trk[L,j-r:j+r+1,i-r:i+r+1][f]=k
    def record(s,path,net,hw):
        for a,b in zip(path,path[1:]):
            if a[0]!=b[0]: s.add_via(a[1],a[2],net)
            else: s.tracks.append((a[0],a[2]*G,a[1]*G,b[2]*G,b[1]*G,2*hw,net))
        s.stamp_track(path,nid[net],hw)

def rip(B,net):
    """take every track and via of a signal net off the board"""
    k=nid[net]; m=B.trk==k; B.own[m]=0; B.trk[m]=0
    B.tracks=[t for t in B.tracks if t[6]!=net]; B.vias=[v for v in B.vias if v[2]!=net]
    B.viamap[:]=False
    for x,y,_ in B.vias: B.viamap[int(round(y/G)),int(round(x/G))]=True
    B.fails=[f for f in B.fails if f[0]!=net]
PLANE_IDS=None
def rip_search(B,k,hw,st,goal_fn,w,allow_via=True):
    """like a normal search, but tracks of other signal nets may be crossed at a cost; returns (path, nets to rip)"""
    r=(hw+CLR)/G; (J0,J1,I0,I1),crop=B._grow(w,max(r,(VIA_R+CLR)/G)); j0,j1,i0,i1=w
    own=B.own[:,J0:J1,I0:I1]; trk=B.trk[:,J0:J1,I0:I1]
    soft=(trk!=0)&(trk!=k)&~np.isin(trk,PLANE_IDS)
    fixed=(own!=0)&(own!=k)&~soft
    blk=np.zeros((2,j1-j0,i1-i0),bool); pen=np.zeros((2,j1-j0,i1-i0),np.float32); vm=np.ones((j1-j0,i1-i0),bool)
    for L in range(2):
        blk[L]=(ndimage.distance_transform_edt(~fixed[L])<=r)[crop]
        pen[L]=np.where((ndimage.distance_transform_edt(~soft[L])<=r)[crop],60.0,0.0) if soft[L].any() else 0.0
        vm&=(ndimage.distance_transform_edt(~fixed[L])>(VIA_R+CLR)/G)[crop]
    blk|=(hard_dist[j0:j1,i0:i1]<=(hw+0.05)/G)[None]; blk|=ko_dist[:,j0:j1,i0:i1]<=(hw+0.03)/G
    vm&=(ko_dist[:,j0:j1,i0:i1]>(VIA_R+0.03)/G).all(0)
    vm&=allpad_dist[j0:j1,i0:i1]>(VIA_R+0.05)/G; vm&=hard_dist[j0:j1,i0:i1]>(VIA_R+0.05)/G
    ls=local(st,w)
    for c in ls: blk[c]=False
    goal=goal_fn(w,blk,vm)
    blk[goal]=False
    path=astar(ls,goal,blk,vm,allow_via=allow_via,maxexp=700000,pen=pen)
    if path is None: return None,[]
    path=glob(path,w)
    mark=np.zeros((2,ny,nx),bool); rr=(max(hw,VIA_R)+CLR)/G+1
    for a,b in zip(path,path[1:]):
        mark[a]=True; mark[b]=True
        if a[0]!=b[0]: mark[:,a[1],a[2]]=True
    js=[c[1] for c in path]; is_=[c[2] for c in path]; m=int(rr)+3
    a0,a1,b0,b1=max(0,min(js)-m),min(ny,max(js)+m),max(0,min(is_)-m),min(nx,max(is_)+m)
    vict=set()
    for L in range(2):
        near=ndimage.distance_transform_edt(~mark[L,a0:a1,b0:b1])<=rr
        t=B.trk[L,a0:a1,b0:b1][near]
        vict|=set(np.unique(t).tolist())
    vict-={0,k}; vict-=set(PLANE_IDS)
    inv={v:n for n,v in nid.items()}
    return path,[inv[v] for v in vict]

def astar(starts,goal_mask,blk,vmask,allow_via=True,maxexp=3_000_000,pen=None):
    """all arrays are window-local; starts: list of (L,j,i); goal_mask, blk: (2,h,w) bool; vmask: (h,w) bool"""
    if not goal_mask.any(): return None
    h_,w_=vmask.shape
    hd=ndimage.distance_transform_edt(~goal_mask.any(0))
    best={}; pq=[]; prev={}
    for s in starts:
        best[s]=0; heapq.heappush(pq,(0,0,s,None))
    n=0
    while pq:
        f,g,s,pr=heapq.heappop(pq)
        if best.get(s,1e18)<g or s in prev: continue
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
            if 0<=jj<h_ and 0<=ii<w_ and not blk[L,jj,ii]:
                t=(L,jj,ii); ng=g+c+(pen[L,jj,ii] if pen is not None else 0)
                if ng<best.get(t,1e18):
                    best[t]=ng; heapq.heappush(pq,(ng+hd[jj,ii],ng,t,s))
        if allow_via and vmask[j,i]:
            t=(1-L,j,i); ng=g+VIA_COST+(pen[1-L,j,i] if pen is not None else 0)
            if not blk[1-L,j,i] and ng<best.get(t,1e18):
                best[t]=ng; heapq.heappush(pq,(ng+hd[j,i],ng,t,s))
    return None

def pad_cells(idx):
    p=pads[idx]; j0,i0,m=padcells[idx]
    c=np.argwhere(m); return [(L,j0+a,i0+b) for L in p["layers"] for a,b in c]
def local(cells,w): return [(L,j-w[0],i-w[2]) for (L,j,i) in cells if w[0]<=j<w[1] and w[2]<=i<w[3]]
def glob(path,w): return [(L,j+w[0],i+w[2]) for (L,j,i) in path]

def route_signal(B,net,ripq=None):
    k=nid[net]; hw=WIDTH.get(net,DEF_W)/2
    idxs=[i for i,p in enumerate(pads) if p["net"]==net and padcells[i] is not None]
    if len(idxs)<2: return
    tree=np.zeros((2,ny,nx),bool)
    for c in pad_cells(idxs[0]): tree[c]=True
    rest=idxs[1:]
    while rest:
        tc=np.argwhere(tree)
        def dist(i): p=pads[i]; return np.min(np.hypot(tc[:,2]*G-p["x"],tc[:,1]*G-p["y"]))
        rest.sort(key=dist); i=rest.pop(0); p=pads[i]
        st=pad_cells(i)
        near=tc[np.argmin(np.hypot(tc[:,2]*G-p["x"],tc[:,1]*G-p["y"]))]
        path=None
        for margin in (4.0,12.0):            # search near the straight line first, then wider
            w=B.win(st+[tuple(near)],margin)
            blk=B.blocked_for(k,hw,w); vm=B.via_ok(k,w)
            tg=tree[:,w[0]:w[1],w[2]:w[3]]
            ls=local(st,w)
            for c in ls: blk[c]=False        # the pad's own cells are never blocked for its own net
            blk[tg]=False
            path=astar(ls,tg,blk,vm,maxexp=500000)
            if path is not None: path=glob(path,w); break
        if path is None and ripq is not None:
            w=B.win(st+[tuple(near)],12.0)
            path,vict=rip_search(B,k,hw,st,lambda w,blk,vm: tree[:,w[0]:w[1],w[2]:w[3]].copy(),w)
            if path is not None:
                for v in vict: rip(B,v); ripq.append(v)
        if path is None: B.fails.append((net,p["ref"],p["num"])); continue
        B.record(path,net,hw)
        for c in path: tree[c]=True
        for c in st: tree[c]=True

def route_planes(B,first=(),only=None,ripq=None):
    """each GND / +3V3 pad gets a short stub to a via into its plane, or joins a stub that already has one"""
    for net in PLANE:
        k=nid[net]; hw=WIDTH[net]/2
        ptree=np.zeros((2,ny,nx),bool)        # stubs and vias already tied to the plane
        todo=[i for i,p in enumerate(pads) if p["net"]==net and padcells[i] is not None]
        todo.sort(key=lambda i:((pads[i]["ref"],pads[i]["num"]) not in first, pads[i]["y"]>ANT_Y, pads[i]["y"]))
        if only is not None:                  # second round: rebuild what is already tied, then do only the listed pads
            ptree=(B.trk==k)
            todo=[i for i in todo if (net,pads[i]["ref"],pads[i]["num"]) in only]
        for idx in todo:
            p=pads[idx]
            if p["hole"] and not p["npth"]: continue        # plated through-hole touches planes already
            if (p["ref"],p["num"],p["net"]) in pth_same: continue
            L=p["layers"][0]; inres=p["y"]>ANT_Y; st=pad_cells(idx); path=None
            tries=[(3.0,DEF_W+CLR),(3.0,0.0),(8.0,0.0)] if not inres else [(8.0,DEF_W+CLR),(12.0,0.0)]
            for margin,extra in tries:        # first try a via that leaves a routing channel beside it
                w=B.win(st,margin); blk=B.blocked_for(k,hw,w); ls=local(st,w)
                for c in ls: blk[c]=False
                hp=has_plane[w[0]:w[1],w[2]:w[3]]
                vm=B.via_ok(k,w,extra)&hp
                goal=ptree[:,w[0]:w[1],w[2]:w[3]].copy()
                if inres:                    # no planes here: may change layer on the way out
                    goal[0]|=vm&~blk[0]; goal[1]|=vm&~blk[1]
                    path=astar(ls,goal,blk,B.via_ok(k,w),allow_via=True,maxexp=500000)
                else:
                    goal[L]|=vm&~blk[L]; goal[1-L]=False
                    path=astar(ls,goal,blk,vm,allow_via=False,maxexp=400000)
                if path is not None: path=glob(path,w); break
            if path is None and ripq is not None:
                w=B.win(st,10.0)
                def gf(w,blk,vm,L=L,inres=inres):
                    g=ptree[:,w[0]:w[1],w[2]:w[3]].copy(); v=vm&has_plane[w[0]:w[1],w[2]:w[3]]
                    if inres: g[0]|=v&~blk[0]; g[1]|=v&~blk[1]
                    else: g[L]|=v&~blk[L]; g[1-L]=False
                    return g
                path,vict=rip_search(B,k,hw,st,gf,w,allow_via=inres)
                if path is not None:
                    for v in vict: rip(B,v); ripq.append(v)
            if path is None: B.fails.append((net,p["ref"],p["num"])); continue
            e=path[-1]; joined=bool(ptree[e]); B.record(path,net,hw)
            if not joined: B.add_via(e[1],e[2],net)
            for c in path: ptree[c]=True
            if not joined:
                r=int(VIA_R/G); ptree[:,e[1]-r:e[1]+r+1,e[2]-r:e[2]+r+1]|=(B.own[:,e[1]-r:e[1]+r+1,e[2]-r:e[2]+r+1]==k)

def span(net):
    xs=[p["x"] for p in pads if p["net"]==net]; ys=[p["y"] for p in pads if p["net"]==net]
    return (max(xs)-min(xs))+(max(ys)-min(ys))
signals=sorted([n for n in nets if n not in PLANE],key=span)     # shortest first
early=[n for n in (sys.argv[3].split(",") if len(sys.argv)>3 else []) if n in signals]
PLANE_IDS=[nid[n] for n in PLANE]
t0=time.time(); B=Board()
for n in early: route_signal(B,n)
route_planes(B)
for n in signals:
    if n not in early: route_signal(B,n)
print(f"first pass: tracks {len(B.tracks)} vias {len(B.vias)} fails {B.fails} ({time.time()-t0:.0f} s)",flush=True)
# rip-up and retry: a failed connection may push other signal tracks aside; those nets are then routed again
queue=[]; seen=set()
for f in B.fails:
    if f[0] not in PLANE and f[0] not in queue: queue.append(f[0])
pl=[f for f in B.fails if f[0] in PLANE]; B.fails=[f for f in B.fails if f[0] not in PLANE]
if pl: route_planes(B,only=set(pl),ripq=queue)

budget=int(os.environ.get("ROUTE_RIPS","400")); count={}
# A net may push others aside only 6 times per round. If nets are still open when the queue runs dry,
# start a new round from those nets with the counts cleared (ROUTE_ROUNDS extra rounds, default 4).
rounds=int(os.environ.get("ROUTE_ROUNDS","4"))
while True:
    while queue and budget>0:
        n=queue.pop(0); budget-=1; count[n]=count.get(n,0)+1
        rip(B,n); q2=[]
        route_signal(B,n,ripq=q2 if count[n]<=6 else None)
        for v in q2:
            if v not in queue: queue.append(v)
        print(f"  retry {n}: pushed aside {q2}; open {[f for f in B.fails]}; queue {len(queue)}",flush=True)
    if not B.fails or rounds<=0 or budget<=0: break
    rounds-=1; count={}
    queue=list(dict.fromkeys(f[0] for f in B.fails if f[0] not in PLANE))
    if not queue: break
    print(f"  new round for {queue}",flush=True)
json.dump({"tracks":B.tracks,"vias":B.vias,"fails":B.fails},open(sys.argv[2],"w"))
print("tracks",len(B.tracks),"vias",len(B.vias),"fails",B.fails, f"({time.time()-t0:.0f} s)")
