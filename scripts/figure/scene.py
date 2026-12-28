import bpy, math, numpy as np
from mathutils import Vector
def setup(rx,ry,samples=48,transparent=True):
    sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.render.threads_mode='FIXED'; sc.render.threads=6; sc.cycles.samples=samples; sc.cycles.use_denoising=True
    sc.render.resolution_x=rx; sc.render.resolution_y=ry; sc.render.film_transparent=transparent
    sc.view_settings.view_transform='Khronos PBR Neutral'; sc.cycles.max_bounces=5
    return sc
def world(s,c=(1,1,1)):
    w=bpy.data.worlds.new('w'); bpy.context.scene.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=(*c,1); b.inputs[1].default_value=s
def area(loc,to,size,e,c=(1,1,1)):
    l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=size; l.color=c; o=bpy.data.objects.new('a',l); o.location=loc; bpy.context.scene.collection.objects.link(o)
    o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def cam(loc,to,lens=80,ortho=None):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); bpy.context.scene.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.lens=lens
    if ortho: c.type='ORTHO'; c.ortho_scale=ortho
    bpy.context.scene.camera=o; return o
def shot(p): bpy.context.scene.render.filepath=p; bpy.ops.render.render(write_still=True)
