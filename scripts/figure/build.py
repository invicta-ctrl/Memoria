import os; HERE=os.path.dirname(os.path.abspath(__file__))
exec(open(HERE+'/body.py').read())
from mathutils.kdtree import KDTree
bpy.ops.wm.read_factory_settings(use_empty=True)
VG=json.load(open(D+'mesh_metadata/basemesh_vertex_groups.json'))
def cube(n): a,b=VG[n][0]; return P[a:b+1].mean(0)
J={k:cube('joint-l-'+k) for k in ('shoulder','elbow','hand','upper-leg','knee','ankle')}
rig=json.load(open(D+'rigs/standard/rig.default.json')); W=json.load(open(D+'rigs/standard/weights.default.json'))['weights']
def pos(e):
    s=e['strategy']
    if s=='CUBE': return cube(e['cube_name'])
    if s=='VERTEX': return P[e['vertex_index']]
    if s=='MEAN': return P[e['vertex_indices']].mean(0)
    return np.array(e['default_position'])
bones={n:(pos(b['head']),pos(b['tail']),b['parent'],b['roll']) for n,b in rig.items()}
# --- rest skin, subdivided, head swapped for a plain one, remeshed to one clean surface
o=mesh('src',P[:NB],body); o.modifiers.new('s','SUBSURF').render_levels=2; o.modifiers['s'].levels=2
dg=bpy.context.evaluated_depsgraph_get(); m=o.evaluated_get(dg).to_mesh(); n=len(m.vertices)
S=np.empty(n*3); m.vertices.foreach_get('co',S); S=S.reshape(-1,3); SF=[tuple(p.vertices) for p in m.polygons]
# weights of the subdivided source: nearest base vertices, smoothed by distance
kd=KDTree(NB)
for i in range(NB): kd.insert(Vector(P[i]),i)
kd.balance()
face_head=[n_ for n_ in bones if any(n_.startswith(x) for x in ('eye','jaw','levator','oculi','orbic','oris','risor','special','temporal','tongue'))]
names=[n_ for n_ in bones if n_ not in face_head]; idx={n_:i for i,n_ in enumerate(names)}
BW=np.zeros((NB,len(names)))
for b,l in W.items():
    k=idx.get(b, idx['head'])
    for v,w in l:
        if v<NB: BW[v,k]+=w
BW/=BW.sum(1,keepdims=True).clip(1e-6)
# plain head: an egg that grows out of the neck
keep=[f for f in SF if np.mean([S[i,2] for i in f])<.70 and not (np.mean([S[i,2] for i in f])>.665 and np.mean([S[i,1] for i in f])<-.075)]
used=np.unique(np.concatenate([np.array(f) for f in keep])); re=-np.ones(n,int); re[used]=np.arange(len(used))
bv=[tuple(v) for v in S[used]]; bf=[tuple(re[list(f)]) for f in keep]
def egg():
    vs=[];fs=[];A,B=64,40
    for j in range(B+1):
        th=math.pi*j/B
        for i in range(A):
            ph=2*math.pi*i/A; x=math.sin(th)*math.cos(ph); y=math.sin(th)*math.sin(ph); z=math.cos(th)
            low=max(0,-z); 
            X=x*.077*(1-.24*low**1.5); Y=y*.096*(1-.10*low); Zz=z*(.112 if z>0 else .118)
            vs.append((X,-.052+Y-.018*low,.802+Zz))
    for j in range(B):
        for i in range(A):
            a=j*A+i;b=j*A+(i+1)%A; fs.append((a,a+A,b+A,b))
    return vs,fs
def neck():
    vs=[];fs=[];A,B=48,20
    for j in range(B+1):
        t=j/B; z=.60+.17*t; cy=-.012-.026*t; r=.056-.003*math.sin(math.pi*t)
        for i in range(A):
            ph=2*math.pi*i/A; vs.append((r*math.cos(ph),cy+r*1.04*math.sin(ph),z))
    for j in range(B):
        for i in range(A): a=j*A+i;b=j*A+(i+1)%A; fs.append((a,b,b+A,a+A))
    fs.append(tuple(range(A))[::-1]); fs.append(tuple(B*A+i for i in range(A)))
    return vs,fs
for vs,fs in (egg(),neck()):
    k=len(bv); bv+=vs; bf+=[tuple(i+k for i in f) for f in fs]
u=mesh('u',bv,bf); 
import bmesh
bm=bmesh.new(); bm.from_mesh(u.data); bmesh.ops.holes_fill(bm,edges=[e for e in bm.edges if e.is_boundary],sides=0); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(u.data); bm.free()
r=u.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=.0026; r.use_smooth_shade=True
dg=bpy.context.evaluated_depsgraph_get(); m=u.evaluated_get(dg).to_mesh(); N=len(m.vertices)
C=np.empty(N*3); m.vertices.foreach_get('co',C); C=C.reshape(-1,3); FF=[tuple(p.vertices) for p in m.polygons]
print('remeshed',N,len(FF))
E=neighbours(N,FF)
def normals(co):
    me=bpy.data.meshes.new('t'); me.from_pydata([],[],[]); 
    f=np.array([q for q in FF if len(q)==4]); d1=co[f[:,2]]-co[f[:,0]]; d2=co[f[:,3]]-co[f[:,1]]; fn=np.cross(d1,d2); nn=np.zeros((N,3))
    for k in range(4): 
        for a in range(3): nn[:,a]+=np.bincount(f[:,k],fn[:,a],minlength=N)
    return nn/np.linalg.norm(nn,axis=1,keepdims=True).clip(1e-9)
sm=lambda a,b,x: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
C=smooth(C,E,N,6,.6)
jm=sm(.60,.68,C[:,2])*(1-sm(.74,.80,C[:,2])); C=smooth(C,E,N,60,.6,jm)
hm=sm(.70,.78,C[:,2]); C=smooth(C,E,N,25,.6,hm)
# weights on the new surface
kd=KDTree(NB)
BB=[i for i in range(NB)]
for i in BB: kd.insert(Vector(P[i]),i)
kd.balance(); WW=np.zeros((N,len(names)))
near=[kd.find_n(Vector(c),4) for c in C]
I=np.array([[q[1] for q in z] for z in near]); Dd=np.array([[q[2] for q in z] for z in near]); w=1/(Dd+.002)**2; w/=w.sum(1,keepdims=True)
WW=(BW[I]*w[:,:,None]).sum(1); WW=smooth(WW,E,N,0) if False else WW
for _ in range(6):
    acc=np.stack([np.bincount(E[0],WW[E[1],k],minlength=N) for k in range(WW.shape[1])],1)/E[2][:,None]; WW=.5*WW+.5*acc
WW/=WW.sum(1,keepdims=True)
np.savez_compressed('rest.npz',C=C,F=np.array([q for q in FF if len(q)==4]),W=WW,names=np.array(names))
json.dump({k:(list(map(float,a)),list(map(float,b)),p,r) for k,(a,b,p,r) in bones.items() if k in names},open('bones.json','w'))
json.dump({k:list(map(float,v)) for k,v in J.items()},open('joints.json','w'))
print('ok',WW.shape)
