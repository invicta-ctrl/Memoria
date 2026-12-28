"""Real muscle outlines and fibre directions on our own smooth skin, from Z-Anatomy.

    python anatomy.py <parts.npz> [group ...]     # changes fig.npz in place (keeps sculpt.py's as fig.sculpt.npz)

Z-Anatomy (https://www.z-anatomy.com) is CC BY-SA 4.0 and built on BodyParts3D: the pictures drawn from the changed
fig.npz carry that licence and its credit (src/figure/README.md). parts.npz is its muscles and bones as plain
points and triangles; neither it nor the model enters the repository.

For each point of our skin: find the same place on the Z-Anatomy body, look inwards, and take the first muscle met.
That muscle says which group the point lights with and which way its fibres run. Our shape does not change."""
import os, re, sys, json, shutil, numpy as np
import bpy  # brings mathutils
from mathutils import Vector
from mathutils.bvhtree import BVHTree

GROUPS = {
    'chest': r'pectoralis major', 'shoulders': r'deltoid', 'biceps': r'biceps brachii|brachialis muscle',
    'triceps': r'triceps brachii|anconeus', 'back': r'trapezius|latissimus|rhomboid|infraspinatus|teres major|teres minor|iliocostalis (lumborum|thoracis)|longissimus thoracis|spinalis thoracis',
    'glutes': r'gluteus (maximus|medius)', 'quads': r'rectus femoris|vastus', 'hamstrings': r'biceps femoris|semitendinosus|semimembranosus',
    'calves': r'gastrocnemius|soleus',
}
SKIP = r'tendon|sheath|bursa|fascia|septum|retinac|ligament|insertion|membrane|diaphragm|platysma'
# muscles whose fibres close towards one end, and where that end is (Z-Anatomy, the left side)
FANS = {r'pectoralis major': (.17, -.01, 1.30), r'latissimus': (.16, .02, 1.33), r'gluteus medius': (.14, .02, .87),
        r'gluteus maximus': (.13, .04, .80), r'trapezius': (.17, .03, 1.41)}

# `wanted` groups take Z-Anatomy's outlines; every group takes its fibre directions
Z = np.load(sys.argv[1]); wanted = sys.argv[2:]
names = [n.split('|') for n in Z['names']]
verts, tris, owner, parts = [], [], [], []
base = 0
for i, (kind, name, mods) in enumerate(names):
    if kind != 'm' or re.search(SKIP, name, re.I) or name.endswith('.r'): continue
    v, f = Z[f'v{i}'].astype(float), Z[f'f{i}']
    g = next((g for g, r in GROUPS.items() if re.search(r, name, re.I)), None)
    if g == 'quads' and 'biceps' in name.lower(): g = 'hamstrings'
    c = v - v.mean(0); axis = np.linalg.svd(c[::max(1, len(c) // 800)], full_matrices=False)[2][0]
    fan = next((p for r, p in FANS.items() if re.search(r, name, re.I)), None)
    # the file holds one side; the other is its mirror
    for side in (1, -1):
        m = np.array([side, 1, 1])
        verts.append(v * m); tris.append((f if side > 0 else f[:, ::-1]) + base); base += len(v)
        owner += [len(parts)] * len(f)
        parts.append((name, g, axis * m, None if fan is None else np.array(fan) * m))
verts = np.concatenate(verts); tris = np.concatenate(tris)
tree = BVHTree.FromPolygons(verts.tolist(), tris.tolist())
print(len(parts), 'muscle parts,', len(tris), 'triangles')

shutil.copyfile('fig.npz', 'fig.sculpt.npz') if not os.path.exists('fig.sculpt.npz') else None
F_ = dict(np.load('fig.sculpt.npz'))
C, F, W, bones = F_['C'], F_['F'], F_['W'], list(F_['names'])
J = {k: np.array(v) for k, v in json.load(open('joints.json')).items()}
floor = C[:, 2].min(); P = C - [0, 0, floor]; N = len(P)
e = np.concatenate([np.stack([F[:, a], F[:, (a + 1) % 4]], 1) for a in range(4)]); e = np.concatenate([e, e[:, ::-1]])
deg = np.bincount(e[:, 0], minlength=N).clip(1)
def smooth(v, it):
    for _ in range(it): v = .5 * v + .5 * np.bincount(e[:, 0], v[e[:, 1]], minlength=N) / deg
    return v
fn = np.cross(P[F[:, 2]] - P[F[:, 0]], P[F[:, 3]] - P[F[:, 1]]); nn = np.zeros((N, 3))
for k in range(4):
    for a in range(3): nn[:, a] += np.bincount(F[:, k], fn[:, a], minlength=N)
nn /= np.linalg.norm(nn, axis=1, keepdims=True).clip(1e-9)
nn = np.stack([smooth(nn[:, k], 12) for k in range(3)], 1); nn /= np.linalg.norm(nn, axis=1, keepdims=True).clip(1e-9)

# --- the same place on the other body. Trunk: heights and widths matched at the hip, waist, chest and shoulder
ours_h = [0, .50, .929, 1.06, 1.23, 1.38, 1.50, 1.75]
thei_h = [0, .46, .885, 1.035, 1.215, 1.375, 1.50, 1.75]
wide_h = [.8, .95, 1.10, 1.25, 1.40]
wide_k = [.84, .90, .96, .92, .87]
Q = P.copy(); Qn = nn.copy()
Q[:, 2] = np.interp(P[:, 2], ours_h, thei_h)
Q[:, 0] = P[:, 0] * np.interp(P[:, 2], wide_h, wide_k)
def weight(*prefix, side):
    cols = [i for i, n in enumerate(bones) if str(n).startswith(prefix) and str(n).endswith('.' + side)]
    return W[:, cols].sum(1)
def rotate_onto(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)
def limb(mask, a, b, a2, b2):
    u = b - a; L = np.linalg.norm(u); u /= L; R = rotate_onto(u, b2 - a2); k = np.linalg.norm(b2 - a2) / L
    r = P[mask] - a; t = r @ u
    Q[mask] = a2 + np.outer(t * k, (b2 - a2) / np.linalg.norm(b2 - a2)) + (r - np.outer(t, u)) @ R.T * .95
    Qn[mask] = nn[mask] @ R.T
at = lambda j: J[j] - [0, 0, floor]
for side, s in (('L', 1), ('R', -1)):
    m = np.array([s, 1, 1])
    sh, el, hand = at('shoulder') * m, at('elbow') * m, at('hand') * m
    hip, kn, an = at('upper-leg') * m, at('knee') * m, at('ankle') * m
    Sh, El, Wr = np.array([.178, .025, 1.375]) * m, np.array([.232, .022, 1.095]) * m, np.array([.258, .0, .86]) * m
    Hp, Kn, An = np.array([.088, .018, .875]) * m, np.array([.088, .02, .452]) * m, np.array([.075, .032, .085]) * m
    mine = (s * P[:, 0] > 0)
    arm = mine & (weight('upperarm', 'shoulder01', side=side) + weight('lowerarm', 'wrist', 'finger', 'metacarpal', side=side) > .5)
    fore = mine & (weight('lowerarm', 'wrist', 'finger', 'metacarpal', side=side) > .5)
    limb(arm & ~fore, sh, el, Sh, El); limb(fore, el, hand, El, Wr)
    along = (P - hip) @ (kn - hip) / ((kn - hip) @ (kn - hip))
    thigh = mine & (weight('upperleg', side=side) > .5) & (along > .16)
    shin = mine & (weight('lowerleg', 'foot', 'toe', side=side) > .5)
    limb(thigh, hip, kn, Hp, Kn); limb(shin, kn, an, Kn, An)

got = np.full(N, -1)
for i in range(N):
    n = Vector(Qn[i]); p = Vector(Q[i])
    hit = tree.ray_cast(p + n * .045, -n, .11)
    if hit[2] is None:
        near = tree.find_nearest(p, .03)
        if near[2] is not None: got[i] = owner[near[2]]
    else:
        got[i] = owner[hit[2]]
# a point takes what most of its neighbours met, so that no speckle is left where two muscles overlap
for _ in range(6):
    key, n = np.unique(e[:, 0] * 1000 + got[e[:, 1]] + 1, return_counts=True)
    order = np.lexsort((n, key // 1000))
    last = np.r_[np.diff(key[order] // 1000) != 0, True]
    got[key[order][last] // 1000] = key[order][last] % 1000 - 1
group_of = np.array([parts[k][1] or '' if k >= 0 else '' for k in got])
# fibre coordinates: across them fine, along them slow, as sculpt.py's
fib, alo = np.zeros(N), np.zeros(N)
for k in np.unique(got[got >= 0]):
    name, g, axis, end = parts[k]; m = got == k; p = Q[m]
    if end is None:
        across = np.cross(axis, Qn[m]); across /= np.linalg.norm(across, axis=1, keepdims=True).clip(1e-9)
        fib[m] = ((p - p.mean(0)) * across).sum(1) * 34; alo[m] = (p - p.mean(0)) @ axis * 10
    else:
        d = p - end; far = np.linalg.norm(d, axis=1); c = d.mean(0); c /= np.linalg.norm(c)
        u = np.cross(c, Qn[m].mean(0)); u /= np.linalg.norm(u)
        fib[m] = np.arctan2(d @ u, d @ c) * 4.5; alo[m] = far * 10
covered = group_of != ''
# the seam between two muscles stays grey, as between sculpt.py's
seam = np.zeros(N); seam[e[:, 0][got[e[:, 0]] != got[e[:, 1]]]] = 1
seam = np.clip(smooth(seam, 14) * 3.2, 0, 1)
for g in wanted:
    mask = smooth((group_of == g).astype(float), 24)
    mask = np.clip((mask - .2) / .7, 0, 1) * (1 - .9 * seam)
    print(g, 'skin points', int((mask > .5).sum()), '(sculpted', int((F_['m_' + g] > .5).sum()), ')')
    F_['m_' + g] = mask
F_['fib'] = np.where(covered, fib, F_['fib']); F_['alo'] = np.where(covered, alo, F_['alo'])
np.savez_compressed('fig.npz', **F_)
