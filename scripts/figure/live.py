"""The live 3D figure: sculpt -> light skinned body and shorts, a small skeleton, our own motions -> src/figure/live.glb.

    python -I go.py build.py && python -I go.py sculpt.py && python -I go.py live.py

Everything is worked out in Blender's axes (z up, faces -y, its left is +x); the writer turns it to glTF's at the end.
Joints have no rest rotation (only the grips do), so a joint's rotation is the turn from the rest pose, in world axes."""
import bpy, bmesh, json, math, struct, io
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from PIL import Image

OUT=HERE+'../../src/figure/live.glb'
GROUPS=['chest','back','shoulders','biceps','triceps','forearms','core','glutes','quads','hamstrings','calves']
BASE_TRIS=21000; TEX=1536; FIBRE_TEX=1024
LEG=.95; BROAD=.022; HEIGHT=1.78   # the sculpt reads long in the leg and narrow in the shoulder beside the references
FPS=24

def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def unit(v): v=np.asarray(v,float); return v/max(np.linalg.norm(v),1e-9)
def units(v): return v/np.linalg.norm(v,axis=-1,keepdims=True).clip(1e-9)

def edges_of(Tr):
    e=np.unique(np.sort(np.concatenate([Tr[:,[0,1]],Tr[:,[1,2]],Tr[:,[2,0]]]),axis=1),axis=0)
    return np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]]
def relax(v,E,n,it,w=.5,mask=None):
    a,b=E; d=np.bincount(a,minlength=n).clip(1)[:,None]
    for _ in range(it):
        av=np.stack([np.bincount(a,v[b,k],minlength=n) for k in range(v.shape[1])],1)/d
        v=v+(av-v)*(w if mask is None else w*mask[:,None])
    return v
# ------------------------------------------------------------------ the sculpt, re-proportioned
Z=np.load('fig.npz'); C=Z['C'].astype(float); F=Z['F']; W0=Z['W']; names=list(Z['names'])
FIB=Z['fib']; ALO=Z['alo']; MASK=np.stack([Z['m_'+g] for g in GROUPS],1)
B={n:(np.array(h),np.array(t),p) for n,(h,t,p,r) in json.load(open('bones.json')).items()}
ARM_BONES=('shoulder01','upperarm','lowerarm','wrist','metacarpal','finger')
armw=sum(W0[:,i] for i,n in enumerate(names) if n.startswith(ARM_BONES))
CROTCH=.06
def warp(p,arm):
    """Shorter legs, a little more shoulder; then feet on z=0 and the wanted height. The same for skin and joints."""
    p=p.copy(); g=np.maximum(arm,ss(.22,.50,p[:,2])*(1-ss(.62,.70,p[:,2])))
    p[:,0]+=np.sign(p[:,0])*BROAD*np.clip(np.abs(p[:,0])/.2,0,1)*g
    low=p[:,2]<CROTCH; p[low,2]=CROTCH+(p[low,2]-CROTCH)*LEG
    return p
def build_up(C):
    """Beside the references the sculpt is slight in neck, head, shoulders and arms. Metres in the sculpt's own space."""
    Tr=np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]]]); fn=np.cross(C[Tr[:,1]]-C[Tr[:,0]],C[Tr[:,2]]-C[Tr[:,0]]); N=np.zeros_like(C)
    for k in range(3): np.add.at(N,Tr[:,k],fn)
    N=units(N); P_=np.abs(C); P_[:,1]=C[:,1]; P_[:,2]=C[:,2]; grow=np.zeros(len(C))
    def along(a,b,t0,t1):
        u=b-a; t=np.clip(((P_-a) @ u)/(u @ u),t0,t1); return np.linalg.norm(P_-a-t[:,None]*u,axis=1)
    j=json.load(open('joints.json')); sh,el,hd_=(np.array(j[k]) for k in ('shoulder','elbow','hand'))
    bump=lambda at,r,mm: mm/1000*np.exp(-(np.linalg.norm(P_-at,axis=1)/r)**4)
    # shoulder caps: round, and tapering into the arm, never a ledge over it
    grow+=.0125*np.exp(-(along(sh+(sh-el)*.02,el,0,.22)/.082)**2)*(.35+.65*armw)
    grow+=.0120*np.exp(-(along(sh,el,.35,.80)/.080)**4)*armw            # upper arm
    grow+=.0085*np.exp(-(along(el,hd_,.08,.52)/.070)**4)*armw           # forearm
    grow+=bump(np.array([.105,-.11,.50]),.08,6)*(1-armw)                # chest
    grow+=bump(np.array([.15,.035,.41]),.09,5)*(1-armw)                 # lats
    grow+=bump(np.array([.125,-.02,-.10]),.15,5)*(1-armw)               # thighs
    C=C+N*grow[:,None]
    # traps: the slope from neck to shoulder stands higher
    C[:,2]+=.021*np.exp(-((P_[:,0]-.080)/.060)**2-((C[:,1]-.0)/.065)**2-((C[:,2]-.625)/.042)**2)
    # a narrower waist (the arms hang clear of it)
    C[:,0]*=1-.055*np.exp(-((C[:,2]-.245)/.085)**2)*(1-ss(.05,.3,armw))
    # a thicker neck, a broader rounder head
    nk=ss(.60,.66,C[:,2])*(1-ss(.72,.78,C[:,2])); hd=ss(.715,.775,C[:,2]); axis=-.022-.028*hd
    sx=1+.22*nk+.10*hd; sy=1+.14*nk+.05*hd
    # the head is an egg without a face: iron out what is left of jaw and chin
    top=np.nonzero(C[:,2]>.66)[0]; re_=-np.ones(len(C),int); re_[top]=np.arange(len(top)); part=re_[Tr[np.all(C[Tr,2]>.66,1)]]
    C[top]=relax(C[top],edges_of(part),len(top),220,.6,ss(.70,.76,C[top,2]))
    C[:,0]*=sx; C[:,1]=axis+(C[:,1]-axis)*sy
    C[:,2]-=.012*ss(.66,.74,C[:,2])   # and a little lower
    return C
C=build_up(C); C=warp(C,armw); FLOOR=C[:,2].min(); SCALE=HEIGHT/(C[:,2].max()-FLOOR)
C=(C-[0,0,FLOOR])*SCALE
def wj(p,bone):
    p=np.array(p,float); p[2]-=.012*float(ss(.66,.74,p[2]))
    return (warp(np.array([p]),np.array([1.0 if bone.startswith(ARM_BONES) else 0.0]))[0]-[0,0,FLOOR])*SCALE
H={n:wj(h,n) for n,(h,t,p) in B.items()}; T={n:wj(t,n) for n,(h,t,p) in B.items()}

# ------------------------------------------------------------------ the small skeleton
JOINTS=[('hips',None,H['spine05']),('spine','hips',H['spine04']),('chest','spine',H['spine02']),('neck','chest',H['neck01']),('head','neck',H['head'])]
MERGE={'hips':['root','pelvis','spine05'],'spine':['spine04','spine03'],'chest':['spine02','spine01','breast'],'neck':['neck'],'head':['head']}
for s in 'LR':
    JOINTS+=[(f'clavicle.{s}','chest',H[f'clavicle.{s}']),(f'upperarm.{s}',f'clavicle.{s}',H[f'upperarm01.{s}']),
        (f'deltoid.{s}',f'clavicle.{s}',H[f'upperarm01.{s}']),(f'upperarm2.{s}',f'upperarm.{s}',H[f'upperarm02.{s}']),
        (f'forearm.{s}',f'upperarm2.{s}',H[f'lowerarm01.{s}']),(f'twist.{s}',f'forearm.{s}',H[f'lowerarm02.{s}']),(f'hand.{s}',f'twist.{s}',H[f'wrist.{s}']),
        (f'thumb1.{s}',f'hand.{s}',H[f'finger1-2.{s}']),(f'thumb2.{s}',f'thumb1.{s}',H[f'finger1-3.{s}']),
        (f'index1.{s}',f'hand.{s}',H[f'finger2-1.{s}']),(f'index2.{s}',f'index1.{s}',H[f'finger2-2.{s}']),
        (f'fingers1.{s}',f'hand.{s}',(H[f'finger3-1.{s}']+H[f'finger4-1.{s}'])/2),(f'fingers2.{s}',f'fingers1.{s}',(H[f'finger3-2.{s}']+H[f'finger4-2.{s}'])/2),
        (f'thigh.{s}','hips',H[f'upperleg01.{s}']),(f'shin.{s}',f'thigh.{s}',H[f'lowerleg01.{s}']),(f'foot.{s}',f'shin.{s}',H[f'foot.{s}'])]
    for k,v in (('clavicle',['clavicle']),('deltoid',['shoulder01']),('upperarm',['upperarm01']),('upperarm2',['upperarm02']),('forearm',['lowerarm01']),('twist',['lowerarm02']),
                ('hand',['wrist','metacarpal','finger1-1']),('thumb1',['finger1-2']),('thumb2',['finger1-3']),('index1',['finger2-1']),('index2',['finger2-2','finger2-3']),
                ('fingers1',['finger3-1','finger4-1','finger5-1']),('fingers2',['finger3-2','finger3-3','finger4-2','finger4-3','finger5-2','finger5-3']),
                ('thigh',['upperleg']),('shin',['lowerleg']),('foot',['foot','toe'])):
        MERGE[f'{k}.{s}']=[x+'|'+s for x in v]
    JOINTS.append((f'grip.{s}',f'hand.{s}',None))
JN=[j[0] for j in JOINTS]; J={n:i for i,n in enumerate(JN)}; PARENT=[J[p] if p else -1 for _,p,_ in JOINTS]
def small(n):
    base,_,side=n.partition('.')
    for k,v in MERGE.items():
        for q in v:
            q,_,s=q.partition('|')
            if base.startswith(q) and (not s or s==side): return J[k]
    raise KeyError(n)
W=np.zeros((len(C),len(JN)))
for i,n in enumerate(names): W[:,small(n)]+=W0[:,i]

# the fist: where the handle sits and how it lies, from the rest hand
def hand_frame(s):
    wrist=H[f'wrist.{s}']; kn=(H[f'finger2-1.{s}']+H[f'finger3-1.{s}']+H[f'finger4-1.{s}']+H[f'finger5-1.{s}'])/4
    across=unit(H[f'finger2-1.{s}']-H[f'finger5-1.{s}']); d=kn-wrist; d=unit(d-across*(d @ across))
    n=unit(np.cross(d,across)); n=n if n @ np.array([-1 if s=='L' else 1,0,-.3])>0 else -n
    return dict(wrist=wrist,d=d,across=across,n=n,grip=kn+n*.026-d*.012)
HAND={s:hand_frame(s) for s in 'LR'}
REST=np.array([p if p is not None else HAND[n[-1]]['grip'] for n,_,p in JOINTS])

# ------------------------------------------------------------------ rotations
def rot(axis,deg):
    a=unit(axis); t=math.radians(deg); K=np.array([[0,-a[2],a[1]],[a[2],0,-a[0]],[-a[1],a[0],0]])
    return np.eye(3)+math.sin(t)*K+(1-math.cos(t))*K @ K
def frame(d,h):
    d=unit(d); h=unit(h-d*(h @ d)); return np.stack([d,h,np.cross(d,h)],1)
def align(d0,h0,d1,h1): return frame(d1,h1) @ frame(d0,h0).T
def arc(a,b,f=1.0):
    a=unit(a); b=unit(b); x=np.cross(a,b); s=np.linalg.norm(x)
    return np.eye(3) if s<1e-7 else rot(x,f*math.degrees(math.atan2(s,a @ b)))
def quat(M):
    """(x,y,z,w) of a rotation matrix."""
    q=Vector((0,0,0)); from mathutils import Matrix
    q=Matrix(M.tolist()).to_quaternion(); return np.array([q.x,q.y,q.z,q.w])
def qmat(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])

def two_bone(root,target,l1,l2,pole):
    """Where the middle joint goes so that the end reaches the target, bent towards the pole."""
    d=target-root; L=np.linalg.norm(d); u=d/L; L=min(L,(l1+l2)*.9999)
    a=(l1*l1-l2*l2+L*L)/(2*L); h=math.sqrt(max(l1*l1-a*a,0)); p=unit(pole-u*(pole @ u))
    return root+u*a+p*h, root+u*L

FWD=np.array([0,-1.0,0]); UP=np.array([0,0,1.0]); DOWN=-UP
def limb(a,b,c,fwd):
    """Rest lengths, directions and hinge of a two-part limb."""
    d1=REST[J[b]]-REST[J[a]]; d2=REST[J[c]]-REST[J[b]]
    h=np.cross(d1,d2)
    if np.linalg.norm(h)<.02*np.linalg.norm(d1)*np.linalg.norm(d2) or h @ np.cross(d1,fwd)<0: h=np.cross(d1,fwd)
    return dict(l1=np.linalg.norm(d1),l2=np.linalg.norm(d2),d1=unit(d1),d2=unit(d2),h=unit(h))
ARM={s:limb(f'upperarm.{s}',f'forearm.{s}',f'hand.{s}',FWD) for s in 'LR'}
LEGS={s:limb(f'thigh.{s}',f'shin.{s}',f'foot.{s}',FWD) for s in 'LR'}   # the knee's elbow points forward, so it bends back
for s in 'LR':
    l=LEGS[s]; l['h']=unit(np.cross(l['d1'],-FWD))

# ------------------------------------------------------------------ poses and motions, as plain data
# Every number is what a coach would say: degrees at a joint, metres the hips drop. Keys are (share of the clip, values).
MOTIONS={
 'stand':dict(sec=4.0,base=dict(stance=.145,toes=7,drop=.004,lean=1,abduct=13,flex=2,elbow=14,supinate=0,grip=.28,breath=0,arms='free'),
   keys=[(0,{}),(.45,{'breath':1}),(.55,{'breath':1}),(1,{})]),
 'squat':dict(sec=4.0,base=dict(stance=.215,toes=17,drop=.012,lean=4,breath=0,grip=1,arms='bar'),
   keys=[(0,{}),(.07,{'breath':1}),(.53,{'drop':.47,'lean':40,'breath':1}),(.60,{'drop':.47,'lean':40,'breath':1}),(.90,{'breath':.2}),(1,{})]),
 'curl':dict(sec=3.4,base=dict(stance=.165,toes=8,drop=.006,lean=1,abduct=11,flex=0,elbow=12,supinate=1,grip=1,breath=0,arms='free'),
   keys=[(0,{}),(.34,{'elbow':136,'flex':12,'breath':1,'lean':-1}),(.43,{'elbow':136,'flex':12,'breath':1,'lean':-1}),(.95,{}),(1,{})]),
}
def pose_at(m,t):
    keys=[(k,{**m['base'],**v}) for k,v in m['keys']]
    for (a,p),(b,q) in zip(keys,keys[1:]):
        if a<=t<=b:
            u=(t-a)/(b-a) if b>a else 0; u=u*u*(3-2*u)
            return {k:(v if isinstance(v,str) else v+(q[k]-v)*u) for k,v in p.items()}
    return keys[-1][1]

def solve(p):
    """A pose -> world rotation and place of every joint."""
    R=[None]*len(JN); P=[None]*len(JN)
    def put(n,Rw=None,at=None):
        i=J[n]; q=PARENT[i]
        P[i]=at if at is not None else P[q]+R[q] @ (REST[i]-REST[q]); R[i]=Rw if Rw is not None else R[q].copy()
    lean=p['lean']; br=p['breath']
    X=(1,0,0)   # + tips forward
    hips_r=rot(X,lean*.72)
    drop=p['drop']
    def trunk(hy):
        put('hips',hips_r,at=REST[J['hips']]+np.array([0,hy,-drop]))
        put('spine',rot(X,lean*.90)); put('chest',rot(X,lean-br*2.2))
        put('neck',rot(X,lean*.45-br*.5)); put('head',rot(X,lean*.12))
    ankle_y=(REST[J['foot.L']][1]+REST[J['foot.R']][1])/2
    BAR=REST[J['chest']]+np.array([0,.105,.205])*SCALE   # on the upper back
    trunk(0)
    if p['arms']=='bar':
        # keep the bar over the middle of the foot, so its path is upright
        hy=(ankle_y-.055)-(P[J['chest']]+R[J['chest']] @ (BAR-REST[J['chest']]))[1]; trunk(hy)
    else:
        # hips go back over the heels as far as the lean asks
        trunk((ankle_y-.015)-REST[J['hips']][1]+math.sin(math.radians(lean))*.02)
    for s,sg in (('L',1),('R',-1)):
        put(f'thigh.{s}',np.eye(3))
        hip=P[J[f'thigh.{s}']]; yaw=rot(UP,sg*p['toes']); l=LEGS[s]
        ankle=np.array([sg*p['stance'],REST[J[f'foot.{s}']][1],REST[J[f'foot.{s}']][2]])
        pole=unit(yaw @ FWD+np.array([sg*.06,0,0]))
        knee,end=two_bone(hip,ankle,l['l1'],l['l2'],pole)
        h=unit(np.cross(pole,end-hip))
        if h @ l['h']<0: h=-h
        put(f'thigh.{s}',align(l['d1'],l['h'],knee-hip,h),at=hip)
        put(f'shin.{s}',align(l['d2'],l['h'],end-knee,h)); put(f'foot.{s}',yaw)
    for s,sg in (('L',1),('R',-1)):
        a=ARM[s]; hf=HAND[s]
        if p['arms']=='bar':
            put(f'clavicle.{s}',R[J['chest']] @ rot(UP,sg*9) @ rot((0,1,0),sg*2))
            put(f'upperarm.{s}'); sh=P[J[f'upperarm.{s}']]; ch=R[J['chest']]
            bar=P[J['chest']]+ch @ (BAR-REST[J['chest']])
            hd=unit(ch @ np.array([-sg*.18,.10,1.0])); pn=unit(ch @ np.array([0,-1.0,.12]))
            pn=unit(pn-hd*(pn @ hd)); Rh=align(hf['d'],hf['n'],hd,pn)
            target=bar+np.array([sg*.47,0,0])
            wrist=target-Rh @ (hf['grip']-hf['wrist'])
            elbow,end=two_bone(sh,wrist,a['l1'],a['l2'],ch @ np.array([sg*.85,.05,-1.0]))
            u=unit(elbow-sh); f=unit(end-elbow)
        else:
            put(f'clavicle.{s}',R[J['chest']] @ rot((0,1,0),-sg*br*2.0))
            put(f'upperarm.{s}'); ch=R[J['chest']]
            side=np.array([sg*1.0,0,0])
            u=rot((0,1,0),-sg*p['abduct']) @ DOWN; u=rot(X,-p['flex']) @ u
            front=unit(FWD-u*(FWD @ u)); e=math.radians(p['elbow'])
            f=u*math.cos(e)+front*math.sin(e)
            out=unit(side-f*(side @ f))
            f=unit(f+out*.13*p['supinate']*max(math.cos(e*.62),0))   # carrying angle: the hands clear the thighs
            u=ch @ u; f=ch @ f
            elbow=None
        h=np.cross(u,f)
        if np.linalg.norm(h)<.03: h=np.cross(u,R[J['chest']] @ FWD)
        h=unit(h)
        # the whole turn of the humerus in one place wrings the shoulder: the top swings and takes part of it,
        # the lower upper arm takes all of it, and the deltoid goes halfway with the clavicle
        Ru=align(a['d1'],a['h'],u,h); Rc=R[J[f'clavicle.{s}']]; Rs=arc(Rc @ a['d1'],u) @ Rc
        q=quat(Ru @ Rs.T); turn=(2*math.atan2(q[:3] @ u,q[3])+math.pi)%(2*math.pi)-math.pi
        put(f'upperarm.{s}',rot(u,math.degrees(turn)*.4) @ Rs); put(f'upperarm2.{s}',Ru)
        qc=quat(Rc); qa=quat(R[J[f'upperarm.{s}']]); qa=qa if qa @ qc>0 else -qa
        put(f'deltoid.{s}',qmat(unit(qc*.3+qa*.7)),at=P[J[f'upperarm.{s}']])
        put(f'forearm.{s}',align(a['d2'],a['h'],f,h))
        if p['arms']!='bar':
            # palm: faces the thigh when hanging (neutral), forward and up when supinated
            inward=R[J['chest']] @ np.array([-sg*1.0,0,0]); supine=unit(np.cross(f,h))   # towards the inside of the bend
            sn=p['supinate']; pn=unit(inward*(1-sn)+supine*sn-inward*.0)
            hd=unit(f); pn=unit(pn-hd*(pn @ hd)); Rh=align(hf['d'],hf['n'],hd,pn)
        # the forearm takes its share of the hand's turn about its own length
        Rf=R[J[f'forearm.{s}']]; Q=Rf.T @ Rh; q=quat(Q); axis=a['d2']; proj=axis*(q[:3] @ axis)
        tw=np.array([*proj,q[3]]); tw/=np.linalg.norm(tw)
        if tw[3]<0: tw=-tw
        ang=2*math.atan2(tw[:3] @ axis,tw[3])
        put(f'twist.{s}',Rf @ rot(axis,math.degrees(ang)*.62)); put(f'hand.{s}',Rh)
        g=p['grip']; ax=unit(np.cross(hf['d'],hf['n']))
        for k,(a1,a2) in (('index',(62,88)),('fingers',(72,95))):
            Fr=R[J[f'hand.{s}']] @ rot(ax,a1*g); put(f'{k}1.{s}',Fr); put(f'{k}2.{s}',Fr @ rot(ax,a2*g))
        t1=unit(H[f'finger1-3.{s}']-H[f'finger1-2.{s}']); t2=unit(T[f'finger1-3.{s}']-H[f'finger1-3.{s}'])
        g1=unit(hf['grip']+hf['n']*.030+hf['across']*.012-H[f'finger1-2.{s}'])
        A1=arc(t1,g1,.85*g); put(f'thumb1.{s}',R[J[f'hand.{s}']] @ A1)
        A2=arc(A1 @ t2,unit(hf['n']*.3-hf['across']+hf['d']*.6),.55*g); put(f'thumb2.{s}',R[J[f'hand.{s}']] @ A2 @ A1)
        put(f'grip.{s}')
    return R,P

# ------------------------------------------------------------------ skinning, as the browser does it
def skin(V,Wt,R,P):
    out=np.zeros_like(V)
    for i in np.nonzero(Wt.sum(0))[0]: out+=Wt[:,i:i+1]*((V-REST[i]) @ R[i].T+P[i])
    return out
def blend_matrix(Wt,R): return np.einsum('vj,jab->vab',Wt,np.stack(R))
def qmul(a,b):
    ax,ay,az,aw=a.T; bx,by,bz,bw=b.T
    return np.stack([aw*bx+ax*bw+ay*bz-az*by,aw*by-ax*bz+ay*bw+az*bx,aw*bz+ax*by-ay*bx+az*bw,aw*bw-ax*bx-ay*by-az*bz],-1)
def skin_dq(V,Wt,R,P):
    """Dual quaternion skinning: keeps the volume at a bent joint. Used only to make the corrective shapes."""
    qr=np.stack([quat(r) for r in R]); t=np.stack([P[i]-R[i] @ REST[i] for i in range(len(R))])
    qd=.5*qmul(np.c_[t,np.zeros(len(t))],qr)
    lead=qr[Wt.argmax(1)]; sign=np.sign(lead @ qr.T); sign[sign==0]=1
    a=(Wt*sign) @ qr; b=(Wt*sign) @ qd; n=np.linalg.norm(a,axis=1,keepdims=True); a/=n; b/=n
    conj=a*[-1,-1,-1,1]; tr=2*qmul(b,conj)[:,:3]
    x,y,z,w=a.T; u=a[:,:3]
    rv=V+2*np.cross(u,np.cross(u,V)+w[:,None]*V)
    return rv+tr

# ------------------------------------------------------------------ the light mesh
def tris_of(F): return np.concatenate([F[:,[0,1,2]],F[:,[0,2,3]]])
TH=tris_of(F)
def vnormals(V,Tr):
    fn=np.cross(V[Tr[:,1]]-V[Tr[:,0]],V[Tr[:,2]]-V[Tr[:,0]]); n=np.zeros_like(V)
    for k in range(3):
        for a in range(3): n[:,a]+=np.bincount(Tr[:,k],fn[:,a],minlength=len(V))
    return units(n)
NH=vnormals(C,TH); EH=edges_of(TH)
# the lit area: the sculpt's mask is the square of each belly's height, too patchy to light, so take it back and spread it a little
MASK=np.clip(np.sqrt(relax(MASK,EH,len(C),4,.6))*1.12,0,1)
# The front of the thigh and the belly each light as one muscle: the sculpt's separate heads leave islands.
def inside_poly(q,pts):
    pts=np.array(pts); d=np.full(len(q),9.0); ins=np.zeros(len(q),bool)
    for a,b in zip(pts,np.roll(pts,-1,0)):
        ab=b-a; t=np.clip(((q-a) @ ab)/(ab @ ab),0,1); d=np.minimum(d,np.linalg.norm(q-a-t[:,None]*ab,axis=1))
        ins^=((a[1]>q[:,1])!=(b[1]>q[:,1]))&(q[:,0]<(b[0]-a[0])*(q[:,1]-a[1])/(b[1]-a[1]+1e-12)+a[0])
    return np.where(ins,d,-d)
ABS=[wj([x,0,z],'spine')[[0,2]] for x,z in ((0,.095),(.045,.135),(.100,.200),(.142,.265),(.152,.325),(.148,.385),(.112,.412),(.055,.412),(0,.404))]
ABS=ABS+[np.array([-x,z]) for x,z in ABS[-2:0:-1]]
def belly(p):
    """Metres inside the outline of the abdomen, seen from the front."""
    return inside_poly(p[:,[0,2]],ABS)
def thigh(p):
    """Metres inside the front of the thigh, and fibre coordinates across and along it."""
    d=np.full(len(p),-1.0); across=np.zeros(len(p)); along=np.zeros(len(p))
    for s,sg in (('L',1),('R',-1)):
        i=np.nonzero(sg*p[:,0]>0)[0]; hip=H[f'upperleg01.{s}']; u=H[f'lowerleg01.{s}']-hip; L=np.linalg.norm(u); u=u/L
        front=unit(FWD_-u*(FWD_ @ u)); side=np.cross(u,front); side=side if side[0]*sg>0 else -side
        r=p[i]-hip; t=r @ u/L; perp=r-np.outer(r @ u,u); phi=np.degrees(np.arctan2(perp @ side,perp @ front)); rad=np.linalg.norm(perp,axis=1)
        half=104*(1-.50*ss(.62,.90,t)); d_phi=np.radians(half-np.abs(phi-12))*rad.clip(.04,.1)
        d_t=np.minimum((t-.03)*L,(.91-t)*L+.02*np.cos(np.radians(phi)))
        d[i]=np.where(rad<.17,np.minimum(d_phi,d_t),-1)
        across[i]=np.radians(phi-12)*.085*(1-.38*ss(.35,1.0,t)); along[i]=t*L
    return d,across,along
FWD_=np.array([0,-1.0,0])
legw=sum(W0[:,i] for i,nm in enumerate(names) if nm.startswith(('upperleg','lowerleg01','pelvis')))
cm=ss(-.004,.024,belly(C))*ss(.60,.20,NH[:,1])*(1-ss(.10,.40,armw))
qm=ss(-.004,.028,thigh(C)[0])*ss(.2,.6,legw)
MASK*=(1-ss(0,.35,np.maximum(cm,qm)))[:,None]
MASK[:,GROUPS.index('core')]=np.maximum(MASK[:,GROUPS.index('core')],cm); MASK[:,GROUPS.index('quads')]=np.maximum(MASK[:,GROUPS.index('quads')],qm)
# fibres run at one spacing on every muscle: rescale the sculpt's two coordinates by how fast each changes on the skin
def rate(v,group):
    a,b=EH; same=(group[a]==group[b])&(group[a]>0); g=np.abs(v[a]-v[b])/np.linalg.norm(C[a]-C[b],axis=1).clip(1e-6)
    out=np.ones(len(C))
    for k in range(1,len(GROUPS)+1):
        s=same&(group[a]==k)
        if s.sum()>50: out[group==k]=max(np.percentile(g[s],60),1e-3)
    return out
GRP=np.where(MASK.max(1)>.02,MASK.argmax(1)+1,0)
FIBRE=FIB/rate(FIB,GRP); LONG=ALO/rate(ALO,GRP)   # now both in metres
# cavity shading, from how far a point sits below its surroundings
sunk=((relax(C,EH,len(C),14,.8)-C)*NH).sum(1); AO=1-.42*ss(.0001,.0032,relax(sunk[:,None],EH,len(C),3)[:,0])

def mesh_object(name,V,faces):
    me=bpy.data.meshes.new(name); me.from_pydata(V.tolist(),[],faces.tolist()); me.update()
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def read_mesh(me):
    V=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',V)
    me.calc_loop_triangles(); t=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',t)
    return V.reshape(-1,3),t.reshape(-1,3)

bpy.ops.wm.read_factory_settings(use_empty=True)
bvh_hi=BVHTree.FromPolygons(C.tolist(),TH.tolist())
o=mesh_object('hi',C,F); m=o.modifiers.new('d','DECIMATE'); m.ratio=BASE_TRIS/len(TH)
low=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
CREASE=[(REST[J[f'{n}.{s}']],r) for s in 'LR' for n,r in (('upperarm',.12),('forearm',.075),('thigh',.13),('shin',.095),('hand',.05))]
bm=bmesh.new(); bm.from_mesh(low); bmesh.ops.triangulate(bm,faces=bm.faces)
cut=[e for e in bm.edges if any(np.linalg.norm((np.array(e.verts[0].co)+np.array(e.verts[1].co))/2-c)<r for c,r in CREASE)]
old=set(bm.verts); bmesh.ops.subdivide_edges(bm,edges=cut,cuts=1,use_grid_fill=True); bmesh.ops.triangulate(bm,faces=bm.faces)
bm.normal_update()
for v in bm.verts:
    if v not in old:
        # onto the sculpt, but never across a fold to the surface opposite
        loc,nr,_,dist=bvh_hi.find_nearest(v.co)
        if dist<.006 and nr.dot(v.normal)>.6: v.co=loc
bm.to_mesh(low); bm.free(); V,Tr=read_mesh(low)
kd=KDTree(len(C))
for i,c in enumerate(C): kd.insert(c,i)
kd.balance(); near=np.array([kd.find(v)[1] for v in V])
n=len(V); E=edges_of(Tr)
print('body',n,'points',len(Tr),'triangles')

# weights: softer where a joint bends, four a point
WL=W[near]
soft=np.zeros(n)
for s in 'LR':
    for nm,r,a in ((f'upperarm.{s}',.17,1),(f'forearm.{s}',.09,.8),(f'thigh.{s}',.20,1),(f'shin.{s}',.11,.8),(f'clavicle.{s}',.12,1),(f'hand.{s}',.05,.4)):
        soft=np.maximum(soft,a*(1-ss(r*.5,r,np.linalg.norm(V-REST[J[nm]],axis=1))))
soft=np.maximum(soft,.3*(np.abs(V[:,0])<.2)*(V[:,2]>.9))
WL=relax(WL,E,n,14,.6,soft); WL=relax(WL,E,n,1,.5)
def four(Wt):
    i=np.argsort(-Wt,axis=1)[:,:4]; w=np.take_along_axis(Wt,i,1); w[w<.008]=0; w/=w.sum(1,keepdims=True)
    out=np.zeros_like(Wt); np.put_along_axis(out,i,w,1); return out
WL=four(WL)

NL=units(relax(NH,EH,len(C),2))[near]
# in a fold the nearest sculpt point can be on the other side: there the light mesh keeps its own normal
own=vnormals(V,Tr); NL=units(np.where(((NL*own).sum(1)<.75)[:,None],own,NL))
MK=MASK[near]

# ------------------------------------------------------------------ shorts: the skin of the hips and thighs, let out into cloth
hipj=(REST[J['thigh.L']]+REST[J['thigh.R']])/2
armL=sum(WL[:,J[k]] for k in JN if k.split('.')[0] in ('upperarm','forearm','twist','hand','thumb1','thumb2','index1','index2','fingers1','fingers2'))
def along_thigh(Vx):
    a=np.abs(Vx[:,0]); q=np.stack([a,Vx[:,1],Vx[:,2]],1); h=REST[J['thigh.L']]; k=REST[J['shin.L']]; u=k-h
    return (q-h) @ u/(u @ u)
tt=along_thigh(V)
WAIST=hipj[2]+.085
def inside(Vx): return np.minimum((WAIST+.55*np.clip(Vx[:,1],-.1,.1)-Vx[:,2])/.02,(.45-along_thigh(Vx))*14)   # >0: covered
cover=inside(V); sel=(cover>0)&(armL<.3)
sf=Tr[sel[Tr].all(1)]; used=np.unique(sf); re=-np.ones(n,int); re[used]=np.arange(len(used)); sf=re[sf]
S=V[used].copy(); ns=len(S); ES=edges_of(sf)
half=np.sort(np.concatenate([sf[:,[0,1]],sf[:,[1,2]],sf[:,[2,0]]]),axis=1); un,ct=np.unique(half,axis=0,return_counts=True)
rim=un[ct==1]; bd=np.zeros(ns,bool); bd[rim.ravel()]=True
# even the hem and the waistline, then the cloth itself
RE=(np.r_[rim[:,0],rim[:,1]],np.r_[rim[:,1],rim[:,0]])
S[bd]=relax(S,RE,ns,12,.6)[bd]
S=np.where(bd[:,None],S,relax(S,ES,ns,30,.6,(~bd).astype(float)))
SN=units(relax(vnormals(S,sf),ES,ns,6))
skin_kd=KDTree(n)
for i,c in enumerate(V): skin_kd.insert(c,i)
skin_kd.balance()
bvh_low=BVHTree.FromPolygons(V.tolist(),Tr.tolist())
def clear(S,gap):
    """Keep the cloth outside the skin."""
    for i in range(len(S)):
        loc,nr,_,_=bvh_low.find_nearest(Vector(S[i])); d=(Vector(S[i])-loc).dot(nr)
        if d<gap: S[i]+=np.array(nr)*(gap-d)
    return S
S=clear(S+SN*(.0045+.0075*ss(.05,.35,along_thigh(S)))[:,None],.004)
S=np.where(bd[:,None],S,relax(S,ES,ns,2,.5,(~bd).astype(float))); S=clear(S,.004)
def from_skin(P_):
    """Weights (and later corrective deltas) of the skin under each cloth point."""
    q=[skin_kd.find_n(Vector(p),5) for p in P_]
    I=np.array([[x[1] for x in z] for z in q]); w=1/(np.array([[x[2] for x in z] for z in q])+.004)**2
    return I,w/w.sum(1,keepdims=True)
SI,Sw=from_skin(S)
WS=four(relax((WL[SI]*Sw[:,:,None]).sum(1),ES,ns,10,.5))
SMK=(MK[SI]*Sw[:,:,None]).sum(1)
# a turned-in lip at each edge, so nobody looks into the shorts
lip=np.nonzero(bd)[0]; at=-np.ones(ns,int); at[lip]=np.arange(len(lip))+ns
def under(p):
    loc,nr,_,_=bvh_low.find_nearest(Vector(p)); return np.array(loc)-np.array(nr)*.007
inner=np.array([under(p) for p in S[lip]])
edge_dir=set(map(tuple,np.concatenate([sf[:,[0,1]],sf[:,[1,2]],sf[:,[2,0]]]).tolist()))
extra=[]
for a,b in rim.tolist():
    if (a,b) not in edge_dir: a,b=b,a
    extra+=[(b,a,at[a]),(b,at[a],at[b])]
ns_outer=ns
S=np.vstack([S,inner]); sf=np.vstack([sf,extra]); WS=np.vstack([WS,WS[lip]]); SMK=np.vstack([SMK,SMK[lip]]); ns=len(S)
SN=np.vstack([SN,SN[lip]]); SI=np.vstack([SI,SI[lip]]); Sw=np.vstack([Sw,Sw[lip]])
# skin well under the cloth is never seen: take it out, so it can never come through
deep=sel.copy()
for _ in range(2):
    a,b=E; bad=np.zeros(n,bool); bad[a[~deep[b]]]=True; deep&=~bad
body_tris=Tr[~deep[Tr].all(1)]
# and what is left just under an edge is tucked in, so that it does not show through between cloth points
V=V-NL*(.0045*ss(0,1,cover)*sel)[:,None]
print('shorts',ns,'points',len(sf),'triangles; skin removed under them',len(Tr)-len(body_tris))

# ------------------------------------------------------------------ corrective shapes: what LBS loses at a bent joint
def mush(Rp,Pp,rest_v,Wt,Ed,Tr_):
    nv=len(rest_v); lbs=skin(rest_v,Wt,Rp,Pp); dq=skin_dq(rest_v,Wt,Rp,Pp)
    def local(v):
        sm=relax(v,Ed,nv,22,.6); N=vnormals(sm,Tr_); first=np.zeros(nv,int); first[Ed[0]]=Ed[1]
        t=sm[first]-sm; t=units(t-N*(t*N).sum(1,keepdims=True)); return sm,np.stack([t,np.cross(N,t),N],2)
    s0,F0=local(rest_v); delta=np.einsum('vab,va->vb',F0,rest_v-s0)
    s1,F1=local(dq); target=s1+np.einsum('vab,vb->va',F1,delta)
    target=.35*dq+.65*target
    # where faces have folded over each other, iron the spot out
    for _ in range(4):
        fn=units(np.cross(target[Tr_[:,1]]-target[Tr_[:,0]],target[Tr_[:,2]]-target[Tr_[:,0]])); vn=vnormals(target,Tr_)
        bad=np.zeros(nv); bad[Tr_[((fn[:,None,:]*vn[Tr_]).sum(2)<.55).any(1)].ravel()]=1
        bad=np.minimum(1,relax(bad[:,None],Ed,nv,2,.7)[:,0]*3)
        target=relax(target,Ed,nv,5,.5,bad)
    return lbs,target
def pose_of(**k): return solve({**MOTIONS['stand']['base'],**k})
CORRECT={ # joint: (the pose it is made at, the joint, reach in metres, the angle it is made for)
 'hip':(dict(lean=40,drop=.47,stance=.215,toes=17,arms='bar',grip=1),'thigh',.27),
 'knee':(dict(lean=40,drop=.47,stance=.215,toes=17,arms='bar',grip=1),'shin',.17),
 'elbow':(dict(elbow=136,supinate=1,grip=1),'forearm',.13),
 'shoulder':(dict(lean=4,drop=.012,arms='bar',grip=1),'upperarm',.22),
}
def joint_angle(R,P,kind,s):
    i=J[f'{kind}.{s}']; q=PARENT[i]
    child={'thigh':'shin','shin':'foot','forearm':'hand','upperarm':'forearm'}[kind]
    d=unit(P[J[f'{child}.{s}']]-P[i]); d0=unit(REST[J[f'{child}.{s}']]-REST[i])
    if kind in('thigh','upperarm'): return math.degrees(math.acos(np.clip(d @ (R[q] @ d0),-1,1)))
    base={'shin':f'thigh.{s}','forearm':f'upperarm.{s}'}[kind]; up=unit(P[i]-P[J[base]])
    return math.degrees(math.acos(np.clip(d @ up,-1,1)))
MORPHS=[]; DELTA=[]; FULL={}; SHAPE={}
for kind,(kw,joint,reach) in CORRECT.items():
    key=tuple(sorted(kw.items()))
    if key not in SHAPE:
        Rp,Pp=pose_of(**kw); lbs,target=mush(Rp,Pp,V,WL,E,Tr); M=blend_matrix(WL,Rp)
        d=np.linalg.solve(M+np.eye(3)*1e-4,(target-lbs)[:,:,None])[:,:,0]
        d*=np.minimum(1,.09/np.linalg.norm(d,axis=1).clip(1e-9))[:,None]
        masks={}
        for k2,(kw2,j2,r2) in CORRECT.items():
            if tuple(sorted(kw2.items()))==key:
                for s in 'LR': masks[f'{k2}.{s}']=(1-ss(r2*.6,r2,np.linalg.norm(V-REST[J[f'{j2}.{s}']],axis=1)))*ss(-.03,.03,(1 if s=='L' else -1)*V[:,0])
        total=np.maximum(sum(masks.values()),1)
        SHAPE[key]=(Rp,Pp,d,{k:v/total for k,v in masks.items()})
    Rp,Pp,d,masks=SHAPE[key]
    for s in 'LR':
        dm=d*masks[f'{kind}.{s}'][:,None]*(.6 if kind=='hip' else 1); dm=relax(dm,E,n,2,.5); dm[np.linalg.norm(dm,axis=1)<.0012]=0
        MORPHS.append(f'{kind}.{s}'); DELTA.append(dm); FULL[f'{kind}.{s}']=max(joint_angle(Rp,Pp,joint,s),1)
        print('corrective',f'{kind}.{s}','largest',round(float(np.linalg.norm(dm,axis=1).max())*1000),'mm, points',int((np.linalg.norm(dm,axis=1)>0).sum()),'at',round(FULL[f'{kind}.{s}']),'deg')
SD=[(dm[SI]*Sw[:,:,None]).sum(1) for dm in DELTA]
def morph_weights(R,P):
    out=[]
    for m_ in MORPHS:
        kind,s=m_.split('.'); joint=CORRECT[kind][1]
        if joint=='upperarm':
            # a shoulder has no single angle: by how near the arm is to the pose the shape was made for
            Rr,Pr=SHAPE[tuple(sorted(CORRECT[kind][0].items()))][:2]
            def reach_(R_,P_): i=J[f'upperarm.{s}']; return R_[PARENT[i]].T @ unit(P_[J[f'forearm.{s}']]-P_[i])
            away=math.degrees(math.acos(np.clip(reach_(R,P) @ reach_(Rr,Pr),-1,1)))
            out.append(float(ss(0,1,1-away/28))); continue
        a=joint_angle(R,P,joint,s); lo={'thigh':12,'shin':15,'forearm':25}[joint]
        out.append(float(np.clip((a-lo)/max(FULL[m_]-lo,1),0,1.1)))
    return out

# The cloth must stay outside the skin at the bottom of the squat: push out what the skin has reached and
# give the push to the hip shapes of the cloth.
Rd,Pd,_,_=SHAPE[tuple(sorted(CORRECT['hip'][0].items()))]; wm=morph_weights(Rd,Pd)
body_p=skin(V+sum(w*d for w,d in zip(wm,DELTA)),WL,Rd,Pd); cloth_p=skin(S+sum(w*d for w,d in zip(wm,SD)),WS,Rd,Pd)
bvh_p=BVHTree.FromPolygons(body_p.tolist(),Tr.tolist()); push=np.zeros_like(S); ESS=edges_of(sf)
for i in range(len(S)):
    loc,nr,_,dist=bvh_p.find_nearest(Vector(cloth_p[i]),.05)
    if loc is None: continue
    d=(Vector(cloth_p[i])-loc).dot(nr)
    if -.035<d<.005: push[i]=np.array(nr)*(.005-d)
amount=np.linalg.norm(push,axis=1); spread=relax(push,ESS,len(S),7,.55)
push=relax(np.where((amount>np.linalg.norm(spread,axis=1))[:,None],push,spread),ESS,len(S),2,.4)
back=np.linalg.solve(blend_matrix(WS,Rd)+np.eye(3)*1e-4,push[:,:,None])[:,:,0]
for s,sg in (('L',1),('R',-1)):
    i=MORPHS.index(f'hip.{s}'); SD[i]=SD[i]+back*(ss(-.03,.03,sg*S[:,0])/max(wm[i],.3))[:,None]
print('cloth pushed out at',int((amount>0).sum()),'points, up to',round(float(amount.max())*1000),'mm')

# ------------------------------------------------------------------ unwrap and bake
def unwrap(V,Tr):
    o=mesh_object('uv',V,Tr); bpy.context.view_layer.objects.active=o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(72),island_margin=.004,area_weight=0)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv=np.empty(len(o.data.loops)*2,np.float32); o.data.uv_layers.active.data.foreach_get('uv',uv); uv=uv.reshape(-1,3,2)
    bpy.data.objects.remove(o); return uv
UV=unwrap(V,body_tris)
UV=UV.copy(); UV[:,:,1]=1-UV[:,:,1]   # glTF counts v from the top
# split points along the seams
key=np.c_[body_tris.ravel(),np.round(UV.reshape(-1,2)*65535).astype(np.int64)]
uniq,inv=np.unique(key,axis=0,return_inverse=True)
BV=uniq[:,0]; BUV=uniq[:,1:]/65535; BT=inv.reshape(-1,3)
print('body after seams',len(BV))

def value_noise(p,seed=0):
    i=np.floor(p).astype(np.int64); f=p-i; f=f*f*(3-2*f); d=p.shape[1]; out=0
    for c in range(1<<d):
        o=np.array([(c>>k)&1 for k in range(d)]); q=i+o
        h=np.full(len(p),seed*2654435761,np.uint64)
        for k in range(d): h=(h^q[:,k].astype(np.uint64))*np.uint64(0x9E3779B97F4A7C15); h^=h>>np.uint64(29)
        w=np.prod(np.where(o,f,1-f),axis=1); out=out+w*((h>>np.uint64(11)).astype(float)/2**53)
    return out

def raster(size):
    """Every texel inside a triangle of the light body: which one and where in it."""
    who=np.full((size,size),-1); bary=np.zeros((size,size,3))
    px=BUV[BT]*size-.5
    # two passes: first a texel's width around every triangle, so that slivers and island edges have their own values;
    # then the insides on top
    for reach in (1.0,0.0):
        for t in range(len(BT)):
            a,b,c=px[t]; lo=np.floor(np.minimum(np.minimum(a,b),c)-reach).astype(int).clip(0,size-1); hi=np.ceil(np.maximum(np.maximum(a,b),c)+reach).astype(int).clip(0,size-1)
            gx,gy=np.meshgrid(np.arange(lo[0],hi[0]+1),np.arange(lo[1],hi[1]+1))
            v0=b-a; v1=c-a; den=v0[0]*v1[1]-v1[0]*v0[1]
            if abs(den)<1e-9: continue
            qx=gx-a[0]; qy=gy-a[1]; l1=(qx*v1[1]-v1[0]*qy)/den; l2=(v0[0]*qy-qx*v0[1])/den; l0=1-l1-l2
            tol=reach*np.array([np.linalg.norm(c-b),np.linalg.norm(c-a),np.linalg.norm(b-a)])/abs(den)+1e-4
            inside_=(l0>=-tol[0])&(l1>=-tol[1])&(l2>=-tol[2])
            w=np.clip(np.stack([l0,l1,l2],-1),0,1); w/=w.sum(-1,keepdims=True)
            who[gy[inside_],gx[inside_]]=t; bary[gy[inside_],gx[inside_]]=w[inside_]
    return who,bary
def pad(img,filled,it=6):
    img=img.copy(); filled=filled.copy()
    for _ in range(it):
        for ax,sh in ((0,1),(0,-1),(1,1),(1,-1)):
            take=~filled&np.roll(filled,sh,ax); img[take]=np.roll(img,sh,ax)[take]; filled|=take
    return img
NHs=units(relax(NH,EH,len(C),1))
def sample_high(who,bary):
    """For each covered texel: its place, its light-mesh normal, and the sculpt's point over it (triangle and weights)."""
    ys,xs=np.nonzero(who>=0); t=who[ys,xs]; b=bary[ys,xs]
    ids=BV[BT[t]]; p=(V[ids]*b[:,:,None]).sum(1); nl=units((NL[ids]*b[:,:,None]).sum(1))
    hit=np.empty((len(p),3)); face=np.empty(len(p),int)
    start=p+nl*.012; dirs=-nl
    for i,(s_,d_,pp) in enumerate(zip(start.tolist(),dirs.tolist(),p.tolist())):
        loc,_,f,_=bvh_hi.ray_cast(s_,d_,.03)
        if f is None: loc,_,f,_=bvh_hi.find_nearest(pp)
        hit[i]=loc; face[i]=f
    tv=TH[face]; a,b_,c=C[tv[:,0]],C[tv[:,1]],C[tv[:,2]]
    v0=b_-a; v1=c-a; v2=hit-a
    d00=(v0*v0).sum(1); d01=(v0*v1).sum(1); d11=(v1*v1).sum(1); d20=(v2*v0).sum(1); d21=(v2*v1).sum(1)
    den=(d00*d11-d01*d01).clip(1e-18); v=(d11*d20-d01*d21)/den; w=(d00*d21-d01*d20)/den
    bw=np.stack([1-v-w,v,w],1).clip(0,1); bw/=bw.sum(1,keepdims=True)
    return ys,xs,t,p,nl,tv,bw

TRUNK=sum(WL[:,J[k]] for k in ('hips','spine','chest','clavicle.L','clavicle.R'))
def bake():
    who,bary=raster(TEX); ys,xs,t,p,nl,tv,bw=sample_high(who,bary)
    nh=units((NHs[tv]*bw[:,:,None]).sum(1))
    trunk=(TRUNK[BV[BT[t]]]*bary[ys,xs]).sum(1)
    nh=units(nh+(nl-nh)*(.30*trunk)[:,None])   # satin skin, the muscle shapes soft
    # skin grain: two sizes of small bumps, from 3D noise so that it runs across seams
    def grad(freq,seed):
        e=.25; q=p*freq
        g=np.stack([value_noise(q+np.eye(3)[k]*e,seed)-value_noise(q-np.eye(3)[k]*e,seed) for k in range(3)],1)/(2*e)
        return g-nl*(g*nl).sum(1,keepdims=True)
    nh=units(nh-(grad(420,1)*.050+grad(210,2)*.018)*(1-.35*trunk)[:,None])
    # the frame three.js builds from the UVs when a mesh has no tangents
    tri=V[BV[BT]]; uv=BUV[BT]
    e1=tri[:,1]-tri[:,0]; e2=tri[:,2]-tri[:,0]; d1=uv[:,1]-uv[:,0]; d2=uv[:,2]-uv[:,0]
    c2=np.cross(e2[t],nl); c1=np.cross(nl,e1[t])
    tu=c2*d1[t,:1]+c1*d2[t,:1]; tv_=c2*d1[t,1:]+c1*d2[t,1:]
    # cross(e2,N) flips with the triangle's handedness in the plane; derivatives do not
    hand_=np.sign((np.cross(e1[t],e2[t])*nl).sum(1))[:,None]; tu*=hand_; tv_*=hand_
    k=1/np.sqrt(np.maximum((tu*tu).sum(1),(tv_*tv_).sum(1)).clip(1e-30))
    M=np.stack([tu*k[:,None],tv_*k[:,None],nl],2)
    m_=np.linalg.solve(M+np.eye(3)*1e-9,nh[:,:,None])[:,:,0]; m_[:,1]*=-1; m_=units(m_)
    # a sliver or a ray that found the wrong side would turn the light off: keep every bump within reason
    m_[:,:2]*=np.minimum(1,.8/np.linalg.norm(m_[:,:2],axis=1).clip(1e-9))[:,None]; m_[:,2]=np.sqrt(1-(m_[:,:2]**2).sum(1))
    img=np.zeros((TEX,TEX,3)); img[:]=(.5,.5,1); img[ys,xs]=m_*.5+.5
    img=pad(img,who>=0)
    normal=Image.fromarray((img*255).round().astype(np.uint8))
    # second map: red = cavity shading (ambient occlusion), green = muscle fibres
    who,bary=raster(FIBRE_TEX); ys,xs,t,p,nl,tv,bw=sample_high(who,bary)
    lead=tv[np.arange(len(tv)),bw.argmax(1)]
    fib=np.where(np.abs(FIBRE[tv]-FIBRE[lead,None])<.03,FIBRE[tv],FIBRE[lead,None]); fib=(fib*bw).sum(1)
    alo=np.where(np.abs(LONG[tv]-LONG[lead,None])<.1,LONG[tv],LONG[lead,None]); alo=(alo*bw).sum(1)
    q=np.stack([fib*150,alo*11],1)   # a bundle every 7 mm, running about 9 cm
    f=.68*value_noise(q,3)+.32*value_noise(q*[2.0,1.7],4)
    # the belly and the front of the thigh: fibres of their own, worked out at each texel so that nothing breaks them
    def strands(a,l): return .68*value_noise(np.stack([a*235,l*7],1),6)+.32*value_noise(np.stack([a*480,l*13],1),7)
    ax=np.abs(p[:,0]); slant=ss(.060,.092,ax)
    core_f=strands(p[:,0],p[:,2])*(1-slant)+strands(.80*ax-.60*p[:,2],.60*ax+.80*p[:,2])*slant
    qd,qa,ql=thigh(p); front=ss(.60,.20,nl[:,1])
    f=np.where(belly(p)*front>0,core_f,np.where(qd>0,strands(qa+np.sign(p[:,0]),ql),f))
    f=np.clip((f-.5)*2.4+.5,0,1)
    # the tendons that divide the abdomen: down the middle, down each outer edge, and three across
    zs=[wj([0,0,z],'spine')[2] for z in (.246,.300,.351,.12,.405)]; edge=.074*SCALE
    lines=np.minimum(np.abs(p[:,0]),np.abs(ax-edge-.004*np.sin(p[:,2]*40)))
    for z0 in zs[:3]: lines=np.minimum(lines,np.where(ax<edge,np.abs(p[:,2]-z0-.012*(ax/edge-.5)),9))
    block=(ax<edge)&(belly(p)>0)&(front>0); f=np.where(block,.62+.6*(f-.5),f)   # quieter inside the blocks
    f*=1-.85*(1-ss(.0030,.0070,lines))*front*(belly(p)>0)*(p[:,2]>zs[3]+.03)*(p[:,2]<zs[4])
    # the grooves between the bellies stay dark
    f*=1-.55*ss(.0006,.0030,(sunk[tv]*bw).sum(1))*(np.maximum(cm,qm)[tv]*bw).sum(1)
    img=np.zeros((FIBRE_TEX,FIBRE_TEX,3)); img[:]=(1,.5,0); img[ys,xs,0]=(AO[tv]*bw).sum(1); img[ys,xs,1]=f
    img=pad(img,who>=0,4)
    return normal,Image.fromarray((img*255).round().astype(np.uint8))
normal_map,detail_map=bake()
def webp(im,q):
    b=io.BytesIO(); im.save(b,'WEBP',quality=q,method=6); return b.getvalue()
NORMAL=webp(normal_map,82); DETAIL=webp(detail_map,80)
normal_map.save('normal.png'); detail_map.save('detail.png')
print('maps',len(NORMAL)//1024,'+',len(DETAIL)//1024,'kB')

# ------------------------------------------------------------------ write
def g3(v): v=np.asarray(v); return np.stack([v[...,0],v[...,2],-v[...,1]],-1)   # to glTF: +y up, faces +z
def gq(q): return np.array([q[0],q[2],-q[1],q[3]])
doc={'asset':{'version':'2.0','generator':'memoria scripts/figure/live.py'},'scene':0,'scenes':[{'nodes':[]}],'nodes':[],'meshes':[],'skins':[],'animations':[],
     'accessors':[],'bufferViews':[],'buffers':[],'extensionsUsed':['KHR_mesh_quantization','EXT_texture_webp'],'extensionsRequired':['KHR_mesh_quantization','EXT_texture_webp']}
BIN=bytearray()
def view(data,target=None,stride=None):
    while len(BIN)%4: BIN.append(0)
    v={'buffer':0,'byteOffset':len(BIN),'byteLength':len(data)}
    if target: v['target']=target
    if stride: v['byteStride']=stride
    BIN.extend(data); doc['bufferViews'].append(v); return len(doc['bufferViews'])-1
TYPES={np.int8:5120,np.uint8:5121,np.int16:5122,np.uint16:5123,np.uint32:5125,np.float32:5126}
KINDS={1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'}
def acc(a,norm=False,target=None,minmax=False):
    a=np.ascontiguousarray(a); width=1 if a.ndim==1 else a.shape[1]; stride=None; data=a
    size=width*a.dtype.itemsize
    if target==34962 and size%4:   # vertex attributes start on 4 bytes
        pad_=(4-size%4)//a.dtype.itemsize; data=np.zeros((len(a),width+pad_),a.dtype); data[:,:width]=a.reshape(len(a),width); stride=(width+pad_)*a.dtype.itemsize
    elif target==34962: stride=size
    d={'bufferView':view(data.tobytes(),target,stride),'componentType':TYPES[a.dtype.type],'count':len(a),'type':KINDS[width]}
    if norm: d['normalized']=True
    if minmax: d['min']=np.atleast_1d(a.min(0)).tolist(); d['max']=np.atleast_1d(a.max(0)).tolist()
    doc['accessors'].append(d); return len(doc['accessors'])-1
def sparse(delta):
    """A morph target that only stores the points it moves (int16, in the positions' own units)."""
    idx=np.nonzero(np.any(delta!=0,1))[0]; d={'componentType':5122,'normalized':True,'count':len(delta),'type':'VEC3',
        'min':delta.min(0).tolist(),'max':delta.max(0).tolist()}
    if len(idx): d['sparse']={'count':len(idx),'indices':{'bufferView':view(idx.astype(np.uint16).tobytes()),'componentType':5123},
        'values':{'bufferView':view(delta[idx].astype(np.int16).tobytes())}}
    doc['accessors'].append(d); return len(doc['accessors'])-1

allpos=g3(np.vstack([V,S])); centre=(allpos.max(0)+allpos.min(0))/2; half_=float((allpos.max(0)-allpos.min(0)).max()/2)*1.12
def qpos(v): return np.round((g3(v)-centre)/half_*32767).astype(np.int16)
def qdelta(d): return np.round(g3(d)/half_*32767).astype(np.int16)
def qnorm(v): return np.round(units(g3(v))*127).astype(np.int8)
rest_g=g3(REST)
grip_rot={}
for s in 'LR':
    hf=HAND[s]; x=g3(hf['across']); y=g3(hf['n']); y=unit(y-x*(y @ x)); grip_rot[J[f'grip.{s}']]=np.stack([x,y,np.cross(x,y)],1)
for i,nm in enumerate(JN):
    q=PARENT[i]; local=rest_g[i]-(rest_g[q] if q>=0 else 0)
    node={'name':nm,'translation':[round(float(x),5) for x in local]}
    if i in grip_rot: node['rotation']=[float(x) for x in quat(grip_rot[i])]
    kids=[k for k in range(len(JN)) if PARENT[k]==i]
    if kids: node['children']=kids
    doc['nodes'].append(node)
ibm=np.zeros((len(JN),16),np.float32)
for i in range(len(JN)):
    D=np.eye(4)*half_; D[3,3]=1; D[:3,3]=centre
    I=np.eye(4)
    if i in grip_rot: I[:3,:3]=grip_rot[i].T; I[:3,3]=-grip_rot[i].T @ rest_g[i]
    else: I[:3,3]=-rest_g[i]
    ibm[i]=(I @ D).T.ravel()
doc['skins'].append({'joints':list(range(len(JN))),'inverseBindMatrices':acc(ibm),'skeleton':J['hips']})
doc['samplers']=[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}]
doc['images']=[{'bufferView':view(NORMAL),'mimeType':'image/webp','name':'normal'},{'bufferView':view(DETAIL),'mimeType':'image/webp','name':'detail'}]
doc['textures']=[{'sampler':0,'extensions':{'EXT_texture_webp':{'source':0}}},{'sampler':0,'extensions':{'EXT_texture_webp':{'source':1}}}]
def lin(c): return [round((x/255)**2.2,4) for x in c]+[1]
doc['materials']=[
 {'name':'skin','pbrMetallicRoughness':{'baseColorFactor':lin((96,97,102)),'metallicFactor':0,'roughnessFactor':.50},'normalTexture':{'index':0},'occlusionTexture':{'index':1}},
 {'name':'shorts','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':lin((24,24,27)),'metallicFactor':0,'roughnessFactor':.74}}]

def colours(M):
    best=M.max(1); c=np.zeros((len(M),4),np.uint8)
    c[:,0]=np.round(np.where(best>.02,M.argmax(1)+1,0)/16*255); c[:,1]=np.round(np.clip(best,0,1)*255); c[:,3]=255; return c
def weights8(Wt):
    i=np.argsort(-Wt,axis=1,kind='stable')[:,:4]; w=np.take_along_axis(Wt,i,1)
    q=np.floor(w*255).astype(int); q[:,0]+=255-q.sum(1); i[q==0]=0
    return i.astype(np.uint8),q.astype(np.uint8)
def add_mesh(name,pos,nrm,col,Wt,tri,deltas,ndeltas,material,uv=None):
    ji,jw=weights8(Wt)
    at={'POSITION':acc(pos,True,34962,True),'NORMAL':acc(nrm,True,34962),'COLOR_0':acc(col,True,34962),'JOINTS_0':acc(ji,False,34962),'WEIGHTS_0':acc(jw,True,34962)}
    if uv is not None: at['TEXCOORD_0']=acc(np.round(uv*65535).astype(np.uint16),True,34962)
    prim={'attributes':at,'indices':acc(tri.astype(np.uint16).ravel(),False,34963),'material':material,
          'targets':[{'POSITION':sparse(qdelta(d)),'NORMAL':sparse_n(nd)} for d,nd in zip(deltas,ndeltas)]}
    doc['meshes'].append({'name':name,'primitives':[prim],'weights':[0]*len(deltas),'extras':{'targetNames':MORPHS}})
    doc['nodes'].append({'name':name,'mesh':len(doc['meshes'])-1,'skin':0}); doc['scenes'][0]['nodes'].append(len(doc['nodes'])-1)
    return len(doc['nodes'])-1
def sparse_n(nd):
    q=np.round(g3(nd)*127).clip(-127,127).astype(np.int8); idx=np.nonzero(np.any(np.abs(q.astype(int))>2,1))[0]
    out=np.zeros_like(q); out[idx]=q[idx]
    d={'componentType':5120,'normalized':True,'count':len(q),'type':'VEC3','min':out.min(0).tolist(),'max':out.max(0).tolist()}
    if len(idx):
        vals=np.zeros((len(idx),4),np.int8); vals[:,:3]=q[idx]
        d['sparse']={'count':len(idx),'indices':{'bufferView':view(idx.astype(np.uint16).tobytes()),'componentType':5123},'values':{'bufferView':view(vals[:,:3].tobytes())}}
    doc['accessors'].append(d); return len(doc['accessors'])-1
def normal_deltas(Vx,Tx,Wt,deltas):
    """three.js adds these before skinning, so each is what the posed surface needs, carried back through the joints."""
    n0=vnormals(Vx,Tx); out=[]
    for name,d in zip(MORPHS,deltas):
        Rp,Pp=SHAPE[tuple(sorted(CORRECT[name.split('.')[0]][0].items()))][:2]
        M=blend_matrix(Wt,Rp); posed=skin(Vx+d,Wt,Rp,Pp); g=vnormals(posed,Tx)
        back=units(np.linalg.solve(M+np.eye(3)*1e-4,g[:,:,None])[:,:,0])
        moved=relax(np.linalg.norm(d,axis=1)[:,None],edges_of(Tx),len(Vx),2)[:,0]
        out.append((back-n0)*ss(.0005,.006,moved)[:,None])
    return out
doc['scenes'][0]['nodes'].append(J['hips'])
body_d=[d[BV] for d in DELTA]; body_nd=[nd[BV] for nd in normal_deltas(V,Tr,WL,DELTA)]
body_node=add_mesh('body',qpos(V[BV]),qnorm(NL[BV]),colours(MK[BV]),WL[BV],BT,body_d,body_nd,0,BUV)
snorm=vnormals(S,sf); snorm[:ns_outer]=vnormals(S[:ns_outer],sf[np.all(sf<ns_outer,1)])[:ns_outer]; snorm[ns_outer:]=snorm[lip]
shorts_node=add_mesh('shorts',qpos(S),qnorm(snorm),colours(SMK),WS,sf,SD,normal_deltas(S,sf,WS,SD),1)

for name,m_ in MOTIONS.items():
    frames=round(m_['sec']*FPS); times=(np.arange(frames+1)/FPS).astype(np.float32)
    rots=np.zeros((frames+1,len(JN),4)); trans=np.zeros((frames+1,3)); mw=np.zeros((frames+1,len(MORPHS)),np.float32)
    for f in range(frames+1):
        R,P=solve(pose_at(m_,0 if f==frames else f/frames)); mw[f]=morph_weights(R,P)
        for i in range(len(JN)):
            q=PARENT[i]; L=R[i] if q<0 else R[q].T @ R[i]
            if i in grip_rot: continue
            rots[f,i]=gq(quat(L))
            if f and rots[f,i] @ rots[f-1,i]<0: rots[f,i]=-rots[f,i]
        trans[f]=g3(P[J['hips']])
    anim={'name':name,'channels':[],'samplers':[]}
    t_all=acc(times,minmax=True); t_two=acc(times[[0,-1]],minmax=True)
    def channel(node,path,values,still):
        anim['samplers'].append({'input':t_two if still else t_all,'output':values,'interpolation':'LINEAR'})
        anim['channels'].append({'sampler':len(anim['samplers'])-1,'target':{'node':node,'path':path}})
    for i in range(len(JN)):
        if i in grip_rot: continue
        v=rots[:,i]; still=np.abs(v-v[0]).max()<2e-4
        channel(i,'rotation',acc(np.round((v[[0,0]] if still else v)*32767).astype(np.int16),True),still)
    channel(J['hips'],'translation',acc(trans.astype(np.float32)),False)
    for node in (body_node,shorts_node): channel(node,'weights',acc(np.round(mw.clip(0,1)*255).astype(np.uint8).ravel(),True),False)
    doc['animations'].append(anim)

while len(BIN)%4: BIN.append(0)
doc['buffers']=[{'byteLength':len(BIN)}]
js=json.dumps(doc,separators=(',',':')).encode(); js+=b' '*(-len(js)%4)
with open(OUT,'wb') as f:
    f.write(struct.pack('<4sII',b'glTF',2,28+len(js)+len(BIN))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(BIN),b'BIN\0')+bytes(BIN))
print('live.glb',(28+len(js)+len(BIN))//1024,'kB, joints',len(JN),', body',len(BV),'points',len(BT),'tris, shorts',ns,'points',len(sf),'tris, clips',list(MOTIONS),', morphs',MORPHS)
