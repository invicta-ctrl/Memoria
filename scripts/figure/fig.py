"""Loads the sculpted figure into Blender with its armature, shorts and materials."""
import bpy, json, math, numpy as np
from mathutils import Matrix, Vector
exec(open(HERE+'/scene.py').read())
GROUPS=['chest','back','shoulders','biceps','triceps','forearms','core','glutes','quads','hamstrings','calves']
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
def make(name,C,F):
    me=bpy.data.meshes.new(name); me.vertices.add(len(C)); me.vertices.foreach_set('co',C.astype(np.float32).ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index',F.astype(np.int32).ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start',np.arange(0,F.size,4,dtype=np.int32)); me.update(calc_edges=True); me.polygons.foreach_set('use_smooth',np.ones(len(F),bool)); me.validate()
    o=bpy.data.objects.new(name,me); bpy.context.scene.collection.objects.link(o); return o
def attr(o,n,v): a=o.data.attributes.new(n,'FLOAT','POINT'); a.data.foreach_set('value',np.asarray(v,np.float32))
def nodes(name):
    m=bpy.data.materials.new(name); m.use_nodes=True; t=m.node_tree; return m,t,t.nodes['Principled BSDF']
from mathutils import Quaternion
from mathutils.kdtree import KDTree
def load():
    Z=np.load('fig.npz',allow_pickle=True); C,F,W,names=Z['C'],Z['F'],Z['W'],list(Z['names'])
    J={k:np.array(v) for k,v in json.load(open('joints.json')).items()}
    B=json.load(open('bones.json'))
    ar=bpy.data.armatures.new('rig'); R=bpy.data.objects.new('rig',ar); bpy.context.scene.collection.objects.link(R); bpy.context.view_layer.objects.active=R
    bpy.ops.object.mode_set(mode='EDIT'); eb={}
    for n,(h,t,p,r) in B.items(): b=ar.edit_bones.new(n); b.head=h; b.tail=t; b.roll=r; eb[n]=b
    for n,(h,t,p,r) in B.items():
        if p in eb: eb[n].parent=eb[p]
    bpy.ops.object.mode_set(mode='POSE')
    for pb in R.pose.bones: pb.rotation_mode='QUATERNION'
    def skin(o,WW):
        for i,n in enumerate(names):
            v=np.nonzero(WW[:,i]>.004)[0]
            if not len(v): continue
            g=o.vertex_groups.new(name=n); q=np.round(WW[v,i],2)
            for x in np.unique(q):
                if x>0: g.add(v[q==x].tolist(),float(x),'REPLACE')
        m=o.modifiers.new('a','ARMATURE'); m.object=R; m.use_deform_preserve_volume=True
        c=o.modifiers.new('c','CORRECTIVE_SMOOTH'); c.iterations=8; c.use_only_smooth=False; c.factor=.5
    body=make('body',C,F); skin(body,W); attr(body,'fib',Z['fib']); attr(body,'alo',Z['alo'])
    masks={g:Z['m_'+g] for g in GROUPS}
    masks.update({k:Z[k] for k in ('fib','alo','fib_shoulders','alo_shoulders') if k in Z.files})
    return body,R,masks,Z,names,J
def soften_hips(body,R,C):
    """Volume-preserving skinning swells a deeply bent hip into a ball; around the hips, most of the plain kind is mixed in."""
    hip=C[:,2].min()+.93; w=np.clip(1-(np.abs(C[:,2]-hip)-.05)/.13,0,1)*(np.abs(C[:,0])<.24); w=w*w*(3-2*w)*.92
    g=body.vertex_groups.new(name='plain_hips'); q=np.round(w,2)
    for x in np.unique(q):
        if x>0: g.add(np.nonzero(q==x)[0].tolist(),float(x),'REPLACE')
    m=body.modifiers.new('b','ARMATURE'); m.object=R; m.use_deform_preserve_volume=False; m.use_multi_modifier=True; m.vertex_group='plain_hips'
    body.modifiers.move(body.modifiers.find('b'),body.modifiers.find('a')+1)
    body.modifiers['c'].iterations=18
def shorts(P,Z,J,names,masks):
    """The shorts, made from the skin as it is posed now (P), so that they follow the thighs and nothing pokes through."""
    C,F,W=Z['C'],Z['F'],Z['W']
    # which skin they cover is chosen on the standing body
    X=np.abs(C[:,0]); u=J['knee']-J['upper-leg']; L=np.linalg.norm(u); q=np.stack([X,C[:,1],C[:,2]],1); t=(q-J['upper-leg'])@(u/L)/L
    arm=sum(W[:,i] for i,n in enumerate(names) if any(n.startswith(k) for k in('upperarm','lowerarm','wrist','finger','metacarpal')))
    sel=(C[:,2]<.178+.10*np.clip(C[:,1],-.1,.1))&(t<.40)&(arm<.3); f=F[sel[F].all(1)]; used=np.unique(f); re=-np.ones(len(C),int); re[used]=np.arange(len(used)); f=re[f]; S=P[used].copy(); n=len(S)
    e=np.concatenate([np.stack([f[:,a],f[:,(a+1)%4]],1) for a in range(4)]); s_=np.sort(e,1); un,ct=np.unique(s_,axis=0,return_counts=True); bd=np.zeros(n,bool); be=un[ct==1]; bd[be.ravel()]=True
    a=np.concatenate([un[:,0],un[:,1]]); b=np.concatenate([un[:,1],un[:,0]]); bs=set(map(tuple,be))
    isb=np.array([ (x,y) in bs or (y,x) in bs if bd[x] and bd[y] else False for x,y in zip(a,b)]); ok=np.where(bd[a],isb,True); a,b=a[ok],b[ok]; d=np.bincount(a,minlength=n).clip(1)
    def sm_(v,it,w=.5):
        for _ in range(it): v=v+(np.stack([np.bincount(a,v[b,k],minlength=n) for k in range(v.shape[1])],1)/d[:,None]-v)*w
        return v
    S=sm_(S,90,.6); fn=np.cross(S[f[:,2]]-S[f[:,0]],S[f[:,3]]-S[f[:,1]]); nn=np.zeros((n,3))
    for k in range(4):
        for c in range(3): nn[:,c]+=np.bincount(f[:,k],fn[:,c],minlength=n)
    nn/=np.linalg.norm(nn,axis=1,keepdims=True).clip(1e-9); nn=sm_(nn,20)
    tt=t[used]; S=S+nn*(.0095+.004*np.clip(tt/.4,0,1))[:,None]
    # cloth never goes under the skin, however deep the joint folds
    pn=np.cross(P[F[:,2]]-P[F[:,0]],P[F[:,3]]-P[F[:,1]]); bn=np.zeros((len(P),3))
    for k in range(4):
        for c in range(3): bn[:,c]+=np.bincount(F[:,k],pn[:,c],minlength=len(P))
    bn/=np.linalg.norm(bn,axis=1,keepdims=True).clip(1e-9)
    kd=KDTree(len(used)); [kd.insert(Vector(P[i]),k) for k,i in enumerate(used)]; kd.balance()
    for _ in range(2):
        near=used[[kd.find(Vector(p))[1] for p in S]]; gap=((S-P[near])*bn[near]).sum(1); S=S+bn[near]*np.clip(.0055-gap,0,.05)[:,None]
    sh=make('shorts',S,f); attr(sh,'fib',Z['fib'][used]); attr(sh,'alo',Z['alo'][used]); masks['shorts']=masks['glutes'][used]; m=sh.modifiers.new('s','SOLIDIFY'); m.thickness=.0035; m.offset=0
    return sh
def turn(R,bone,axis,deg):
    pb=R.pose.bones[bone]; bpy.context.view_layer.update(); h=pb.matrix.translation.copy(); pb.matrix=Matrix.Translation(h)@Matrix.Rotation(math.radians(deg),4,Vector(axis))@Matrix.Translation(-h)@pb.matrix; bpy.context.view_layer.update()
def skin_mat(o,masks,on,col=((.85,.10,.006),(1.0,.33,.03)),grey=.16,power=.85,rough=.40):
    if 'fib_shoulders' in masks and len(o.data.vertices)==len(masks['fib']):
        # the shoulder's own fibres while it is lit (anatomy.py)
        for k in ('fib','alo'):
            v=np.where((masks['shoulders']>.05)&bool(on.get('shoulders')),masks[k+'_shoulders'],masks[k]).astype(np.float32)
            o.data.attributes[k].data.foreach_set('value',v)
        o.data.update()
    g=np.zeros(len(o.data.vertices))
    for k,v in on.items(): g=np.maximum(g,masks[k]*v)
    if 'glow' in o.data.attributes: o.data.attributes.remove(o.data.attributes['glow'])
    attr(o,'glow',g)
    m,t,b=nodes('skin'); N=t.nodes; K=t.links
    def at(n): a=N.new('ShaderNodeAttribute'); a.attribute_name=n; return a.outputs['Fac']
    co=N.new('ShaderNodeCombineXYZ'); mu=N.new('ShaderNodeMath'); mu.operation='MULTIPLY'; mu.inputs[1].default_value=15; K.new(at('fib'),mu.inputs[0]); K.new(mu.outputs[0],co.inputs[0]); K.new(at('alo'),co.inputs[1])
    nz=N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value=1.6; nz.inputs['Detail'].default_value=5; nz.inputs['Roughness'].default_value=.62; K.new(co.outputs[0],nz.inputs['Vector'])
    gl=at('glow')
    ra=N.new('ShaderNodeValToRGB'); ra.color_ramp.elements[0].position=.34; ra.color_ramp.elements[1].position=.66; ra.color_ramp.elements[0].color=(.16,.008,.002,1); ra.color_ramp.elements[1].color=(*col[1],1); e=ra.color_ramp.elements.new(.5); e.color=(*col[0],1); K.new(nz.outputs[0],ra.inputs[0])
    mx=N.new('ShaderNodeMix'); mx.data_type='RGBA'; mr=N.new('ShaderNodeMapRange'); mr.interpolation_type='SMOOTHSTEP'; mr.inputs['From Min'].default_value=.06; mr.inputs['From Max'].default_value=.42; K.new(gl,mr.inputs['Value']); K.new(mr.outputs[0],mx.inputs['Factor']); mx.inputs['A'].default_value=(grey,grey*1.01,grey*1.04,1); K.new(ra.outputs[0],mx.inputs['B']); K.new(mx.outputs['Result'],b.inputs['Base Color'])
    K.new(ra.outputs[0],b.inputs['Emission Color']); p=N.new('ShaderNodeMath'); p.operation='POWER'; p.inputs[1].default_value=2.0; K.new(gl,p.inputs[0]); q=N.new('ShaderNodeMath'); q.operation='MULTIPLY'; q.inputs[1].default_value=power; K.new(p.outputs[0],q.inputs[0]); K.new(q.outputs[0],b.inputs['Emission Strength'])
    # skin grain everywhere, fibres where the muscle shows
    tc=N.new('ShaderNodeTexCoord'); n2=N.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=260; n2.inputs['Detail'].default_value=3; K.new(tc.outputs['Object'],n2.inputs['Vector'])
    b1=N.new('ShaderNodeBump'); b1.inputs['Strength'].default_value=.22; b1.inputs['Distance'].default_value=.001; K.new(n2.outputs[0],b1.inputs['Height'])
    b2=N.new('ShaderNodeBump'); b2.inputs['Distance'].default_value=.0035; s=N.new('ShaderNodeMath'); s.operation='MULTIPLY'; s.inputs[1].default_value=.9; K.new(gl,s.inputs[0]); K.new(s.outputs[0],b2.inputs['Strength']); K.new(nz.outputs[0],b2.inputs['Height']); K.new(b1.outputs[0],b2.inputs['Normal']); K.new(b2.outputs[0],b.inputs['Normal'])
    b.inputs['Roughness'].default_value=rough; b.inputs['Coat Weight'].default_value=.06; b.inputs['Coat Roughness'].default_value=.3
    b.inputs['Subsurface Weight'].default_value=.0
    o.data.materials.clear(); o.data.materials.append(m)
def cloth(o):
    m,t,b=nodes('cloth'); b.inputs['Base Color'].default_value=(.012,.012,.013,1); b.inputs['Roughness'].default_value=.72; b.inputs['Sheen Weight'].default_value=.25
    tc=t.nodes.new('ShaderNodeTexCoord'); n=t.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=9; n.inputs['Detail'].default_value=4; bu=t.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=.5; bu.inputs['Distance'].default_value=.006
    t.links.new(tc.outputs['Object'],n.inputs['Vector']); t.links.new(n.outputs[0],bu.inputs['Height']); t.links.new(bu.outputs[0],b.inputs['Normal']); o.data.materials.append(m)
def studio(dark=False,k=1.0):
    if dark:
        world(.07); area((-1.6,-2.4,2.6),(0,0,.4),.9,82*k); area((-.6,-3.2,-.3),(0,0,-.4),1.4,20*k); area((2.0,1.4,1.6),(0,0,.4),.6,95*k,(1,.80,.66)); area((-2.0,1.5,1.2),(0,0,.2),.6,60*k,(1,.88,.8)); area((1.8,-1.4,-.2),(0,0,0),1.2,11*k,(1,.66,.45))
    else:
        world(.42); area((-1.7,-2.2,2.7),(0,0,.4),.9,62*k); area((2.1,1.0,1.9),(0,0,.4),.7,62*k); area((-2.0,1.3,1.0),(0,0,.2),.7,42*k); area((1.8,-1.8,.4),(0,0,.1),1.4,14*k)
def stand(R,arm=33,lean=0):
    for s,sg in (('L',1),('R',-1)):
        turn(R,'upperarm01.'+s,(0,1,0),sg*arm); turn(R,'lowerarm01.'+s,(0,1,0),sg*6); turn(R,'lowerarm01.'+s,(1,0,0),8)
        turn(R,'upperleg01.'+s,(0,1,0),sg*6)

def fingers(R,s,curl):
    sg=1 if s=='L' else -1
    for i in range(2,6):
        for j in (1,2,3):
            pb=R.pose.bones[f'finger{i}-{j}.{s}']; pb.rotation_quaternion=pb.rotation_quaternion@Quaternion((1,0,0),math.radians(curl*(.7 if j==3 else 1)))
    for j in (2,3): pb=R.pose.bones[f'finger1-{j}.{s}']; pb.rotation_quaternion=pb.rotation_quaternion@Quaternion((1,0,0),math.radians(curl*.5))
    bpy.context.view_layer.update()

def run(R):
    for s,sg in (('L',1),('R',-1)): turn(R,'upperarm01.'+s,(0,1,0),sg*40)
    turn(R,'spine05',(1,0,0),9); turn(R,'spine03',(1,0,0),5); turn(R,'neck01',(1,0,0),-8)
    turn(R,'spine04',(0,0,1),10); turn(R,'spine02',(0,0,1),8); turn(R,'neck02',(0,0,1),-14)
    turn(R,'upperleg01.L',(0,1,0),5); turn(R,'upperleg01.R',(0,1,0),-5)
    turn(R,'upperleg01.L',(1,0,0),-72); turn(R,'lowerleg01.L',(1,0,0),92); turn(R,'foot.L',(1,0,0),8)
    turn(R,'upperleg01.R',(1,0,0),30); turn(R,'lowerleg01.R',(1,0,0),34); turn(R,'foot.R',(1,0,0),38)
    turn(R,'upperarm01.R',(1,0,0),-42); turn(R,'lowerarm01.R',(1,0,0),-88)
    turn(R,'upperarm01.L',(1,0,0),52); turn(R,'lowerarm01.L',(1,0,0),-82)
    for s in 'LR': fingers(R,s,48)
