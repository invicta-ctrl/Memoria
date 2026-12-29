"""The things the figure holds, in real sizes (metres), matte dark neutral. No floor, rack or room."""
import bpy, bmesh, math, numpy as np
from mathutils import Matrix, Vector

class Kit:
    def __init__(self, floor, dark):
        self.floor, self.things, self.cables, self.bar_at = floor, [], [], None
        def mat(name, v, rough):
            m = bpy.data.materials.new(name); m.use_nodes = True
            b = m.node_tree.nodes['Principled BSDF']
            b.inputs['Base Color'].default_value = (v, v * 1.01, v * 1.04, 1); b.inputs['Roughness'].default_value = rough
            return m
        # in the dark theme a lighter grey, so that it does not vanish into the page
        self.iron = mat('iron', .05 if dark else .028, .42)
        self.steel = mat('steel', .2 if dark else .13, .3)

    def _add(self, bm, name, matrix, mat, smooth=True):
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
        o.matrix_world = matrix; me.materials.append(mat)
        if smooth:
            for f in me.polygons: f.use_smooth = True
            me.set_sharp_from_angle(angle=math.radians(35))
        bpy.context.view_layer.update()
        self.things.append(o)
        return o

    def rod(self, a, b, r, mat=None, bevel=0):
        a, b = Vector(a), Vector(b)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=48, radius1=r, radius2=r, depth=(b - a).length)
        if bevel:
            rim = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle() > 1]
            bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=3, affect='EDGES')
        m = Matrix.Translation((a + b) / 2) @ Vector((0, 0, 1)).rotation_difference((b - a).normalized()).to_matrix().to_4x4()
        return self._add(bm, 'rod', m, mat or self.steel)

    def box(self, at, size, mat=None, bevel=.012):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3, affect='EDGES')
        return self._add(bm, 'box', Matrix.Translation(Vector(at)), mat or self.iron)

    def barbell(self, at, plate=.225):
        at = Vector(at); x = Vector((1, 0, 0))
        self.rod(at - x * .66, at + x * .66, .014)
        for s in (1, -1):
            self.rod(at + x * s * .655, at + x * s * 1.10, .025)
            self.rod(at + x * s * .665, at + x * s * .690, .034)
            self.rod(at + x * s * .690, at + x * s * .740, plate, self.iron, .012)
            self.rod(at + x * s * .740, at + x * s * .752, .055)

    def pullup_bar(self, at):
        at = Vector(at); self.bar_at = at
        self.rod(at - Vector((.7, 0, 0)), at + Vector((.7, 0, 0)), .016)

    def dumbbell(self, p, s, axis):
        """In hand s, its handle along `axis`."""
        D, P = p.solve()
        _, k, d, a, palm = p._hand(s)
        wrist = P[f'wrist.{s}']
        at = wrist + D[f'wrist.{s}'] @ (k - d * .012 + palm * .027 - p.h0[f'wrist.{s}'])
        t = Vector(axis).normalized()
        along = D[f'wrist.{s}'] @ a
        if along.dot(t) < 0: along = -along
        self.rod(at - along * .09, at + along * .09, .016)
        for sign in (1, -1): self.rod(at + along * sign * .08, at + along * sign * .15, .07, self.iron, .018)

    def plate_on(self, at, out):
        out = Vector(out).normalized()
        self.rod(Vector(at) + out * .002, Vector(at) + out * .052, .225, self.iron, .012)

    def bench(self, y, top):
        h = self.floor + top
        self.box((0, y, h - .04), (.30, 1.22, .08))
        for dy in (-.48, .48):
            self.box((0, y + dy, self.floor + (top - .08) / 2), (.06, .06, top - .08), self.steel, .008)
            self.box((0, y + dy, self.floor + .02), (.36, .06, .04), self.steel, .008)

    def short_bar(self, at):
        at = Vector(at)
        self.rod(at - Vector((.225, 0, 0)), at + Vector((.225, 0, 0)), .014)
        self.rod(at - Vector((0, 0, .004)), at + Vector((0, 0, .045)), .022, self.iron, .006)

    def cable(self, a, b):
        self.cables.append(self.rod(a, b, .003, self.iron))
