import os; HERE=os.path.dirname(os.path.abspath(__file__))
"""One light 3D body for the browser: same sculpt, muscle groups as a vertex attribute, monthly shape as morph targets."""
import os
exec(open(HERE+'/fig.py').read())
import gzip
D=os.environ['ANNY_DATA'].rstrip('/')+'/'  # the package's data/mpfb2 folder
from mathutils.kdtree import KDTree
reset(); Z=np.load('fig.npz',allow_pickle=True); C,F=Z['C'],Z['F']; R0=np.load('rest.npz',allow_pickle=True)['C']
def delta(*ts):
    d=np.zeros((19158,3))
    for path,w in ts:
        for l in gzip.open(D+'targets/'+path+'.target.gz','rt'):
            p=l.split()
            if len(p)==4 and p[0][0]!='#': d[int(p[0])]+=w*np.array([float(x) for x in p[1:]])
    return np.stack([d[:,0],-d[:,2],d[:,1]],1)*.1
U='macrodetails/universal-male-young-'
morph={'bodyFat':delta((U+'maxmuscle-maxweight',.75),(U+'maxmuscle-averageweight',-.75),('stomach/stomach-tone-decr',.8)),
 'muscle':delta(*[(f'arms/{s}-upperarm-muscle-incr',.9) for s in 'lr'],*[(f'legs/{s}-upperleg-muscle-incr',.8) for s in 'lr'],('torso/torso-muscle-pectoral-incr',.8),('torso/torso-muscle-dorsi-incr',.7),*[(f'arms/{s}-lowerarm-muscle-incr',.7) for s in 'lr']),
 'shoulders':delta(('torso/measure-shoulder-dist-incr',.55)),'waist':delta(('torso/measure-waist-circ-incr',.5))}
o=make('body',C,F)
masks=np.stack([Z['m_'+g] for g in GROUPS],1); lab=np.where(masks.max(1)>.22,masks.argmax(1)+1,0)
d=o.modifiers.new('d','DECIMATE'); d.ratio=.036; dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); n=len(me.vertices); print('verts',n,'tris',len(me.polygons))
P2=np.empty(n*3); me.vertices.foreach_get('co',P2); P2=P2.reshape(-1,3)
kd=KDTree(len(C)); [kd.insert(Vector(c),i) for i,c in enumerate(C)]; kd.balance(); near=np.array([kd.find(Vector(p))[1] for p in P2])
exec("""
V=[]
for l in open(D+'3dobjs/base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
""")
src=open(HERE+'/body.py').read().split("P=np.stack")[0].split("def target")[1]; V=np.array(V); exec("def target"+src); P=np.stack([V[:,0],-V[:,2],V[:,1]],1)*.1
kb=KDTree(13380); [kb.insert(Vector(P[i]),i) for i in range(13380)]; kb.balance()
q=[kb.find_n(Vector(R0[i]),4) for i in near]; I=np.array([[x[1] for x in z] for z in q]); W=1/(np.array([[x[2] for x in z] for z in q])+.003)**2; W/=W.sum(1,keepdims=True)
b=bpy.data.objects.new('figure',me); bpy.data.objects.remove(o); bpy.context.scene.collection.objects.link(b)
for l in range(3): pass
M=masks[near]; i1=np.where(M.max(1)>.02,M.argmax(1)+1,0)
c=me.color_attributes.new('muscle','FLOAT_COLOR','POINT'); col=np.zeros((n,4),np.float32); col[:,0]=i1/16; col[:,1]=np.clip(M.max(1),0,1); col[:,2]=0; col[:,3]=1; c.data.foreach_set('color',col.ravel())
b.shape_key_add(name='Basis')
for k,dl in morph.items():
    s=b.shape_key_add(name=k); s.value=0; dv=(dl[:13380][I]*W[:,:,None]).sum(1); s.data.foreach_set('co',(P2+dv).astype(np.float32).ravel()); print(k,round(float(np.abs(dv).max()),4))
for p in me.polygons: p.use_smooth=True
fn=np.cross(C[F[:,2]]-C[F[:,0]],C[F[:,3]]-C[F[:,1]]); nn=np.zeros((len(C),3))
for k in range(4):
    for a in range(3): nn[:,a]+=np.bincount(F[:,k],fn[:,a],minlength=len(C))
nn/=np.linalg.norm(nn,axis=1,keepdims=True).clip(1e-9); me.normals_split_custom_set_from_vertices(nn[near].tolist())
bpy.context.view_layer.objects.active=b; b.select_set(True)
bpy.ops.export_scene.gltf(filepath='web/figure.glb',export_format='GLB',use_selection=True,export_morph=True,export_morph_normal=False,export_normals=True,export_texcoords=False,export_materials='NONE',export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True,export_active_vertex_color_when_no_material=True)
import os; print(os.path.getsize('web/figure.glb')//1024,'kB')
