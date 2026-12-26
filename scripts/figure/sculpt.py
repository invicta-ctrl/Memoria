"""Muscles on the plain body: height fields for the sculpt, one soft mask per muscle group, and fibre coordinates."""
import numpy as np, json, math
Z=np.load('rest.npz',allow_pickle=True); C=Z['C']; F=Z['F']; W=Z['W']; names=list(Z['names']); J={k:np.array(v) for k,v in json.load(open('joints.json')).items()}
N=len(C); ix={n:i for i,n in enumerate(names)}
e=np.unique(np.concatenate([np.stack([F[:,a],F[:,(a+1)%4]],1) for a in range(4)]+[np.stack([F[:,(a+1)%4],F[:,a]],1) for a in range(4)]),axis=0); deg=np.bincount(e[:,0],minlength=N).clip(1)
def avg(v): return np.stack([np.bincount(e[:,0],v[e[:,1],k],minlength=N) for k in range(v.shape[1])],1)/deg[:,None] if v.ndim==2 else np.bincount(e[:,0],v[e[:,1]],minlength=N)/deg
def smooth(v,it,w=.5):
    for _ in range(it): v=v+(avg(v)-v)*w
    return v
def normals(co):
    fn=np.cross(co[F[:,2]]-co[F[:,0]],co[F[:,3]]-co[F[:,1]]); nn=np.zeros((N,3))
    for k in range(4):
        for a in range(3): nn[:,a]+=np.bincount(F[:,k],fn[:,a],minlength=N)
    return nn/np.linalg.norm(nn,axis=1,keepdims=True).clip(1e-9)
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
nrm=normals(C); X=np.abs(C[:,0]); Y=C[:,1]; ZZ=C[:,2]; side=np.sign(C[:,0])
wsum=lambda *k:sum(W[:,ix[n]] for n in names if any(n.startswith(q) for q in k))
arm=wsum('upperarm','lowerarm','wrist','finger','metacarpal'); leg=wsum('upperleg','lowerleg','foot','toe')
H=np.zeros(N); MASK={}; FIB=np.zeros(N); ALO=np.zeros(N); BEST=np.zeros(N)
def add(group,h,f,across,along,gate=1.0):
    """h: metres at the belly; f: 0..1 field."""
    global H
    f=np.nan_to_num(f)*gate; H=np.maximum(H,h*f) if h>0 else H+h*f
    if group:
        m=np.clip(f,0,1)**2.0; MASK[group]=np.maximum(MASK.get(group,0),m)
        b=f>BEST; BEST[b]=f[b]; FIB[b]=across[b]; ALO[b]=along[b]
def poly(pts,w):
    p=np.array(pts); q=np.stack([X,ZZ],1); d=np.full(N,9.); ins=np.zeros(N,bool)
    for i in range(len(p)):
        a,b=p[i],p[(i+1)%len(p)]; ab=b-a; t=np.clip(((q-a) @ ab)/(ab @ ab),0,1); d=np.minimum(d,np.linalg.norm(q-a-t[:,None]*ab,axis=1))
        c=((a[1]>q[:,1])!=(b[1]>q[:,1]))&(q[:,0]<(b[0]-a[0])*(q[:,1]-a[1])/(b[1]-a[1]+1e-12)+a[0]); ins^=c
    x=np.clip(np.where(ins,d,0)/w,0,1); return np.sqrt(1-(1-x)**2)
def fan(cx,cz): a=np.arctan2(ZZ-cz,X-cx); return a*4.0, np.hypot(X-cx,ZZ-cz)*10
def line(pts,w,front=True):
    q=np.stack([X,ZZ],1); d=np.full(N,9.)
    for a,b in zip(pts,pts[1:]):
        a=np.array(a);b=np.array(b);ab=b-a; t=np.clip(((q-a) @ ab)/(ab @ ab),0,1); d=np.minimum(d,np.linalg.norm(q-a-t[:,None]*ab,axis=1))
    return np.exp(-(d/w)**2)
fr=ss(.25,-.05,nrm[:,1])*(1-ss(.45,.75,arm))*(1-ss(.6,.9,leg)); bk=ss(-.25,.05,nrm[:,1])*(1-ss(.45,.75,arm))*(1-ss(.6,.9,leg))
frs=ss(.75,.35,nrm[:,1])*(1-ss(.45,.75,arm))
# --- chest
a,l=fan(.235,.50)
add('chest',.0125,poly([(.005,.548),(.10,.545),(.20,.525),(.222,.505),(.20,.472),(.165,.432),(.115,.408),(.06,.408),(.022,.426),(.005,.455)],.045),a,l,fr)
add('chest',.0105,poly([(.005,.553),(.03,.585),(.09,.600),(.16,.592),(.215,.55),(.222,.515),(.20,.528),(.10,.549)],.026),a,l,fr)
# --- belly
rows=[(.402,.352),(.350,.300),(.298,.246),(.242,.12)]
for i,(t,b) in enumerate(rows):
    xo=[.074,.070,.067,.058][i]; sl=.014 if i==0 else .003
    p=[(.004,t-sl),(.02,t-.001),(.045,t),(xo-.008,t-.006),(xo,(t+b)/2+.004),(xo-.007 if i<3 else .030,b+.007),(.045 if i<3 else .018,b),(.02 if i<3 else .010,b),(.004,b+.004)]
    add('core',.0088 if i<3 else .005,poly(p,.024 if i<3 else .03),X*60,ZZ*8,fr)
add('core',.0045,poly([(.073,.345),(.095,.375),(.125,.36),(.142,.31),(.15,.25),(.155,.20),(.115,.165),(.085,.19),(.068,.24)],.03),(X+ZZ)*40,(X-ZZ)*8,frs)
for cx,cz in ((.128,.425),(.139,.396),(.139,.366),(.131,.336)):
    u=((X-cx)*.80+(ZZ-cz)*.60)/.026; v=(-(X-cx)*.60+(ZZ-cz)*.80)/.0125; add('core',.0062,np.sqrt(np.clip(1-u*u-v*v,0,1)),v,u,frs)
add(None,-.0035,line([(.15,.205),(.105,.145),(.055,.085)],.008),X,X,fr)
add(None,-.0035,line([(0,.56),(0,.12)],.0055),X,X,fr)
# --- collarbone, neck
add(None,.0045,line([(.018,.598),(.07,.607),(.13,.622),(.185,.618)],.0065),X,X,ss(.3,-.2,nrm[:,1]))
add(None,-.004,line([(.05,.622),(.10,.634)],.012),X,X,ss(.3,-.2,nrm[:,1]))
add(None,.0055,line([(.014,.605),(.034,.655),(.056,.715)],.010),X,X,ss(.45,-.1,nrm[:,1]))
# --- back
a,l=fan(.20,.605); add('back',.0075,poly([(.004,.70),(.03,.70),(.052,.66),(.12,.632),(.19,.612),(.175,.588),(.10,.553),(.05,.475),(.014,.385),(.004,.385)],.03),a,l,bk)
a,l=fan(.215,.535); add('back',.0075,poly([(.085,.515),(.10,.542),(.14,.565),(.18,.572),(.208,.555),(.212,.53),(.20,.508),(.165,.495),(.125,.485),(.095,.49)],.032),a,l,bk)
add('back',.0055,poly([(.12,.480),(.16,.492),(.205,.505),(.212,.485),(.185,.462),(.145,.455)],.022),a,l,bk)
a,l=fan(.215,.495); latg=ss(-.75,-.35,nrm[:,1])*(1-ss(.45,.75,arm))
add('back',.0105,poly([(.022,.375),(.06,.462),(.115,.476),(.19,.478),(.206,.462),(.186,.405),(.155,.345),(.115,.28),(.06,.235),(.022,.225)],.05),a,l,latg)
add('back',.0085,poly([(.007,.37),(.030,.37),(.046,.30),(.044,.20),(.008,.185)],.020),X*55,ZZ*8,bk)
add(None,-.0065,line([(0,.655),(0,.19)],.0085),X,X,bk)
# --- seat
a,l=fan(.165,.02); gl=ss(-.55,-.05,nrm[:,1])*(1-ss(.8,.99,arm))
add('glutes',.0115,poly([(.006,.13),(.03,.182),(.09,.205),(.14,.175),(.165,.11),(.16,.055),(.12,.022),(.06,.012),(.012,.035)],.055),a*1.6,l,gl)
# --- limbs: t along the bone, angle around it from the front
def limb(A,B,front,skew=0):
    q=np.stack([X,Y,ZZ],1); u=B-A; L=np.linalg.norm(u); u=u/L; e1=np.array(front,float); e1-=e1 @ u*u; e1/=np.linalg.norm(e1); e2=np.cross(u,e1)
    if e2 @ np.array([1,0,.5])<0: e2=-e2
    r=q-A; return r @ u/L,np.degrees(np.arctan2(r @ e2,r @ e1)),L
def sp(group,h,TA,t0,t1,c0,c1,w,gate,peak=.5,p=.6):
    t,phi,L=TA; tau=np.clip((t-t0)/(t1-t0),0,1); g=math.log(.5)/math.log(peak); s=np.sin(np.pi*tau**g)**p
    c=c0+(c1-c0)*tau; d=(phi-c+180)%360-180; x=d/(w*np.maximum(s,.02)); f=np.sqrt(np.clip(1-x*x,0,1))*s**.7; f[(t<t0)|(t>t1)]=0
    add(group,h,f,x*.9+c*.03,t*7,gate)
ua=ss(.30,.70,wsum('upperarm','shoulder01','clavicle')+arm)*(X>.15); fa=ss(.3,.7,wsum('lowerarm')+.6*wsum('upperarm02'))
UA=limb(J['shoulder'],J['elbow'],(0,-1,0))
for c0,c1,w,h in ((36,72,36,.0095),(84,84,33,.0105),(134,98,34,.0095)): sp('shoulders',h,UA,-.32,.60,c0,c1,w,ua,.50,.55)
sp('biceps',.0125,UA,.27,.97,14,2,27,ua,.52); sp('biceps',.0125,UA,.27,.97,-22,-14,27,ua,.52)
sp(None,.005,UA,.48,1.02,62,50,17,ua)
sp('triceps',.0120,UA,.20,.80,128,140,30,ua,.42); sp('triceps',.0125,UA,.12,.84,-150,-166,34,ua,.5); sp('triceps',.006,UA,.55,.97,-128,-140,20,ua)
FA=limb(J['elbow'],J['hand'],(0,-1,0))
sp('forearms',.0080,FA,-.16,.62,48,30,30,fa,.4); sp('forearms',.0065,FA,.0,.72,104,80,24,fa,.36); sp('forearms',.0060,FA,.02,.75,150,130,20,fa,.38); sp('forearms',.0085,FA,.0,.66,-60,-40,40,fa,.36); sp('forearms',.0055,FA,.02,.74,-128,-120,26,fa,.38)
th=ss(.3,.7,wsum('upperleg','lowerleg01')+.4*wsum('pelvis')); TH=limb(J['upper-leg'],J['knee'],(0,-1,0))
sp('quads',.0095,TH,.04,.88,18,4,23,th,.45); sp('quads',.0110,TH,.10,.93,62,42,29,th,.52); sp('quads',.0130,TH,.42,1.0,-36,-34,27,th,.70)
sp(None,.0055,TH,-.02,.72,-66,-74,26,th,.4); sp(None,.005,TH,-.06,.36,86,74,15,th)
sp('hamstrings',.0100,TH,.16,.99,158,142,25,th,.5); sp('hamstrings',.0100,TH,.16,.99,-160,-146,25,th,.5); sp('hamstrings',.005,TH,.2,.9,180,180,12,th)
sp(None,.005,TH,.90,1.10,2,2,26,ss(.2,.6,leg))
ca=ss(.3,.7,wsum('lowerleg','foot')); CA=limb(J['knee'],J['ankle'],(0,-1,0))
sp('calves',.0140,CA,.0,.56,-152,-160,31,ca,.46); sp('calves',.0125,CA,.0,.50,148,158,28,ca,.46); sp('calves',.0055,CA,.26,.84,112,140,17,ca,.4); sp('calves',.0055,CA,.26,.84,-108,-138,17,ca,.4)
sp('calves',.0060,CA,.06,.74,30,14,17,ca,.35); sp('calves',.0040,CA,.06,.74,72,72,14,ca,.35)
# --- sharpen the body's own shape a little, then lay the muscles on it
base=smooth(C,40,.6); body=1-ss(.60,.68,ZZ); hand=wsum('wrist','finger','metacarpal','foot','toe')
C2=C+(C-base)*(.35*body*(1-ss(.1,.5,hand)))[:,None]; n2=normals(smooth(C2,8))
hd=ss(.655,.76,ZZ)[:,None]; C2=C2+(np.array([0,-.035,.70])+(C2-np.array([0,-.035,.70]))*np.array([.93,.93,.90])-C2)*hd
h=.30*smooth(H,4,.5)+.62*smooth(H,22,.6); C3=C2+n2*(h*(1-ss(.2,.6,hand)))[:,None]; C3=C3+(avg(C3)-C3)*.5
for k in MASK: MASK[k]=smooth(MASK[k],5,.5)
np.savez_compressed('fig.npz',C=C3,F=F,W=W,names=np.array(names),fib=FIB,alo=ALO,best=smooth(BEST,2,.5),**{'m_'+k:v for k,v in MASK.items()})
print({k:round(float(v.mean()),3) for k,v in MASK.items()})
