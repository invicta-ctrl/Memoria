"""Renders every picture at one scale and fails when a body has another size.

    python render.py proof [ids]          # small and plain, into proof/
    python render.py final light [ids]    # then dark: the files of src/figure, and meta/<id>.json
Run in a work folder that holds fig.npz, bones.json and joints.json."""
import os, sys, json, math, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
exec(open(HERE + '/fig.py').read())
import bpy, numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
from PIL import Image, ImageFilter
from rig import Rig
from poses import TABLE, POSES, HANGING, FRONT_SET, BACK_SET
from equipment import Kit

S = 600                       # pixels for each metre, in every picture
MARGIN = 36
# Poses whose shorts stay plain: a weak light through the cloth read as a stain there.
BARE_SHORTS = {'bjj'}
# The standing front and back are kept as this part of their canvas (left, top, width, height), which is the framing the
# screens were made for. Clipping empty canvas changes no size.
STANDING = (233, 107, 494, 1066)
REPO = os.path.abspath(HERE + '/../..')
WORK = os.getcwd()

def check(ok, what):
    if not ok: raise SystemExit('FAILED: ' + what)

def lights(dark, az, centre):
    """The light of the standing figure, turned with the camera and moved to the body."""
    before = set(bpy.context.scene.collection.objects)
    studio(dark)
    turn = Matrix.Rotation(math.radians(az), 3, 'Z')
    for o in set(bpy.context.scene.collection.objects) - before:
        aim = o.rotation_euler.to_matrix() @ Vector((0, 0, -1))
        dist = max((Vector((0, 0, .2)) - o.location).length, .1)
        to = o.location + aim * dist
        o.location = turn @ o.location + centre
        o.rotation_euler = (turn @ to + centre - o.location).to_track_quat('-Z', 'Y').to_euler()

def points(objects):
    dg = bpy.context.evaluated_depsgraph_get(); out = []
    for o in objects:
        ev = o.evaluated_get(dg); me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        M = np.array(o.matrix_world); out.append(co @ M[:3, :3].T + M[:3, 3])
        ev.to_mesh_clear()
    return out

def lift(R, dz):
    """Moves the whole posed body up or down by its root bone. Moving the armature object would not carry the skin with it."""
    root = R.pose.bones['root']
    root.matrix = Matrix.Translation((0, 0, dz)) @ root.matrix
    bpy.context.view_layer.update()

def build(name, dark):
    """The posed figure with its things, camera and light."""
    az, el, (w, h), strength = TABLE[name]
    reset()
    body, R, masks, Z, names, J = load()
    floor = float(Z['C'][:, 2].min())
    height = float(Z['C'][:, 2].max() - floor)
    check(abs(height - 1.7095) < .002, f'{name}: the standing body is {height:.4f} m, not 1.7095 m')
    kit = Kit(floor, dark)
    if name in ('front', 'back'):
        p = Rig(R, body, Z['F'], floor)
        stand(R, 33); [fingers(R, x, 20) for x in 'LR']
        lift(R, floor - p.verts()[:, 2].min())
    elif name == 'run':
        p = Rig(R, body, Z['F'], floor)
        run(R)
        # loose fists in place of the splayed fingers the old turn gave
        for x in 'LR':
            for n in p.order:
                if n.startswith('finger') and n.endswith('.' + x): R.pose.bones[n].rotation_quaternion = (1, 0, 0, 0)
        bpy.context.view_layer.update()
        for x in 'LR':
            hand = (R.pose.bones['wrist.' + x].matrix @ p.M0['wrist.' + x].inverted()).to_3x3()
            p.over['wrist.' + x] = hand
            p.fingers(x, (45, 55, 35), True)
        D, _ = p.solve()
        for x in 'LR':
            for n in p.order:
                if n.startswith('finger') and n.endswith('.' + x):
                    want = D[n] @ D[p.parent[n]].inverted() if p.parent[n] in D else D[n]
                    local = p.M0[n].to_3x3().inverted() @ p.over.get(p.parent[n], D[p.parent[n]]).inverted() @ D[n] @ p.M0[n].to_3x3()
                    R.pose.bones[n].rotation_quaternion = local.to_quaternion()
        bpy.context.view_layer.update()
        # mid-flight: the lower foot clear of the floor
        lift(R, floor + .11 - p.verts()[:, 2].min())
    else:
        p = Rig(R, body, Z['F'], floor)
        soften_hips(body, R, Z['C'])
        POSES[name](p, kit)
        p.apply()
    sh = shorts(p.verts(), Z, J, names, masks)
    cloth(sh)
    bpy.context.view_layer.update()

    # --- the camera: orthographic, one scale
    a, e = math.radians(az), math.radians(el)
    back = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    right = Vector((math.cos(a), math.sin(a), 0))
    up = back.cross(right)
    solid = [body, sh] + [o for o in kit.things if o not in kit.cables]
    pts = np.concatenate(points(solid))
    u = pts @ np.array(right); v = pts @ np.array(up)
    pelvis = R.matrix_world @ ((R.pose.bones['upperleg01.L'].head + R.pose.bones['upperleg01.R'].head) / 2)
    ground = Vector((pelvis.x, pelvis.y, floor))
    vf = ground.dot(up)
    uc = (u.min() + u.max()) / 2
    if name in HANGING:
        vc = kit.bar_at.dot(up) - (h / 2 - HANGING[name]) / S
    else:
        vc = vf + (h / 2 - MARGIN) / S
        # from above, what is nearer than the pelvis is drawn below its floor point
        low = v.min() - (vc - (h / 2 - MARGIN) / S)
        if low < 0: vc += low
    floor_row = round(h / 2 - (vf - vc) * S)
    target = right * float(uc) + up * float(vc)
    camera = cam(target + back * 6, target, ortho=max(w, h) / S)
    camera.rotation_euler = Matrix((right, up, back)).transposed().to_euler()
    centre = Vector((float((pts[:, 0].min() + pts[:, 0].max()) / 2), float((pts[:, 1].min() + pts[:, 1].max()) / 2), float((pts[:, 2].min() + pts[:, 2].max()) / 2)))
    # the standing body's middle is where the light was set
    centre -= Vector((0, 0, floor + height / 2))
    lights(dark, az, centre)
    sc = setup(w, h, 32)
    sc.cycles.seed = 3
    bpy.context.view_layer.update()

    # --- section 6 of poses.md
    check(camera.data.type == 'ORTHO' and abs(camera.data.ortho_scale * S - max(w, h)) < 1e-3, f'{name}: camera')
    worst = 0
    for pb in R.pose.bones:
        rest = pb.bone.length
        worst = max(worst, abs((pb.tail - pb.head).length - rest) / rest)
        check(all(abs(x - 1) < 1e-4 for x in pb.matrix.to_scale()) and all(abs(x - 1) < 1e-4 for x in pb.scale), f'{name}: {pb.name} is scaled')
    check(worst < .001, f'{name}: a bone changed length by {worst:.4%}')
    check(all(abs(x - 1) < 1e-6 for o in (R, body, sh) for x in o.scale), f'{name}: an object is scaled')
    def at(point):
        c = world_to_camera_view(sc, camera, point)
        return Vector((c.x * w, (1 - c.y) * h))
    head = R.pose.bones['head']
    a3, b3 = R.matrix_world @ head.head, R.matrix_world @ head.tail
    way = b3 - a3
    want = head.bone.length * S * (way - back * way.dot(back)).length / way.length
    got = (at(b3) - at(a3)).length
    check(abs(got - want) <= 1, f'{name}: head {got:.1f} px, should be {want:.1f}')

    # --- the box of everything drawn, by the camera itself
    cols = w / 2 + (u - uc) * S; rows = h / 2 - (v - vc) * S
    ext = [int(cols.argmin()), int(rows.argmin()), int(cols.argmax()), int(rows.argmax())]
    box = [at(Vector(pts[ext[0]])).x, at(Vector(pts[ext[1]])).y, at(Vector(pts[ext[2]])).x, at(Vector(pts[ext[3]])).y]
    check(all(abs(x - y) < .5 for x, y in zip(box, [cols.min(), rows.min(), cols.max(), rows.max()])), f'{name}: the camera and the box disagree')
    check(box[0] >= MARGIN - 1 and box[1] >= MARGIN - 1 and box[2] <= w - MARGIN + 1 and box[3] <= h - MARGIN + 1,
          f'{name}: drawn box {[round(x) for x in box]} leaves less than {MARGIN} px in {w}x{h}')
    if name in HANGING:
        check(abs(at(kit.bar_at).y - HANGING[name]) <= 1 and box[3] <= h - MARGIN + 1, f'{name}: the bar is not at its row')
    elif el == 0:
        check(abs(floor_row - (h - MARGIN)) <= 1, f'{name}: floor row {floor_row}')
    low_point = float(pts[:, 2].min() - floor)
    head_px = head.bone.length * S
    cable_top = bool(kit.cables)
    info = dict(name=name, w=w, h=h, floorRow=floor_row, box=[round(x, 1) for x in box], head=round(got, 1), headRest=round(head_px, 1),
                headTilt=round(math.degrees(math.acos(min(1, want / head_px))), 1), bones=f'{worst:.5%}', lowest=round(low_point, 3), cable=cable_top,
                headAt=[round(x, 1) for x in at((a3 + b3) / 2)])
    return dict(sc=sc, camera=camera, body=body, sh=sh, masks=masks, strength=strength, w=w, h=h, info=info, at=at, verts=points([body])[0])

def lit(b, on):
    skin_mat(b['body'], b['masks'], on)
    if 'glutes' in on and b['info']['name'] not in BARE_SHORTS: skin_mat(b['sh'], {'g': b['masks']['shorts']}, {'g': 1}, grey=.012, rough=.72)
    else:
        b['sh'].data.materials.clear(); cloth(b['sh'])

def rendered(b, on, path, region=None):
    lit(b, on)
    r = b['sc'].render
    if region:
        r.use_border, r.use_crop_to_border = True, False
        x0, y0, x1, y1 = region
        r.border_min_x, r.border_max_x = x0 / b['w'], x1 / b['w']
        r.border_min_y, r.border_max_y = 1 - y1 / b['h'], 1 - y0 / b['h']
    else:
        r.use_border = False
    shot(path)
    return np.array(Image.open(path).convert('RGBA'), float)

def where(b, groups):
    """The part of the picture these muscles can be in."""
    co = b['verts']
    m = np.zeros(len(co), bool)
    for g in groups: m |= b['masks'][g] > .03
    cam_ = b['camera']
    M = np.array(cam_.matrix_world.inverted())
    p = co[m] @ M[:3, :3].T + M[:3, 3]
    x = b['w'] / 2 + p[:, 0] * S; y = b['h'] / 2 - p[:, 1] * S
    return (max(0, x.min() - 12), max(0, y.min() - 12), min(b['w'], x.max() + 12), min(b['h'], y.max() + 12))

def layer(base, img, region):
    """What this pass adds to the plain body, see-through everywhere else."""
    d = np.abs(img[..., :3] - base[..., :3]).max(-1)
    d[img[..., 3] < 1] = 0
    a = np.clip((d - 9) / 38, 0, 1)
    a = np.array(Image.fromarray((a * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(.8)), float)
    out = img.copy()
    out[..., 3] = np.minimum(a, np.minimum(img[..., 3], base[..., 3]))
    out[out[..., 3] == 0] = 0
    return out

def save(arr, path, budget=45 * 1024):
    im = Image.fromarray(np.clip(arr + .5, 0, 255).astype('uint8'), 'RGBA')
    for q in (80, 72, 64):
        im.save(path, quality=q, method=6, alpha_quality=80)
        if os.path.getsize(path) <= budget: break
    return os.path.getsize(path)

def alpha_box(path):
    a = np.array(Image.open(path).convert('RGBA'))[..., 3]
    ys, xs = np.where(a > 8)
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]

def final(name, tone):
    T = time.time()
    b = build(name, tone == 'dark')
    os.makedirs('set', exist_ok=True); os.makedirs('meta', exist_ok=True)
    strength = b['strength']
    base = rendered(b, {}, f'{WORK}/set/{tone}-{name}-base.png')
    sizes = {}
    info = b['info']
    x0, y0, w, h = STANDING if name in ('front', 'back') else (0, 0, b['w'], b['h'])
    def framed(a): return a[y0:y0 + h, x0:x0 + w]
    if name in ('front', 'back'):
        out = f'{REPO}/src/figure/still'
        file = f'{out}/{tone}-{name}-figure.webp'
        sizes['figure'] = save(framed(base), file)
        for g in (FRONT_SET if name == 'front' else BACK_SET):
            region = where(b, [g])
            img = rendered(b, {g: 1}, f'{WORK}/set/{tone}-{name}-{g}.png', region)
            sizes[g] = save(framed(layer(base, img, region)), f'{out}/{tone}-{name}-{g}.webp')
    else:
        os.makedirs(f'{REPO}/src/figure/poses', exist_ok=True)
        file = f'{REPO}/src/figure/poses/{tone}-{name}.webp'
        out = base.copy()
        for s in sorted(set(strength.values())):
            groups = [g for g, x in strength.items() if x == s]
            region = where(b, groups)
            img = rendered(b, {g: 1 for g in groups}, f'{WORK}/set/{tone}-{name}-{int(s * 100)}.png', region)
            top = layer(base, img, region)
            a = (top[..., 3] / 255 * s)[..., None]
            out[..., :3] = out[..., :3] * (1 - a) + top[..., :3] * a
        sizes['flat'] = save(out, file)
    # --- the file is at the scale it says
    got, want = alpha_box(file), [info['box'][0] - x0, info['box'][1] - y0, info['box'][2] - x0, info['box'][3] - y0]
    check(Image.open(file).size == (w, h), f'{name}: file size')
    check(min(want[:2]) >= 0 and want[2] <= w and want[3] <= h, f'{name}: the frame cuts the body off')
    info.update(w=w, h=h, floorRow=info['floorRow'] - y0)
    if info['cable']: want = [want[0], got[1], want[2], want[3]]
    check(all(abs(x - y) <= 3 for x, y in zip(got, want)), f'{name}: alpha box {got} against meshes {want}')
    info['alphaBox'] = got; info['bytes'] = sizes
    info['full'] = [g for g, x in strength.items() if x == 1]
    info['part'] = {g: x for g, x in strength.items() if x < 1}
    json.dump(info, open(f'meta/{tone}-{name}.json', 'w'))
    print(tone, name, 'ok', {k: f'{v / 1024:.0f}kB' for k, v in sizes.items()}, f'{time.time() - T:.0f}s', flush=True)

def proof(name):
    b = build(name, False)
    os.makedirs('proof', exist_ok=True)
    b['sc'].cycles.samples = 8
    b['sc'].render.resolution_percentage = 40
    lit(b, {})
    shot(f'{WORK}/proof/{name}.png')
    json.dump(b['info'], open(f'proof/{name}.json', 'w'))
    print('proof', name, b['info'], flush=True)

def data():
    """The one data file the app reads, from what the renders proved."""
    out = {}
    for n, (_, _, _, strength) in TABLE.items():
        light, dark = (json.load(open(f'meta/{t}-{n}.json')) for t in ('light', 'dark'))
        check(all(light[k] == dark[k] for k in ('w', 'h', 'floorRow')), f'{n}: light and dark differ')
        one = dict(w=light['w'], h=light['h'], ppm=S, floorRow=light['floorRow'])
        if strength: one['full'] = [g for g, x in strength.items() if x == 1]
        out[n] = one
    body = ',\n'.join(f'  {json.dumps(n)}: {json.dumps(v)}' for n, v in out.items())
    open(f'{REPO}/src/figure/poses.json', 'w', encoding='utf-8', newline='\n').write('{\n' + body + '\n}\n')
    sizes = {t: {n: sum(json.load(open(f'meta/{t}-{n}.json'))['bytes'].values()) for n in TABLE} for t in ('light', 'dark')}
    poses = [sizes[t][n] for t in sizes for n in POSES | {'run': 0}]
    print(f'poses: {len(poses)} files, {sum(poses) / 1024:.0f} kB, largest {max(poses) / 1024:.1f} kB')
    print('standing:', {t: f"{(sizes[t]['front'] + sizes[t]['back']) / 1024:.0f} kB" for t in sizes})

def sheet():
    """Every picture side by side at one scale, floors in a line."""
    from PIL import ImageDraw
    from poses import HANGING
    k = .3
    meta = json.load(open(f'{REPO}/src/figure/poses.json'))
    out = f'{REPO}/test-results/pictures/figure'; os.makedirs(out, exist_ok=True)
    for tone, page, ink in (('light', (238, 239, 242), (30, 30, 34)), ('dark', (19, 17, 16), (225, 222, 220))):
        cells = []
        for n, m in meta.items():
            path = f'{REPO}/src/figure/still/{tone}-{n}-figure.webp' if n in ('front', 'back') else f'{REPO}/src/figure/poses/{tone}-{n}.webp'
            im = Image.open(path).convert('RGBA')
            cells.append((n, m, im.resize((round(m['w'] * k), round(m['h'] * k)), Image.LANCZOS)))
        rows, row = [], []
        for c in cells:
            if sum(x[2].width for x in row) + c[2].width > 1900: rows.append(row); row = []
            row.append(c)
        rows.append(row)
        H = [max(round(c[1]['floorRow'] * k) for c in r) + 40 for r in rows]
        canvas = Image.new('RGBA', (1900, sum(H)), (*page, 255)); d = ImageDraw.Draw(canvas); top = 0
        for r, h in zip(rows, H):
            x = (1900 - sum(c[2].width for c in r)) // 2; floor = top + h - 26
            for n, m, im in r:
                canvas.alpha_composite(im, (x, max(0, floor - round(m['floorRow'] * k))))
                d.text((x + im.width // 2 - 3 * len(n), floor + 10), n, fill=(*ink, 255))
                x += im.width
            top += h
        canvas.convert('RGB').save(f'{out}/sheet-{tone}.png')
        if tone == 'light':
            canvas.convert('RGB').save(f'{REPO}/docs/looks/studio/built/figure.jpg', quality=82, optimize=True)
        print(f'{out}/sheet-{tone}.png', canvas.size)

if __name__ == '__main__':
    mode = sys.argv[1]
    if mode == 'data':
        data()
    elif mode == 'sheet':
        sheet()
    elif mode == 'proof':
        for n in sys.argv[2:] or list(TABLE):
            try: proof(n)
            except SystemExit as err: print('!!', err, flush=True)
    else:
        tone = sys.argv[2]
        for n in sys.argv[3:] or list(TABLE): final(n, tone)
