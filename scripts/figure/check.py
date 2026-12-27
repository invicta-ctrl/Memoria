"""Loads live.glb back into Blender, checks it and draws it: python -I go.py check.py [clip ...]
Sheets and stills go to test-results/figure/. Plain linear skinning and one ordinary material, as three.js draws it."""
import bpy, json, math, struct, sys
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw

GLB=HERE+'../../src/figure/live.glb'; OUT=HERE+'../../test-results/figure/'
import os; os.makedirs(OUT,exist_ok=True)
exec(open(HERE+'scene.py').read())
raw=open(GLB,'rb').read(); doc=json.loads(raw[20:20+struct.unpack('<I',raw[12:16])[0]])
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; sc.render.fps=24
bpy.ops.import_scene.gltf(filepath=GLB)

O={o.name.split('.')[0]:o for o in sc.objects if o.type=='MESH'}; rig=next(o for o in sc.objects if o.type=='ARMATURE'); body=O['body']; shorts=O['shorts']
for o in list(sc.objects):
    if o.name.startswith('Icosphere'): o.hide_render=True
clips=[a['name'] for a in doc['animations']]
print('file',len(raw)//1024,'kB; bones',len(rig.data.bones),'; clips',clips)
for o in (body,shorts):
    me=o.data; me.calc_loop_triangles()
    print(o.name,'points',len(me.vertices),'tris',len(me.loop_triangles),'colours',[a.name for a in me.color_attributes],'uv',len(me.uv_layers),
          'morphs',len(me.shape_keys.key_blocks)-1 if me.shape_keys else 0,'most weights on a point',max(len(v.groups) for v in me.vertices))
col=np.array([c.color[:] for c in body.data.color_attributes[0].data])
NAMES=['none','chest','back','shoulders','biceps','triceps','forearms','core','glutes','quads','hamstrings','calves']
ids=np.round(col[:,0]*16).astype(int)   # the importer keeps byte colours as they are stored
print('muscle numbers',{NAMES[i]:int((ids==i).sum()) for i in np.unique(ids)})

def show(clip):
    for idb in [rig]+[m.data.shape_keys for m in (body,shorts)]:
        ad=idb.animation_data
        if not ad: continue
        ad.action=None
        for t in ad.nla_tracks: t.mute=t.name!=clip or ('bare' in sys.argv and idb!=rig); t.is_solo=False
def length(clip):
    a=next(a for a in doc['animations'] if a['name']==clip)
    return doc['accessors'][a['samplers'][-1]['input']]['max'][0] if clip else 0
def posed(o):
    e=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=e.to_mesh(); V=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',V)
    me.calc_loop_triangles(); t=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',t); e.to_mesh_clear()
    M=np.array(o.matrix_world); return V.reshape(-1,3) @ M[:3,:3].T+M[:3,3], t.reshape(-1,3)
def bone(n): return np.array(rig.matrix_world @ rig.pose.bones[n].head)
# ---------------------------------------------------------------- the file's own numbers, to shade as three.js does
BIN=raw[20+struct.unpack('<I',raw[12:16])[0]+8:]
def data(i):
    a=doc['accessors'][i]; dt={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}[a['componentType']]
    w={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]; out=np.zeros((a['count'],w),dt)
    def read(view,count,t,width):
        v=doc['bufferViews'][view]; step=v.get('byteStride',width*np.dtype(t).itemsize)
        return np.frombuffer(np.frombuffer(BIN,np.uint8,count*step if 'byteStride' in v else count*width*np.dtype(t).itemsize,v.get('byteOffset',0)).reshape(count,step)[:,:width*np.dtype(t).itemsize].tobytes(),t).reshape(count,width)
    if 'bufferView' in a: out=read(a['bufferView'],a['count'],dt,w).copy()
    if 'sparse' in a:
        sp=a['sparse']; idx=read(sp['indices']['bufferView'],sp['count'],np.uint16,1)[:,0]; out[idx]=read(sp['values']['bufferView'],sp['count'],dt,w)
    return out/{np.int8:127,np.uint8:255,np.int16:32767,np.uint16:65535}[dt] if a.get('normalized') else out
JOINT_NAMES=[doc['nodes'][j]['name'] for j in doc['skins'][0]['joints']]
def yup(v): return np.stack([v[:,0],-v[:,2],v[:,1]],1)
FILE={}
for mesh in doc['meshes']:
    pr=mesh['primitives'][0]; at=pr['attributes']
    FILE[mesh['name']]=dict(n=yup(data(at['NORMAL']).astype(float)),j=data(at['JOINTS_0']).astype(int),w=data(at['WEIGHTS_0']).astype(float),
                            d=[yup(data(t['NORMAL']).astype(float)) for t in pr['targets']])
def three_normals(o,name):
    """normalize(skin matrix x (normal + morphs)), as the browser's vertex shader has it."""
    F_=FILE[name]; M=np.array([np.array(rig.pose.bones[n].matrix @ rig.data.bones[n].matrix_local.inverted())[:3,:3] for n in JOINT_NAMES])
    n=F_['n']+sum(k.value*d for k,d in zip(list(o.data.shape_keys.key_blocks)[1:],F_['d']))
    out=np.einsum('vk,vkab,vb->va',F_['w'],M[F_['j']],n); return out/np.linalg.norm(out,axis=1,keepdims=True).clip(1e-9)
def freeze():
    """Still copies of the posed meshes with the browser's normals, shown instead of the live ones."""
    bpy.context.view_layer.update()
    for o,name in ((body,'body'),(shorts,'shorts')):
        old=sc.objects.get('still_'+name)
        if old: bpy.data.meshes.remove(old.data)
        e=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=bpy.data.meshes.new_from_object(e)
        me.transform(o.matrix_world); me.normals_split_custom_set_from_vertices(three_normals(o,name).tolist())
        me.materials.clear(); me.materials.append(o.data.materials[0])
        k=bpy.data.objects.new('still_'+name,me); sc.collection.objects.link(k); o.hide_render=True
want=[a for a in sys.argv[1:] if a in clips] or clips
for clip in want:
    show(clip); n=round(length(clip)*24)
    low=[];through=[];bar=[];ends=[];toes=[]
    for f in range(n+1):
        sc.frame_set(f); V,T=posed(body); S,ST=posed(shorts)
        low.append(V[:,2].min()); ends.append(np.array([bone(b.name) for b in rig.pose.bones]))
        bar.append((bone('grip.L')+bone('grip.R'))/2)
        feet=V[V[:,2]<.03]; toes.append(feet[:,1].min())
        if f%6==0:
            # skin that has come out through the cloth: cloth just under the skin and none over it
            bv=BVHTree.FromPolygons(S.tolist(),ST.tolist()); nr=np.zeros_like(V)
            fn=np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]])
            for k in range(3): np.add.at(nr,T[:,k],fn)
            nr/=np.linalg.norm(nr,axis=1,keepdims=True).clip(1e-12)
            count=0; deepest=0
            for i in np.nonzero((V[:,2]>.5)&(V[:,2]<1.15)&(np.abs(V[:,0])<.3))[0]:
                v=Vector(V[i]); out=Vector(nr[i])
                loc,_,_,dist=bv.ray_cast(v-out*.001,-out,.025)
                if loc is not None and bv.ray_cast(v+out*.0005,out,.04)[0] is None: count+=1; deepest=max(deepest,dist)
            through.append((count,round(deepest*1000),f))
    bar=np.array(bar); ends=np.array(ends)
    sc.frame_set(n//2 if clip!='squat' else round(.56*n)); g=posed(body)[0]; me=body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    me.calc_loop_triangles(); tri=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',tri); tri=tri.reshape(-1,3)
    fn=np.cross(g[tri[:,1]]-g[tri[:,0]],g[tri[:,2]]-g[tri[:,0]]); gn=np.zeros_like(g)
    for k in range(3): np.add.at(gn,tri[:,k],fn)
    ok=np.linalg.norm(gn,axis=1)>1e-12; gn[ok]/=np.linalg.norm(gn[ok],axis=1,keepdims=True)
    off=np.degrees(np.arccos(np.clip((gn*three_normals(body,'body')).sum(1),-1,1)))[ok]
    if 'why' in sys.argv:
        F_=FILE['body']; M=np.array([np.array(rig.pose.bones[x].matrix @ rig.data.bones[x].matrix_local.inverted())[:3,:3] for x in JOINT_NAMES])
        plain=np.einsum('vk,vkab,vb->va',F_['w'],M[F_['j']],F_['n']); plain/=np.linalg.norm(plain,axis=1,keepdims=True).clip(1e-9)
        o2=np.degrees(np.arccos(np.clip((gn*plain).sum(1),-1,1)))
        b=ok&(np.degrees(np.arccos(np.clip((gn*three_normals(body,'body')).sum(1),-1,1)))>60)
        lead=F_['j'][np.arange(len(g)),F_['w'].argmax(1)]
        print('without morph normals over 60:',int((o2[ok]>60).sum()),'; bad by joint',{JOINT_NAMES[i]:int((lead[b]==i).sum()) for i in np.unique(lead[b])})
        sc.frame_set(0); g0=posed(body)[0]; g2=np.zeros_like(g0)
        fn=np.cross(g0[tri[:,1]]-g0[tri[:,0]],g0[tri[:,2]]-g0[tri[:,0]])
        for k in range(3): np.add.at(g2,tri[:,k],fn)
        g2/=np.linalg.norm(g2,axis=1,keepdims=True).clip(1e-12); o3=np.degrees(np.arccos(np.clip((g2*three_normals(body,'body')).sum(1),-1,1)))[ok]
        print('at the first frame over 60:',int((o3>60).sum()))
    print(f'{clip}: browser normals against the surface, middle frame: 99th centile {np.percentile(off,99):.0f} deg, over 60 deg {int((off>60).sum())} of {len(off)}')
    print(f'{clip}: {n+1} frames; lowest point {min(low)*1000:.0f}..{max(low)*1000:.0f} mm; toe line moves {(max(toes)-min(toes))*1000:.0f} mm;'
          f' hands midpoint sideways {np.ptp(bar[:,0])*1000:.0f}, fore-aft {np.ptp(bar[:,1])*1000:.0f}, up-down {np.ptp(bar[:,2])*1000:.0f} mm;'
          f' first vs last frame {np.abs(ends[0]-ends[-1]).max()*1000:.1f} mm; skin past cloth, worst (points, mm, frame) {max(through)}')

# ---------------------------------------------------------------- pictures
def mat(o,lit):
    """The file's own material, with the worked muscles glowing the way the app can draw them."""
    m=o.data.materials[0]; t=m.node_tree; N=t.nodes; K=t.links; b=next(n for n in N if n.type=='BSDF_PRINCIPLED')
    for x in [n for n in N if n.name.startswith('lit')]: N.remove(x)
    if o.data.color_attributes and b.inputs['Base Color'].is_linked:   # the importer multiplies COLOR_0 in; it is data
        K.remove(b.inputs['Base Color'].links[0]); b.inputs['Base Color'].default_value=doc['materials'][0 if o is body else 1]['pbrMetallicRoughness']['baseColorFactor']
    b.inputs['Emission Strength'].default_value=0
    if 'flat' in sys.argv and b.inputs['Normal'].is_linked: K.remove(b.inputs['Normal'].links[0])
    if not lit: return
    a=o.data.color_attributes[0].name
    def node(type,name,**kw):
        x=N.new(type); x.name='lit'+name
        for k,v in kw.items(): setattr(x,k,v)
        return x
    # red is a muscle number, so the choice is made at each point and only the result is blended across a face
    cd=o.data.color_attributes[0]; c=np.zeros(len(cd.data)*4,np.float32); cd.data.foreach_get('color',c); c=c.reshape(-1,4)
    want=np.isin(np.round(c[:,0]*16),[NAMES.index(x) for x in lit]); t_=np.clip(c[:,1]/.45,0,1); val=(want*t_*t_*(3-2*t_)).astype(np.float32)
    dom=cd.domain   # removing a layer moves the others
    if 'glow' in o.data.attributes: o.data.attributes.remove(o.data.attributes['glow'])
    o.data.attributes.new('glow','FLOAT',dom).data.foreach_set('value',val)
    g=node('ShaderNodeAttribute','g',attribute_name='glow')
    class _: outputs=[g.outputs['Fac']]
    g=_
    img=next((i for i in bpy.data.images if i.name.startswith('detail')),None)
    # accent x (0.35 + smoothstep(0.15, 0.85, fibre)), mixed in by the glow, and a little of it given off
    img=next((i for i in bpy.data.images if i.name.startswith('detail')),None)
    f=node('ShaderNodeMapRange','f',interpolation_type='SMOOTHSTEP'); f.inputs['From Min'].default_value=.15; f.inputs['From Max'].default_value=.85; f.inputs['To Min'].default_value=.35; f.inputs['To Max'].default_value=1.35
    f.inputs['Value'].default_value=.5
    if img and o is body:
        tx=node('ShaderNodeTexImage','t',image=img); img.colorspace_settings.name='Non-Color'; s2=node('ShaderNodeSeparateColor','s2'); K.new(tx.outputs[0],s2.inputs[0]); K.new(s2.outputs[1],f.inputs['Value'])
    ac=node('ShaderNodeVectorMath','ac',operation='SCALE'); ac.inputs[0].default_value=(1.0,.208,.006); K.new(f.outputs[0],ac.inputs['Scale'])
    k=node('ShaderNodeMath','k',operation='MULTIPLY'); k.inputs[1].default_value=.95; K.new(g.outputs[0],k.inputs[0])
    mx=node('ShaderNodeMix','m',data_type='RGBA'); mx.inputs['A'].default_value=b.inputs['Base Color'].default_value; K.new(k.outputs[0],mx.inputs['Factor']); K.new(ac.outputs[0],mx.inputs['B']); K.new(mx.outputs['Result'],b.inputs['Base Color'])
    e=node('ShaderNodeMath','e',operation='MULTIPLY'); e.inputs[1].default_value=.08; K.new(g.outputs[0],e.inputs[0]); K.new(e.outputs[0],b.inputs['Emission Strength']); b.inputs['Emission Color'].default_value=(1.0,.208,.006,1)
LIT={'squat':['quads','glutes','hamstrings','core'],'curl':['biceps','forearms'],'stand':[]}
world(.55); area((-2.0,-2.4,2.6),(0,0,1.1),1.2,75); area((2.2,1.2,2.2),(0,0,1.2),.6,110); area((-2.3,1.4,1.6),(0,0,1.1),.6,80); area((2.0,-2.0,.6),(0,0,.8),1.6,14)
setup(380,560,16); sc.cycles.use_denoising=True; sc.render.threads_mode='FIXED'; sc.render.threads=8
camera=cam((0,-6,1.0),(0,0,.9),lens=110)
def look(yaw,height=.92,dist=6.0,lens=110):
    a=math.radians(yaw); camera.location=(math.sin(a)*dist,-math.cos(a)*dist,height+.12); camera.data.lens=lens
    camera.rotation_euler=(Vector((0,0,height))-camera.location).to_track_quat('-Z','Y').to_euler()
def draw(path):
    shot(path); im=Image.open(path).convert('RGBA'); bg=Image.new('RGBA',im.size,(233,233,235,255)); bg.alpha_composite(im); return bg.convert('RGB')
# a bar and a handle so that the grips can be judged; not part of the file
def rod(r,l):
    me=bpy.data.meshes.new('rod'); import bmesh; bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=20,radius1=r,radius2=r,depth=l); bm.to_mesh(me); bm.free()
    o=bpy.data.objects.new('rod',me); sc.collection.objects.link(o); m=bpy.data.materials.new('steel'); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Metallic'].default_value=1; p.inputs['Base Color'].default_value=(.06,.06,.065,1); p.inputs['Roughness'].default_value=.35; me.materials.append(m); return o
bar=rod(.014,2.0); ends=[rod(.016,.15),rod(.016,.15)]
def props(clip):
    bpy.context.view_layer.update(); bar.hide_render=clip!='squat'
    for e in ends: e.hide_render=clip!='curl'
    l,r=Vector(bone('grip.L')),Vector(bone('grip.R'))
    bar.location=(l+r)/2; bar.rotation_euler=(l-r).to_track_quat('Z','Y').to_euler()
    for e,n in zip(ends,('grip.L','grip.R')):
        M=rig.matrix_world @ rig.pose.bones[n].matrix
        e.location=bone(n); e.rotation_euler=grip_axis(n).to_track_quat('Z','Y').to_euler()
def grip_axis(n):
    """World direction of the grip node's own x axis (the handle)."""
    pb=rig.pose.bones[n]; rest=pb.bone.matrix_local.to_3x3()
    node=next(x for x in doc['nodes'] if x['name']==n); x,y,z,w=node.get('rotation',[0,0,0,1])
    ax=Vector((1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w))); ax=Vector((ax.x,-ax.z,ax.y))   # glTF axes -> Blender
    return (rig.matrix_world.to_3x3() @ pb.matrix.to_3x3() @ rest.inverted()) @ ax

if 'close' in sys.argv:
    # the hard places, large: both grips, the deepest hip and knee, the bent elbow
    shots=[('curl',.38,'grip.L',20,.55,'curl grip front'),('curl',.38,'grip.L',100,.55,'curl grip side'),('curl',.38,'forearm.L',70,1.1,'curl elbow'),
           ('squat',.56,'grip.R',180,.55,'squat grip back'),('squat',.56,'thigh.L',55,1.7,'squat hip and knee'),('squat',.56,'thigh.L',130,1.7,'squat hip behind'),
           ('squat',.56,'hips',180,1.1,'squat hips behind'),('squat',.56,'hips',0,1.1,'squat hips front')]
    if 'shoulders' in sys.argv: shots=[('stand',0,'chest',0,1.0,'stand front'),('stand',0,'chest',40,1.0,'stand 3/4'),('squat',0,'chest',0,1.0,'squat front'),('squat',0,'chest',40,1.0,'squat 3/4'),
                                      ('stand',0,'chest',90,1.0,'stand side'),('stand',0,'chest',180,1.0,'stand back'),('squat',0,'chest',90,1.0,'squat side'),('squat',0,'chest',180,1.0,'squat back')]
    if 'torso' in sys.argv: shots=[('curl',.38,'chest',0,.8,'chest'),('curl',.38,'spine',0,.8,'waist'),('curl',.38,'spine',60,.8,'waist side'),('curl',.38,'chest',180,.9,'back'),
                                  ('stand',0,'hips',90,.6,'hip side'),('stand',0,'hips',0,.6,'hips'),('stand',0,'hips',180,.6,'hips behind'),('stand',0,'head',0,.6,'head')]
    sheet=Image.new('RGB',(560*4,560*2),'white'); d=ImageDraw.Draw(sheet); sc.render.resolution_x=sc.render.resolution_y=560
    for i,(clip,m,b,yaw,wide,label) in enumerate(shots):
        show(clip); mat(body,[] if 'shoulders' in sys.argv or 'plain' in sys.argv else LIT[clip]); mat(shorts,[]); sc.frame_set(round(m*round(length(clip)*24))); props(clip); freeze()
        t=Vector(bone(b)); a=math.radians(yaw); camera.location=t+Vector((math.sin(a)*3,-math.cos(a)*3,.35)); camera.data.lens=36*3.02/wide
        camera.rotation_euler=(t-camera.location).to_track_quat('-Z','Y').to_euler()
        sheet.paste(draw(OUT+'_tmp.png'),((i%4)*560,(i//4)*560)); d.text(((i%4)*560+8,(i//4)*560+8),label,fill=(40,40,40))
    name='close'+('-torso' if 'torso' in sys.argv else '')+('-shoulders' if 'shoulders' in sys.argv else '')+('-flat' if 'flat' in sys.argv else '')+'.jpg'; sheet.save(OUT+name,quality=92); print('wrote',name)
elif 'refs' not in sys.argv:
    for clip in want:
        show(clip); mat(body,LIT[clip]); mat(shorts,[])
        n=round(length(clip)*24); moments=[0,.25,.5,.75,.9] if clip=='stand' else [0,.3,.56,.75,.9] if clip=='squat' else [0,.18,.38,.62,.82]
        if 'quick' in sys.argv: moments=[0,.56 if clip=='squat' else .38]
        sheet=Image.new('RGB',(380*(len(moments) if 'quick' not in sys.argv else 8),560*(4 if 'quick' not in sys.argv else 1)),'white'); d=ImageDraw.Draw(sheet)
        for c,m in enumerate(moments):
            sc.frame_set(round(m*n)); props(clip); freeze()
            for r,yaw in enumerate((0,40,90,180)):
                look(yaw,.9,6.2)
                at=(c*380,r*560) if 'quick' not in sys.argv else ((c*4+r)*380,0)
                sheet.paste(draw(OUT+'_tmp.png'),at); d.text((at[0]+8,at[1]+8),f'{clip} {m:.2f} {("front","three quarters","left side","back")[r]}',fill=(40,40,40))
        sheet.save(OUT+(f'sheet-{clip}.jpg' if 'quick' not in sys.argv else f'quick-{clip}{"-bare" if "bare" in sys.argv else ""}.jpg'),quality=90); print('wrote sheet',clip)
else:
    # beside each reference, at the same height on screen
    R=HERE+'../../docs/looks/studio/refs/'
    def pair(ref,box,clip,frame,yaw,height,dist,lens,lit,name,size=(700,980),prop=True):
        ref_im=Image.open(R+ref).convert('RGB').crop(box); ref_im=ref_im.resize((round(ref_im.width*size[1]/ref_im.height),size[1]),Image.LANCZOS)
        show(clip); mat(body,lit); mat(shorts,[]); sc.frame_set(frame); props(clip); freeze()
        if not prop: bar.hide_render=True; [setattr(e,'hide_render',True) for e in ends]
        sc.render.resolution_x,sc.render.resolution_y=size; sc.cycles.samples=40; look(yaw,height,dist,lens)
        ours=draw(OUT+'_tmp.png'); im=Image.new('RGB',(ref_im.width+size[0]+16,size[1]),'white'); im.paste(ref_im,(0,0)); im.paste(ours,(ref_im.width+16,0)); im.save(OUT+name,quality=92); print('wrote',name)
    pair('6-vital-figure.jpg',(487,190,825,690),'stand',0,-8,1.32,4.0,150,['core'],'beside-6.jpg')
    pair('4-light-workout-detail.jpg',(140,120,355,410),'curl',31,0,1.30,4.0,150,[],'beside-4.jpg')
    pair('1-dark-figure-and-workout.jpg',(100,270,440,700),'stand',0,32,.9,6.2,110,['quads'],'beside-1.jpg',prop=False)
os.remove(OUT+'_tmp.png')
