"""Poses the body by rotation only. Only the root moves; no bone and no mesh is ever scaled.

Directions: the figure faces -y, its left is +x, up is +z. Heights given to V() are metres above the floor."""
import bpy, math, numpy as np
from mathutils import Matrix, Vector, Quaternion

def rot(deg, axis): return Matrix.Rotation(math.radians(deg), 3, axis)
def rx(deg): return rot(deg, 'X')
def ry(deg): return rot(deg, 'Y')
def rz(deg): return rot(deg, 'Z')
def mix(a, b, t): return a.to_quaternion().slerp(b.to_quaternion(), t).to_matrix()
def swing(a, b): return Vector(a).rotation_difference(Vector(b)).to_matrix()
def unit(v): return Vector(v).normalized()

def frame(d, n):
    x = unit(d); y = unit(Vector(n) - Vector(n).dot(x) * x); z = x.cross(y)
    return Matrix((x, y, z)).transposed()

SIDES = {'L': 1, 'R': -1}

class Rig:
    def __init__(self, R, body, F, floor):
        self.R, self.body, self.F, self.floor = R, body, F, floor
        bones = R.data.bones
        self.order = []
        def walk(b):
            self.order.append(b.name)
            for c in b.children: walk(c)
        for b in bones:
            if not b.parent: walk(b)
        self.parent = {n: bones[n].parent.name if bones[n].parent else None for n in self.order}
        self.M0 = {n: bones[n].matrix_local.copy() for n in self.order}
        self.h0 = {n: bones[n].head_local.copy() for n in self.order}
        self.t0 = {n: bones[n].tail_local.copy() for n in self.order}
        self.over = {}
        self.hip0 = (self.h0['upperleg01.L'] + self.h0['upperleg01.R']) / 2
        self.root_at = self.h0['root'].copy()
        self.rest = self.verts()
        names = [g.name for g in body.vertex_groups]
        self.weight = np.zeros((len(self.rest), len(names)))
        for v in body.data.vertices:
            for g in v.groups: self.weight[v.index, g.group] = g.weight
        self.groups = names

    def V(self, x, y, h): return Vector((x, y, self.floor + h))

    def has(self, *prefix, side=None):
        """Which vertices belong to the bones whose names start so."""
        cols = [i for i, n in enumerate(self.groups) if n.startswith(prefix) and (side is None or n.endswith('.' + side))]
        return self.weight[:, cols].sum(1) > .5

    # --- where everything is
    def solve(self):
        D, P = {}, {}
        for n in self.order:
            p = self.parent[n]
            if p is None:
                D[n] = self.over.get(n, Matrix.Identity(3)); P[n] = self.root_at.copy()
            else:
                D[n] = self.over.get(n, D[p]); P[n] = P[p] + D[p] @ (self.h0[n] - self.h0[p])
        return D, P

    def apply(self):
        D, P = self.solve()
        M = {n: Matrix.Translation(P[n]) @ (D[n] @ self.M0[n].to_3x3()).to_4x4() for n in self.order}
        for n in self.order:
            p = self.parent[n]
            base = M[p] @ self.M0[p].inverted() @ self.M0[n] if p else self.M0[n]
            self.R.pose.bones[n].matrix_basis = base.inverted() @ M[n]
        bpy.context.view_layer.update()

    def verts(self):
        bpy.context.view_layer.update()
        ev = self.body.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh(); out = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', out); ev.to_mesh_clear()
        return out.reshape(-1, 3)

    def anchor(self, x, h, face, width=.015):
        """A point on the skin, named on the standing body (x, height, 'front' or 'back'), where it is now; and the skin's way out there."""
        near = (np.abs(self.rest[:, 0] - x) < width) & (np.abs(self.rest[:, 2] - (self.floor + h)) < width) & ~self.has('upperarm', 'lowerarm', 'wrist', 'finger')
        ids = np.nonzero(near)[0]
        ys = self.rest[ids, 1]
        i = ids[np.argmin(ys) if face == 'front' else np.argmax(ys)]
        around = ids[np.linalg.norm(self.rest[ids] - self.rest[i], axis=1) < width]
        now = self.verts()
        out = Vector((0, -1 if face == 'front' else 1, 0))
        k = [j for j, n in enumerate(self.groups)]
        turn = self.solve()[0][self.groups[int(np.argmax(self.weight[i]))]]
        return Vector(now[around].mean(0)), turn @ out

    # --- trunk and head
    def trunk(self, at, pitch=0, spine=0, neck=0, twist=0, roll=0, yaw=0, head=0):
        """at: the middle between the hip joints (x, y, height). pitch: the pelvis forward. spine: more, spread along the back."""
        base = rz(yaw) @ ry(roll) @ rx(pitch)
        self.over['root'] = base
        self.root_at = self.V(*at) + base @ (self.h0['root'] - self.hip0)
        d = base
        for n in ('spine05', 'spine03', 'spine02', 'spine01'):
            d = d @ rx(spine / 4) @ rz(twist / 4)
            self.over[n] = d
            if n == 'spine05': self.over['spine04'] = d
        for n in ('neck01', 'neck02'):
            d = d @ rx(neck / 2); self.over[n] = d
        if head: self.over['head'] = d @ rx(head)

    def settle(self, mask, h):
        """Moves the whole body up or down so that the lowest point of `mask` rests at this height."""
        self.apply()
        self.root_at.z += self.floor + h - self.verts()[mask, 2].min()

    def joint(self, name):
        return self.solve()[1][name]

    # --- two bones to a target
    def _two(self, root, target, pole, l1, l2, what, strict=True):
        to = target - root; far = to.length
        reach = l1 + l2
        if strict and far > reach + .012: raise SystemExit(f'{what}: the target is {far - reach:.3f} m out of reach')
        far = min(max(far, abs(l1 - l2) + .01), reach - 1e-4)
        u = to.normalized(); e = unit(Vector(pole) - Vector(pole).dot(u) * u)
        a = (l1 * l1 - l2 * l2 + far * far) / (2 * far); h = math.sqrt(max(l1 * l1 - a * a, 0))
        mid = root + u * a + e * h
        return mid, root + u * far, e.cross(u)

    def leg(self, s, ankle, knee=(0, -1, 0), yaw=0, pitch=0, toe=None):
        """ankle: (x, y) on the floor, or (x, y, height). knee: the way the knee points. pitch: heel up is positive."""
        sg = SIDES[s]
        foot = rz(yaw * sg) @ rx(pitch)
        toes = rz(yaw * sg) @ rx(pitch if toe is None else toe)
        up, low, end = f'upperleg01.{s}', f'lowerleg01.{s}', f'foot.{s}'
        h0, k0, a0 = self.h0[up], self.h0[low], self.h0[end]
        if len(ankle) == 2:
            # the sole on the floor, however the foot is tipped
            bend = self.h0[f'toe1-1.{s}']
            of_toe = self.has('toe', side=s); of_foot = self.has('foot', side=s)
            low_foot = min((foot @ (Vector(p) - a0)).z for p in self.rest[of_foot][::3])
            low_toe = min((foot @ (bend - a0) + toes @ (Vector(p) - bend)).z for p in self.rest[of_toe][::3])
            target = self.V(ankle[0], ankle[1], -min(low_foot, low_toe))
        else:
            target = self.V(*ankle)
        hip = self.joint(up)
        mid, got, n = self._two(hip, target, knee, (k0 - h0).length, (a0 - k0).length, f'leg {s}')
        def rest_n(u):
            u = unit(u); e = unit(Vector((0, -1, 0)) - Vector((0, -1, 0)).dot(u) * u); return e.cross(unit(a0 - h0))
        thigh = frame(mid - hip, n) @ frame(k0 - h0, rest_n(k0 - h0)).transposed()
        shin = frame(got - mid, n) @ frame(a0 - k0, rest_n(a0 - k0)).transposed()
        inherited = self.solve()[0][self.parent[up]]
        least = swing(inherited @ (k0 - h0), mid - hip) @ inherited
        self.over[up] = mix(least, thigh, .5); self.over[f'upperleg02.{s}'] = thigh
        swung = swing(foot @ (a0 - k0), got - mid) @ foot
        self.over[low] = shin; self.over[f'lowerleg02.{s}'] = mix(shin, swung, .35)
        self.over[end] = foot
        for i in range(1, 6): self.over[f'toe{i}-1.{s}'] = toes

    # --- the hand
    def _hand(self, s):
        w = self.h0[f'wrist.{s}']
        k = sum((self.h0[f'finger{i}-1.{s}'] for i in range(2, 6)), Vector()) / 4
        a = unit(self.h0[f'finger2-1.{s}'] - self.h0[f'finger5-1.{s}'])
        d = k - w; d = unit(d - d.dot(a) * a)
        n = a.cross(d).normalized()
        if (self.t0[f'finger3-3.{s}'] - self.h0[f'finger3-1.{s}']).dot(n) < 0: n = -n
        return w, k, d, a, n

    def clavicle(self, s, lift=0, forward=0):
        sg = SIDES[s]
        base = self.solve()[0]['spine01']
        self.over[f'clavicle.{s}'] = base @ ry(-sg * lift) @ rz(-sg * forward)

    def arm(self, s, elbow, grip=None, wrist=None, thumb=None, fingers=None, curl=None, extend=0, lift=0, forward=0, roll=None):
        """elbow: the way the elbow points. Give where the middle of the grip is (grip), or the wrist (wrist).
        thumb: the way the thumb side of the hand points (along a held bar). fingers: the way the knuckles point."""
        self.clavicle(s, lift, forward)
        up, low, end = f'upperarm01.{s}', f'lowerarm01.{s}', f'wrist.{s}'
        h0, e0, w0 = self.h0[up], self.h0[low], self.h0[end]
        _, k, d, a, palm = self._hand(s)
        hold = k - d * .012 + palm * .027
        shoulder = self.joint(up)
        l1, l2 = (e0 - h0).length, (w0 - e0).length
        # a grip is found by trying: the wrist starts short of it, towards the shoulder
        target = Vector(wrist) if wrist is not None else Vector(grip) - (Vector(grip) - shoulder).normalized() * .085
        hand = None
        def rest_n(u):
            axis = unit(w0 - h0); e = e0 - h0; e = unit(e - e.dot(axis) * axis); return e.cross(axis)
        for _ in range(8):
            mid, got, n = self._two(shoulder, target, elbow, l1, l2, f'arm {s}', strict=wrist is not None)
            fore = frame(got - mid, n) @ frame(w0 - e0, rest_n(None)).transposed()
            if thumb is None:
                hand = fore
            else:
                t = unit(thumb)
                f = Vector(fingers) if fingers is not None else got - mid
                f = unit(f - f.dot(t) * t)
                if extend: f = Quaternion(t, math.radians(extend)) @ f
                hand = frame(f, t) @ frame(d, a).transposed()
            if wrist is not None: break
            target = target.lerp(Vector(grip) - hand @ (hold - w0), .7)
        if grip is not None:
            miss = (hand @ (hold - w0) + got - Vector(grip)).length
            if miss > .012: raise SystemExit(f'arm {s}: the hand misses its grip by {miss:.3f} m')
        upper = frame(mid - shoulder, n) @ frame(e0 - h0, rest_n(None)).transposed()
        inherited = self.solve()[0][self.parent[up]]
        least = swing(inherited @ (e0 - h0), mid - shoulder) @ inherited
        if roll is not None:
            # A nearly straight arm does not say how its bone is rolled: the elbow hint would choose by chance, and a roll
            # turns the deltoid away from the shoulder's cap. Then the roll is the least one from rest, plus `roll`.
            least = Matrix.Rotation(math.radians(roll), 3, (mid - shoulder).normalized()) @ least
            upper = least
            fore = swing(upper @ (w0 - e0), got - mid) @ upper
            if thumb is None: hand = fore
        self.over[up] = mix(least, upper, .5); self.over[f'upperarm02.{s}'] = upper
        turned = swing(hand @ (w0 - e0), got - mid) @ hand
        self.over[low] = mix(fore, turned, .3); self.over[f'lowerarm02.{s}'] = mix(fore, turned, .75)
        self.over[end] = hand
        self.fingers(s, curl if curl is not None else ((58, 68, 42) if grip is not None else (12, 18, 12)), grip is not None)
        return hand @ (hold - w0) + got

    def fingers(self, s, curl, holding=False):
        _, k, d, a, palm = self._hand(s)
        hand = self.over[f'wrist.{s}']
        for i in range(2, 6):
            way = unit(self.h0[f'finger{i}-2.{s}'] - self.h0[f'finger{i}-1.{s}'])
            axis = hand @ unit(way.cross(palm))
            total = 0
            for j, c in enumerate(curl, 1):
                total += c
                self.over[f'finger{i}-{j}.{s}'] = Matrix.Rotation(math.radians(total), 3, axis) @ hand
        if holding:
            # the thumb goes round the other side of the bar
            want = (d * .35 + palm * .85 + a * .25, d * .8 + palm * .45 - a * .3, d * .75 - palm * .05 - a * .6)
            for j, w in enumerate(want, 1):
                n = f'finger1-{j}.{s}'
                self.over[n] = hand @ swing(self.t0[n] - self.h0[n], unit(w))
        else:
            for j in (1, 2, 3): self.over[f'finger1-{j}.{s}'] = hand

    def smooth_tips(self, radius=.085, times=80):
        """With an arm overhead the skin at each shoulder's tip stays with the collarbone and stands out as a stud: smoothed there."""
        w = np.zeros(len(self.rest))
        for x in (.19, -.19):
            d = np.linalg.norm(self.rest - np.array((x, -.02, self.floor + 1.42)), axis=1)
            w = np.maximum(w, np.clip((radius - d) / (radius * .5), 0, 1))
        g = self.body.vertex_groups.new(name='tips'); q = np.round(w, 2)
        for v in np.unique(q):
            if v > 0: g.add(np.nonzero(q == v)[0].tolist(), float(v), 'REPLACE')
        m = self.body.modifiers.new('tips', 'SMOOTH'); m.vertex_group = 'tips'; m.iterations = times; m.factor = .6

    def smooth_pits(self, radius, times):
        """A raised arm stretches the skin of the armpit into a web from the chest to the arm: drawn in there."""
        w = np.zeros(len(self.rest))
        for x in (.19, -.19):
            d = np.linalg.norm((self.rest - np.array((x, -.015, self.floor + 1.29))) * np.array((1, .7, 1)), axis=1)
            w = np.maximum(w, np.clip((radius - d) / (radius * .5), 0, 1))
        g = self.body.vertex_groups.new(name='pits'); q = np.round(w, 2)
        for v in np.unique(q):
            if v > 0: g.add(np.nonzero(q == v)[0].tolist(), float(v), 'REPLACE')
        m = self.body.modifiers.new('pits', 'SMOOTH'); m.vertex_group = 'pits'; m.iterations = times; m.factor = .6

    def flat_hand(self, s, spread=9):
        """An open hand in one plane, the fingers apart: every segment along the palm, none curled."""
        _, k, d, a, palm = self._hand(s)
        hand = self.over[f'wrist.{s}']
        def lay(n, way):
            seg = self.t0[n] - self.h0[n]
            self.over[n] = hand @ swing(seg, way)
        for i in range(2, 6):
            way = (d + a * math.tan(math.radians((3.4 - i) * spread))).normalized()
            for j in (1, 2, 3): lay(f'finger{i}-{j}.{s}', way)
        for j in (1, 2, 3): lay(f'finger1-{j}.{s}', (d * .72 + a * .69).normalized())
