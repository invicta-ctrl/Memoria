"""The pose table: camera, canvas and lit muscles of every picture, then its angles and equipment.
Why each moment and what to keep right: docs/looks/figure/poses.md."""
import math, numpy as np
from mathutils import Vector
from rig import rx, ry, rz

UPRIGHT, WIDE, TALL = (960, 1200), (1200, 900), (960, 1440)
FRONT_SET = ['chest', 'shoulders', 'biceps', 'forearms', 'core', 'quads', 'calves', 'back', 'triceps']
BACK_SET = ['back', 'shoulders', 'triceps', 'forearms', 'glutes', 'hamstrings', 'calves', 'core', 'quads']

# id: camera azimuth (0 front, 90 the figure's left, 180 back), elevation, canvas, muscle strengths
TABLE = {
    'front':    (0, 0, UPRIGHT, {}),
    'back':     (180, 0, UPRIGHT, {}),
    'run':      (52, 0, UPRIGHT, {'quads': 1, 'hamstrings': 1, 'calves': 1, 'glutes': .5}),
    'squat':    (60, 0, UPRIGHT, {'quads': 1, 'glutes': 1, 'core': .5, 'hamstrings': .5}),
    'bench':    (36, 22, (1200, 1080), {'chest': 1, 'triceps': .5, 'shoulders': .5}),
    'press':    (40, 0, (1200, 1440), {'shoulders': 1, 'triceps': .5, 'core': .5}),
    'pullup':   (180, 0, UPRIGHT, {'back': 1, 'biceps': 1, 'forearms': .5}),
    'deadlift': (60, 0, UPRIGHT, {'back': 1, 'hamstrings': 1, 'glutes': .5, 'forearms': .5}),
    'curl':     (35, 0, UPRIGHT, {'biceps': 1, 'forearms': .5}),
    'lunge':    (70, 0, UPRIGHT, {'quads': 1, 'glutes': 1, 'hamstrings': .5}),
    'plank':    (75, 0, WIDE, {'core': 1}),
    'row':      (120, 0, UPRIGHT, {'back': 1, 'biceps': .5, 'forearms': .5}),
    'rdl':      (110, 0, UPRIGHT, {'hamstrings': 1, 'glutes': 1, 'back': .5}),
    'bjj':      (58, 0, UPRIGHT, {'core': 1, 'back': .67, 'forearms': .67, 'shoulders': .33, 'glutes': .33}),
    'pushdown': (68, 0, UPRIGHT, {'triceps': 1}),
    'lateral':  (20, 0, (1080, 1200), {'shoulders': 1}),
}
HANGING = {'pullup': 180}  # the row of the bar's middle

def both(f):
    for s, sg in (('L', 1), ('R', -1)): f(s, sg)

def aim(flex, out=0, sg=1):
    """The way a limb points from its joint: flex forward from hanging, then out to its own side (degrees)."""
    f, o = math.radians(flex), math.radians(out)
    return Vector((sg * math.sin(o), -math.sin(f) * math.cos(o), -math.cos(f) * math.cos(o)))

def legs(p, width, toes=0, y=0, knee=None):
    both(lambda s, sg: p.leg(s, (sg * width / 2, y), knee=knee or (sg * math.sin(math.radians(toes)), -math.cos(math.radians(toes)), 0), yaw=toes))

W = .406  # shoulder joint to shoulder joint, measured on the armature

def squat(p, k):
    p.trunk((0, .17, .485), pitch=30, spine=8, neck=-24, head=-6)
    legs(p, 1.15 * W, toes=20)
    p.apply()
    at, out = p.anchor(0, 1.385, 'back')
    bar = at + out * .032
    both(lambda s, sg: p.arm(s, (sg * .25, .25, -1), grip=(sg * .8 * W, bar.y, bar.z), thumb=(-sg, 0, 0), fingers=(0, -.45, 1), lift=4, forward=-8))
    k.barbell(bar)

def bench(p, k):
    p.trunk((0, 0, .53), pitch=-90, neck=6)
    p.settle(p.has('spine', 'pelvis', 'root'), .425)
    hip = p.joint('upperleg01.L')
    both(lambda s, sg: p.leg(s, (sg * .65 * W, hip.y - .44), knee=(sg * .35, -.2, 1), yaw=8))
    p.apply()
    top, _ = p.anchor(0, 1.27, 'front', .05)
    bar = Vector((0, p.joint('upperarm01.L').y - .17, top.z + .17))
    both(lambda s, sg: p.arm(s, (sg, -.15, -.75), grip=(sg * .875 * W, bar.y, bar.z), thumb=(-sg, 0, 0), fingers=(0, .12, 1), extend=0, forward=-8))
    k.barbell(bar)
    k.bench(y=hip.y + .36, top=.43)

def press(p, k):
    p.smooth_tips()
    p.trunk((0, .005, .929), neck=4, head=2)
    # the arm is turned outwards on its own axis, as in a real lockout, so that the deltoid faces out
    legs(p, 1.0 * W, toes=6)
    bar = p.V(0, -.02, 1.985)
    both(lambda s, sg: p.arm(s, (sg, -.55, -.2), grip=(sg * .63 * W, bar.y, bar.z), thumb=(-sg, 0, 0), fingers=(0, .15, 1), lift=18, forward=-2, roll=32 * sg))
    k.barbell(bar, plate=.175)

def pullup(p, k):
    bar = p.V(0, -.015, (1200 - 36 - HANGING['pullup']) / 600)
    p.trunk((0, .04, 1.085), pitch=-4, spine=-4, neck=-8, head=-6)
    both(lambda s, sg: p.leg(s, (sg * .085, .36, .42), knee=(0, -1, -.2), pitch=35, toe=35))
    both(lambda s, sg: p.arm(s, (sg, -.45, -.35), grip=(sg * .76 * W, bar.y, bar.z), thumb=(-sg, 0, 0), fingers=(0, .05, 1), lift=6, forward=-6))
    k.pullup_bar(bar)

def deadlift(p, k):
    p.trunk((0, .27, .615), pitch=50, spine=9, neck=-24, head=-10)
    legs(p, .8 * W, toes=10)
    bar = p.V(0, -.105, .225)
    both(lambda s, sg: p.arm(s, (sg, .5, 0), grip=(sg * .6 * W, bar.y, bar.z), thumb=(-sg, 0, 0), fingers=(0, 0, -1), lift=-2, forward=4))
    k.barbell(bar)

def curl(p, k):
    p.trunk((0, .005, .926))
    legs(p, 1.0 * W, toes=8)
    def one(s, sg):
        S = p.joint(f'upperarm01.{s}')
        e = S + aim(8, 7, sg) * .2546
        way = aim(108, 6, sg)
        g = e + way * .34
        p.arm(s, (sg * .15, 1, -.2), grip=g, thumb=(sg, 0, 0), fingers=way, extend=0)
        k.dumbbell(p, s, (sg, 0, 0))
    both(one)

def lunge(p, k):
    p.trunk((0, .02, .53), spine=8, neck=-5)
    p.leg('L', (.12, -.405), knee=(.05, -1, .25))
    p.leg('R', (-.12, .485), knee=(0, -.35, -1), pitch=58, toe=0)
    def one(s, sg):
        S = p.joint(f'upperarm01.{s}')
        w = S + aim(2, 12, sg) * .515
        p.arm(s, (sg * .2, 1, 0), grip=w + Vector((0, 0, -.075)), thumb=(0, -1, 0), fingers=(0, 0, -1))
        k.dumbbell(p, s, (0, 1, 0))
    both(one)

def plank(p, k):
    p.trunk((0, 0, .265), pitch=82, neck=-10, head=-4)
    hip = p.joint('upperleg01.L')
    both(lambda s, sg: p.leg(s, (sg * .3 * W, hip.y + .852), knee=(0, 0, -1), pitch=68, toe=0))
    def one(s, sg):
        S = p.joint(f'upperarm01.{s}')
        E = p.V(sg * .5 * W + sg * .005, S.y - .005, .05)
        wrist = E + Vector((-sg * .03, -.265, 0))
        p.arm(s, E - (S + wrist) / 2, wrist=wrist, thumb=(0, 0, 1), fingers=(0, -1, -.05), curl=(75, 85, 50), lift=-3, forward=8)
    both(one)
    p.settle(np.ones(len(p.rest), bool), 0)
    p.apply()
    # on the back, resting where it first touches ahead of its middle and behind it
    hip, shoulder = p.joint('upperleg01.L'), p.joint('upperarm01.L')
    along = np.array(Vector((0, shoulder.y - hip.y, shoulder.z - hip.z)).normalized())
    up = np.array((0, -along[2], along[1])); up = up if up[2] > 0 else -up
    mid = np.array((0, hip.y + (shoulder.y - hip.y) * .6, hip.z + (shoulder.z - hip.z) * .6))
    skin = p.verts()[p.has('spine', 'pelvis', 'root', 'breast', 'clavicle', 'shoulder01')] - mid
    s, t, x = skin @ along, skin @ up, skin[:, 0]
    touch = lambda side: max(((t[i], s[i]) for i in np.nonzero((side * s > .03) & (s * s + x * x < .19 ** 2))[0]), key=lambda c: c[0])
    (t1, s1), (t0, s0) = touch(1), touch(-1)
    slope = (t1 - t0) / (s1 - s0)
    out = Vector(up - along * slope).normalized()
    at = mid + up * (t0 - slope * s0)
    k.plate_on(Vector(at) + out * .001, out)

def row(p, k):
    p.trunk((0, .2, .855), pitch=56, spine=8, neck=-14, head=-6)
    legs(p, .9 * W, toes=8, y=.02)
    p.apply()
    at, out = p.anchor(0, 1.13, 'front', .03)
    bar = at + out * .022
    both(lambda s, sg: p.arm(s, (sg * .55, .55, .65), grip=(sg * .66 * W, bar.y, bar.z), thumb=(-sg, 0, 0), fingers=(0, -.35, -1), forward=-10))
    k.barbell(bar)

def rdl(p, k):
    p.trunk((0, .235, .845), pitch=62, spine=8, neck=-22, head=-12)
    legs(p, .8 * W, y=.015)
    p.apply()
    S = p.joint('upperarm01.L')
    bar = p.V(0, -.115, 0); bar.z = S.z - math.sqrt(.59 ** 2 - (S.y - bar.y) ** 2 - .02 ** 2)
    both(lambda s, sg: p.arm(s, (sg, .4, 0), grip=(sg * .575 * W, bar.y, bar.z), thumb=(-sg, 0, 0), fingers=(0, 0, -1), forward=2))
    k.barbell(bar)

def bjj(p, k):
    # sitting on one hand, hips just off the floor, the left foot planted, the right leg coming through
    p.trunk((0, 0, .27), pitch=-34, roll=-30, spine=30, twist=-10)
    # the eyes stay level and forward, however the trunk leans
    p.over['neck01'] = p.over['neck02'] = rz(-6) @ ry(-10) @ rx(2)
    p.over['head'] = rz(-6) @ rx(6)
    p.leg('L', (.20, -.46), knee=(.2, -.2, 1), yaw=8)
    p.leg('R', (-.06, -.76, .085), knee=(-.7, -.1, 1), pitch=-30)
    # the propping arm, nearly straight under the shoulder's weight; its hand flat, fingers out and back
    p.clavicle('R', 10)
    S = p.joint('upperarm01.R')
    # the hips no higher than lets the hand reach the floor with the arm nearly straight
    high = S.z - p.floor - .51
    if high > 0:
        p.trunk((0, 0, .27 - high), pitch=-34, roll=-30, spine=30, twist=-10)
        p.over['neck01'] = p.over['neck02'] = rz(-6) @ ry(-10) @ rx(2)
        p.over['head'] = rz(-6) @ rx(6)
        p.leg('L', (.20, -.46), knee=(.2, -.2, 1), yaw=8)
        p.leg('R', (-.06, -.76, .085), knee=(-.7, -.1, 1), pitch=-30)
        p.clavicle('R', 10)
        S = p.joint('upperarm01.R')
    height = .03
    for _ in range(3):
        reach = math.sqrt(max(.512 ** 2 - (S.z - p.floor - height) ** 2, .0036))
        wrist = p.V(S.x - reach * .75, S.y + reach * .66, height)
        p.arm('R', (.3, -1, 0), wrist=wrist, thumb=(-.62, -.78, 0), fingers=(-.78, .62, 0), lift=10, roll=0)
        p.flat_hand('R')
        p.apply()
        palm = p.over['wrist.R'] @ p._hand('R')[4]
        # the lowest point of the hand on the floor
        height -= float(p.verts()[p.has('wrist', 'finger', 'metacarpal', side='R'), 2].min() - p.floor)
    print('bjj palm faces', [round(x, 2) for x in palm], 'shoulder height', round(S.z - p.floor, 3), 'hand low', round(float(p.verts()[p.has('wrist', 'finger', 'metacarpal', side='R'), 2].min() - p.floor), 4),
          'foot low', round(float(p.verts()[p.has('foot', 'toe', side='L'), 2].min() - p.floor), 4))
    S = p.joint('upperarm01.L')
    p.arm('L', (.5, .2, -1), wrist=S + Vector((.02, -.43, -.06)), thumb=(0, 0, 1), fingers=(0, -1, .35), curl=(6, 10, 6))

def pushdown(p, k):
    p.trunk((0, .045, .915), pitch=9, spine=4, neck=2)
    legs(p, .9 * W, toes=6)
    p.apply()
    ends = {}
    def one(s, sg):
        S = p.joint(f'upperarm01.{s}')
        e = S + aim(4, 9, sg) * .2546
        way = aim(58, 0, sg); way.x = -sg * .2; way.normalize()
        g = e + way * .33
        g.x = sg * .4 * W
        ends[s] = p.arm(s, (sg * .25, 1, .1), grip=g, thumb=(-sg, 0, 0), fingers=way, extend=8)
    both(one)
    bar = (ends['L'] + ends['R']) / 2
    bar.x = 0
    k.short_bar(bar)
    k.cable(bar, bar + Vector((0, -.09, 2.0)))

def lateral(p, k):
    p.smooth_pits(.13, 350)
    p.trunk((0, .02, .925), pitch=3, spine=6, neck=-4)
    legs(p, .9 * W, toes=8)
    def one(s, sg):
        p.clavicle(s, 13)
        S = p.joint(f'upperarm01.{s}')
        # in the plane of the shoulder blade, the hands at the height of the shoulders, the elbows a little bent
        e = S + Vector((sg * .885, -.45, .0)).normalized() * .2546
        g = e + Vector((sg * .83, -.555, -.035)).normalized() * .335
        p.arm(s, (sg * -.1, .5, 1), grip=g, thumb=(0, -1, -.3), fingers=g - e, lift=13, roll=0)
        k.dumbbell(p, s, (sg * -.5, -.87, 0))
    both(one)

POSES = {'squat': squat, 'bench': bench, 'press': press, 'pullup': pullup, 'deadlift': deadlift, 'curl': curl, 'lunge': lunge,
         'plank': plank, 'row': row, 'rdl': rdl, 'bjj': bjj, 'pushdown': pushdown, 'lateral': lateral}
