"""Builds Memoria's own anatomy figure from the CC0 MakeHuman base (as shipped by the `anny` package, data/mpfb2)."""
import bpy, json, gzip, math, os, numpy as np
from mathutils import Matrix, Vector, Quaternion, Euler
D=os.environ['ANNY_DATA'].rstrip('/')+'/'  # the package's data/mpfb2 folder
V=[];F=[];G=[];cur=None
for l in open(D+'3dobjs/base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): cur=l[2:].strip()
    elif l.startswith('f '): F.append([int(p.split('/')[0])-1 for p in l.split()[1:]]); G.append(cur)
V=np.array(V)
def target(path,w):
    for l in gzip.open(D+'targets/'+path+'.target.gz','rt'):
        p=l.split()
        if len(p)==4 and p[0][0]!='#': V[int(p[0])]+=w*np.array([float(x) for x in p[1:]])
M='macrodetails/'
target(M+'caucasian-male-young',1/3);target(M+'african-male-young',1/3);target(M+'asian-male-young',1/3)
target(M+'universal-male-young-maxmuscle-averageweight',.65);target(M+'universal-male-young-maxmuscle-minweight',.35)
target(M+'proportions/male-young-maxmuscle-averageweight-idealproportions',.8)
for s in 'lr':
    target(f'arms/{s}-upperarm-muscle-incr',.25);target(f'arms/{s}-upperarm-shoulder-muscle-incr',.3)
    target(f'arms/{s}-lowerarm-muscle-incr',.25);target(f'legs/{s}-upperleg-muscle-incr',.2);target(f'legs/{s}-lowerleg-muscle-incr',.35)
target('torso/torso-muscle-pectoral-incr',.35);target('torso/torso-muscle-dorsi-incr',.35);target('stomach/stomach-tone-incr',.9)
P=np.stack([V[:,0],-V[:,2],V[:,1]],1)*.1
body=[f for f,g in zip(F,G) if g=='body']; tights=[f for f,g in zip(F,G) if g=='helper-tights']
NB=13380
def mesh(name,co,faces):
    m=bpy.data.meshes.new(name); m.from_pydata([tuple(c) for c in co],[],faces); m.update()
    o=bpy.data.objects.new(name,m); bpy.context.scene.collection.objects.link(o); return o
def neighbours(n,faces):
    a=[];b=[]
    for f in faces:
        for i in range(len(f)): a+= [f[i],f[(i+1)%len(f)]]; b+=[f[(i+1)%len(f)],f[i]]
    e=np.unique(np.array([a,b]).T,axis=0); return e[:,0],e[:,1],np.bincount(e[:,0],minlength=n).clip(1)
def smooth(co,ei,n,it,w=1.0,mask=None):
    a,b,d=ei
    for _ in range(it):
        s=np.stack([np.bincount(a,co[b,k],minlength=n) for k in range(3)],1)/d[:,None]
        co=co+(s-co)*(w if mask is None else (w*mask)[:,None])
    return co
