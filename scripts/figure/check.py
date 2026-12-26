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
        for t in ad.nla_tracks: t.mute=t.name!=clip; t.is_solo=False
def length(clip):
    a=next(a for a in doc['animations'] if a['name']==clip)
    return doc['accessors'][a['samplers'][-1]['input']]['max'][0] if clip else 0
def posed(o):
    e=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=e.to_mesh(); V=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',V)
    me.calc_loop_triangles(); t=np.empty(len(me.loop_triangles)*3,int); me.loop_triangles.foreach_get('vertices',t); e.to_mesh_clear()
    M=np.array(o.matrix_world); return V.reshape(-1,3) @ M[:3,:3].T+M[:3,3], t.reshape(-1,3)
def bone(n): return np.array(rig.matrix_world @ rig.pose.bones[n].head)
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
    print(f'{clip}: {n+1} frames; lowest point {min(low)*1000:.0f}..{max(low)*1000:.0f} mm; toe line moves {(max(toes)-min(toes))*1000:.0f} mm;'
          f' hands midpoint sideways {np.ptp(bar[:,0])*1000:.0f}, fore-aft {np.ptp(bar[:,1])*1000:.0f}, up-down {np.ptp(bar[:,2])*1000:.0f} mm;'
          f' first vs last frame {np.abs(ends[0]-ends[-1]).max()*1000:.1f} mm; skin past cloth, worst (points, mm, frame) {max(through)}')

# ---------------------------------------------------------------- pictures
def mat(o,lit):
    """The file's own material, with the worked muscles glowing the way the app can draw them."""
    m=o.data.materials[0]; t=m.node_tree; N=t.nodes; K=t.links; b=next(n for n in N if n.type=='BSDF_PRINCIPLED')
    for x in [n for n in N if n.name.startswith('lit')]: N.remove(x)
    if o.data.color_attributes and b.inputs['Base Color'].is_linked:   # the importer multiplies COLOR_0 in; it is data
        K.remove(b.inputs['Base Color'].links[0]); b.inputs['Base Color'].default_value=(.181,.184,.195,1) if o is body else (.008,.008,.009,1)
    b.inputs['Emission Strength'].default_value=0
    if not lit: return
    a=o.data.color_attributes[0].name
    def node(type,name,**kw):
        x=N.new(type); x.name='lit'+name
        for k,v in kw.items(): setattr(x,k,v)
        return x
    # red is a muscle number, so the choice is made at each point and only the result is blended across a face
    cd=o.data.color_attributes[0]; c=np.zeros(len(cd.data)*4,np.float32); cd.data.foreach_get('color',c); c=c.reshape(-1,4)
    want=np.isin(np.round(c[:,0]*16),[NAMES.index(x) for x in lit]); t_=np.clip((c[:,1]-.04)/.36,0,1); val=(want*t_*t_*(3-2*t_)).astype(np.float32)
    if 'glow' in o.data.attributes: o.data.attributes.remove(o.data.attributes['glow'])
    o.data.attributes.new('glow','FLOAT',cd.domain).data.foreach_set('value',val)
    g=node('ShaderNodeAttribute','g',attribute_name='glow')
    class _: outputs=[g.outputs['Fac']]
    g=_
    img=next((i for i in bpy.data.images if i.name.startswith('detail')),None)
    ra=node('ShaderNodeValToRGB','r'); ra.color_ramp.elements[0].position=.25; ra.color_ramp.elements[0].color=(.23,.012,.002,1); ra.color_ramp.elements[1].position=.8; ra.color_ramp.elements[1].color=(1,.30,.025,1)
    ra.color_ramp.elements.new(.52).color=(.80,.085,.004,1)
    if img and o is body:
        tx=node('ShaderNodeTexImage','t',image=img); img.colorspace_settings.name='Non-Color'; s2=node('ShaderNodeSeparateColor','s2'); K.new(tx.outputs[0],s2.inputs[0]); K.new(s2.outputs[1],ra.inputs[0])
    else:
        ra.inputs[0].default_value=.52; q=node('ShaderNodeMath','q',operation='MULTIPLY'); q.inputs[1].default_value=.22; K.new(g.outputs[0],q.inputs[0])
        class _: outputs=[q.outputs[0]]
        g=_
    mx=node('ShaderNodeMix','m',data_type='RGBA'); mx.inputs['A'].default_value=b.inputs['Base Color'].default_value; K.new(g.outputs[0],mx.inputs['Factor']); K.new(ra.outputs[0],mx.inputs['B']); K.new(mx.outputs['Result'],b.inputs['Base Color'])
    e=node('ShaderNodeMath','e',operation='MULTIPLY'); e.inputs[1].default_value=.55; K.new(g.outputs[0],e.inputs[0]); K.new(e.outputs[0],b.inputs['Emission Strength']); K.new(ra.outputs[0],b.inputs['Emission Color'])
LIT={'squat':['quads','glutes'],'curl':['biceps','forearms'],'stand':[]}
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

if 'refs' not in sys.argv:
    for clip in want:
        show(clip); mat(body,LIT[clip]); mat(shorts,['glutes'] if 'glutes' in LIT[clip] else [])
        n=round(length(clip)*24); moments=[0,.25,.5,.75,.9] if clip=='stand' else [0,.3,.56,.75,.9] if clip=='squat' else [0,.18,.38,.62,.82]
        sheet=Image.new('RGB',(380*5,560*3),'white'); d=ImageDraw.Draw(sheet)
        for c,m in enumerate(moments):
            sc.frame_set(round(m*n)); props(clip)
            for r,yaw in enumerate((0,90,180)):
                look(yaw,.9,6.2)
                sheet.paste(draw(OUT+'_tmp.png'),(c*380,r*560)); d.text((c*380+8,r*560+8),f'{clip} {m:.2f} {("front","left side","back")[r]}',fill=(40,40,40))
        sheet.save(OUT+f'sheet-{clip}.jpg',quality=90); print('wrote sheet',clip)
else:
    # beside each reference, at the same height on screen
    R=HERE+'../../docs/looks/studio/refs/'
    def pair(ref,box,clip,frame,yaw,height,dist,lens,lit,name,size=(700,980),prop=True):
        ref_im=Image.open(R+ref).convert('RGB').crop(box); ref_im=ref_im.resize((round(ref_im.width*size[1]/ref_im.height),size[1]),Image.LANCZOS)
        show(clip); mat(body,lit); mat(shorts,['glutes'] if 'glutes' in lit else []); sc.frame_set(frame); props(clip)
        if not prop: bar.hide_render=True; [setattr(e,'hide_render',True) for e in ends]
        sc.render.resolution_x,sc.render.resolution_y=size; sc.cycles.samples=40; look(yaw,height,dist,lens)
        ours=draw(OUT+'_tmp.png'); im=Image.new('RGB',(ref_im.width+size[0]+16,size[1]),'white'); im.paste(ref_im,(0,0)); im.paste(ours,(ref_im.width+16,0)); im.save(OUT+name,quality=92); print('wrote',name)
    pair('6-vital-figure.jpg',(487,190,825,690),'stand',0,-8,1.32,4.0,150,['core'],'beside-6.jpg')
    pair('4-light-workout-detail.jpg',(140,120,355,410),'curl',31,0,1.30,4.0,150,[],'beside-4.jpg')
    pair('1-dark-figure-and-workout.jpg',(100,270,440,700),'stand',0,32,.9,6.2,110,['quads'],'beside-1.jpg',prop=False)
os.remove(OUT+'_tmp.png')
