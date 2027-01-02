"""Makes src/regions/body/library/ from two open exercise databases. Run it again only to take in a newer copy of either:

    python scripts/exercises/build_library.py <free-exercise-db> <everkinetic-data>

What comes from where, and under which licence, is in src/regions/body/library/README.md. Needs Pillow for the pictures.
"""
import json
import re
import sys
from pathlib import Path

from PIL import Image

FED, EK = Path(sys.argv[1]), Path(sys.argv[2])
OUT = Path(__file__).resolve().parents[2] / 'src/regions/body/library'
FRAME = 260

GROUP = {
    'abdominals': 'core', 'abductors': 'glutes', 'adductors': 'quads', 'biceps': 'biceps', 'calves': 'calves', 'chest': 'chest', 'forearms': 'forearms',
    'glutes': 'glutes', 'hamstrings': 'hamstrings', 'lats': 'back', 'lower back': 'back', 'middle back': 'back', 'neck': 'back', 'quadriceps': 'quads',
    'shoulders': 'shoulders', 'traps': 'back', 'triceps': 'triceps',
}
KINDS = {'strength', 'powerlifting', 'olympic weightlifting', 'strongman', 'plyometrics'}
# Filed under stretching or cardio there, and done for sets like any other.
ALSO = {'Superman', 'Burpees', 'Inchworm'}

# The exercises every Memoria starts with (src/core/catalogue.ts): the same exercise keeps that id and name.
OWN = {
    'Barbell Squat': ('squat', 'Back squat'), 'Barbell Bench Press - Medium Grip': ('bench', 'Bench press'), 'Barbell Deadlift': ('deadlift', 'Deadlift'),
    'Standing Military Press': ('press', 'Overhead press'), 'Bent Over Barbell Row': ('row', 'Barbell row'), 'Pullups': ('pullup', 'Pull-up'),
    'Incline Dumbbell Press': ('incline', 'Incline dumbbell press'), 'Romanian Deadlift': ('rdl', 'Romanian deadlift'),
    'Bodyweight Walking Lunge': ('lunge', 'Walking lunge'), 'Dumbbell Bicep Curl': ('curl', 'Dumbbell curl'), 'Triceps Pushdown': ('pushdown', 'Triceps pushdown'),
    'Side Lateral Raise': ('lateral', 'Lateral raise'),
}
RENAME = {
    'Pushups': 'Push-up', 'Side Bridge': 'Side plank', 'Hyperextensions (Back Extensions)': 'Back extension', 'Butt Lift (Bridge)': 'Glute bridge',
    'Split Squat with Dumbbells': 'Bulgarian split squat', 'Wide-Grip Lat Pulldown': 'Lat pulldown', 'Butterfly': 'Butterfly (pec deck)',
    'Thigh Abductor': 'Hip abduction machine', 'Thigh Adductor': 'Hip adduction machine', 'Lying Triceps Press': 'Skull crusher', 'Hack Squat': 'Hack squat (machine)',
    'Seated Cable Rows': 'Seated cable row', 'Hammer Grip Incline DB Bench Press': 'Incline dumbbell press (hammer grip)', 'Dumbbell Lunges': 'Dumbbell lunge',
    'Hammer Curls': 'Hammer curl', 'Leg Extensions': 'Leg extension', 'Lying Leg Curls': 'Lying leg curl', 'Standing Calf Raises': 'Standing calf raise', 'Crunches': 'Crunch',
}
# Other names people type, kept for the search only.
ALIAS = {
    'press': 'ohp military press shoulder press', 'bench': 'flat bench chest press', 'squat': 'barbell squat', 'row': 'bent over row pendlay', 'pushdown': 'pressdown cable', 'lateral': 'side raise dumbbell',
    'rdl': 'rdl barbell', 'curl': 'bicep biceps', 'pullup': 'pullups', 'lunge': 'bodyweight lunges', 'Split Squat with Dumbbells': 'rear foot elevated bss rfess', 'Lying Triceps Press': 'skullcrusher barbell extension',
    'Butterfly': 'chest fly machine', 'Reverse Machine Flyes': 'rear delt fly pec deck', 'Cable Crossover': 'cable fly chest', 'Dumbbell Flyes': 'chest fly', 'Thigh Abductor': 'outer thigh', 'Thigh Adductor': 'inner thigh',
    'Natural Glute Ham Raise': 'nordic curl', 'Barbell Hip Thrust': 'glute', 'Ab Roller': 'ab wheel rollout', "Farmer's Walk": 'farmers carry', 'Hanging Leg Raise': 'toes to bar', 'Leverage Chest Press': 'machine chest press hammer strength',
    'Leverage Iso Row': 'machine row hammer strength', 'Machine Shoulder (Military) Press': 'machine shoulder press', 'One-Arm Dumbbell Row': 'single arm db row', 'Standing Cable Wood Chop': 'woodchopper', 'Bodyweight Squat': 'air squat',
    'Stiff-Legged Barbell Deadlift': 'sldl straight leg', 'Trap Bar Deadlift': 'hex bar', 'EZ-Bar Curl': 'ez bar', 'Underhand Cable Pulldowns': 'reverse grip lat pulldown', 'Seated Dumbbell Press': 'shoulder press', 'Parallel Bar Dip': 'dips',
    'Hyperextensions (Back Extensions)': 'hyperextension roman chair', 'Inverted Row': 'body row australian pull up', 'Kettlebell Thruster': 'thruster', 'One-Arm Kettlebell Swings': 'kettlebell swing',
}

# Everkinetic's number for each exercise that is the same one. A name on its own takes that drawing and those steps.
SAME = {
    1: 'Isometric Neck Exercise - Front And Back', 2: 'Isometric Neck Exercise - Sides', 3: 'Machine Shoulder (Military) Press', 4: 'Seated Barbell Military Press', 5: 'Dumbbell Shrug', 6: 'Arnold Dumbbell Press',
    8: 'Front Cable Raise', 9: 'Cable Shrugs', 11: 'Barbell Shoulder Press', 12: 'Dumbbell Shoulder Press', 13: 'Smith Machine Upright Row', 14: 'Upright Barbell Row', 15: 'Upright Cable Row', 16: 'Standing Dumbbell Upright Row',
    17: 'Bent Over Low-Pulley Side Lateral', 18: 'Side Lateral Raise', 20: 'Back Flyes - With Bands', 21: 'Flat Bench Lying Leg Raise', 23: 'Dumbbell Lying Rear Lateral Raise', 25: 'Seated Cable Rows', 26: 'Reverse Grip Bent-Over Rows',
    28: 'Barbell Rear Delt Row', 29: 'T-Bar Row with Handle', 30: 'Barbell Shrug', 32: 'Bent Over Dumbbell Rear Delt Raise With Head On Bench', 33: 'Front Dumbbell Raise', 34: 'Cable Internal Rotation', 37: 'Dumbbell Lying One-Arm Rear Lateral Raise',
    38: 'Dumbbell One-Arm Shoulder Press', 39: 'Dumbbell One-Arm Upright Row', 40: 'Dumbbell Raise', 42: 'Barbell Bench Press - Medium Grip', 43: 'Barbell Incline Bench Press - Medium Grip', 45: 'Bent-Arm Barbell Pullover', 46: 'Bent-Arm Dumbbell Pullover',
    47: 'Butterfly', 48: 'Cable Crossover', 49: 'Close-Grip Barbell Bench Press', 50: 'Cross Over - With Bands', 51: 'Decline Barbell Bench Press', 52: 'Decline Dumbbell Bench Press', 53: 'Decline Dumbbell Flyes', 54: 'Dips - Chest Version',
    55: 'Dumbbell Bench Press', 56: 'Dumbbell Flyes', 57: 'Flat Bench Cable Flyes', 58: 'Front Raise And Pullover', 59: 'Hammer Grip Incline DB Bench Press', 60: 'Incline Cable Flye', 61: 'Incline Dumbbell Press', 62: 'Incline Dumbbell Flyes',
    63: 'Incline Dumbbell Flyes - With A Twist', 64: 'Wide-Grip Decline Barbell Pullover', 66: 'Machine Bench Press', 67: 'Neck Press', 68: 'One Arm Dumbbell Bench Press', 70: 'One Arm Floor Press', 71: 'One-Arm Flat Bench Dumbbell Flye',
    73: 'Pushups (Close and Wide Hand Positions)', 75: 'Push-Ups With Feet Elevated', 76: 'Push-Ups With Feet On An Exercise Ball', 77: 'Pushups', 78: 'Smith Machine Bench Press', 79: 'Straight-Arm Dumbbell Pullover', 81: 'Smith Machine Incline Bench Press',
    82: 'Wide-Grip Barbell Bench Press', 83: 'Wide-Grip Decline Barbell Bench Press', 84: 'Leverage Incline Chest Press', 85: 'Leverage Decline Chest Press', 86: 'Inverted Row', 87: 'Pullups', 88: 'Gironda Sternum Chins', 89: 'Chin-Up',
    92: 'Straight-Arm Pulldown', 93: 'Underhand Cable Pulldowns', 94: 'Upright Row - With Bands', 96: 'V-Bar Pulldown', 97: 'Wide-Grip Lat Pulldown', 99: 'Barbell Deadlift', 101: 'Good Morning', 103: 'Hyperextensions (Back Extensions)', 105: 'Superman',
    109: 'Butt Lift (Bridge)', 111: 'Leg Lift', 112: 'One-Legged Cable Kickback', 113: 'Side Bridge', 114: 'Barbell Lunge', 115: 'Dumbbell Lunges', 116: 'Flutter Kicks', 117: 'Lying Leg Curls', 118: 'Romanian Deadlift', 119: 'Seated Leg Curl',
    120: 'Standing Leg Curl', 122: 'Barbell Squat', 123: 'Hack Squat', 124: 'Smith Machine Squat', 125: 'Barbell Hack Squat', 127: 'Leg Press', 129: 'Dumbbell Rear Lunge', 130: 'Dumbbell Squat', 131: 'Barbell Side Split Squat', 133: 'Barbell Squat To A Bench',
    134: 'Barbell Step Ups', 135: 'Cable Hip Adduction', 136: 'Dumbbell Squat To A Bench', 137: 'Dumbbell Step Ups', 138: 'Front Barbell Squat', 139: 'Front Barbell Squat To A Bench', 140: 'Iron Cross', 141: 'Jefferson Squats', 142: 'Leg Extensions',
    143: 'Narrow Stance Leg Press', 144: 'Lying Machine Squat', 145: 'Narrow Stance Hack Squats', 146: 'Narrow Stance Squats', 147: 'One Leg Barbell Squat', 150: 'One-Arm Side Deadlift', 151: 'Overhead Squat', 152: 'Plie Dumbbell Squat', 154: 'Speed Squats',
    155: 'Squats - With Bands', 156: 'Thigh Abductor', 157: 'Thigh Adductor', 158: 'Weighted Sissy Squat', 160: 'Wide Stance Barbell Squat', 161: 'Zercher Squats', 162: 'Bench Dips', 163: 'Cable Incline Pushdown', 164: 'Cable Incline Triceps Extension',
    165: 'Cable Lying Triceps Extension', 166: 'Cable One Arm Tricep Extension', 168: 'Decline Close-Grip Bench To Skull Crusher', 169: 'Decline Dumbbell Triceps Extension', 170: 'Decline EZ Bar Triceps Extension', 171: 'Dip Machine', 172: 'Dips - Triceps Version',
    173: 'Dumbbell One-Arm Triceps Extension', 174: 'Incline Barbell Triceps Extension', 175: 'JM Press', 177: 'Kneeling Cable Triceps Extension', 178: 'Low Cable Triceps Extension', 179: 'Lying Close-Grip Barbell Triceps Extension Behind The Head',
    180: 'Lying Close-Grip Barbell Triceps Press To Chin', 181: 'Lying Dumbbell Tricep Extension', 183: 'Lying Triceps Press', 186: 'One Arm Pronated Dumbbell Triceps Extension', 187: 'One Arm Supinated Dumbbell Triceps Extension',
    188: 'Push-Ups - Close Triceps Position', 189: 'Reverse Grip Triceps Pushdown', 190: 'Reverse Triceps Bench Press', 194: 'Seated Triceps Press', 195: 'Smith Machine Close-Grip Bench Press', 196: 'Standing Bent-Over One-Arm Dumbbell Triceps Extension',
    197: 'Standing Bent-Over Two-Arm Dumbbell Triceps Extension', 198: 'Standing Dumbbell Triceps Extension', 199: 'Standing Low-Pulley One-Arm Triceps Extension', 200: 'Standing One-Arm Dumbbell Triceps Extension',
    201: 'Standing Overhead Barbell Triceps Extension', 202: 'Standing Towel Triceps Extension', 203: 'Tate Press', 204: 'Tricep Dumbbell Kickback', 205: 'Triceps Pushdown', 206: 'Triceps Pushdown - Rope Attachment', 207: 'Triceps Pushdown - V-Bar Attachment',
    208: 'Weighted Ball Side Bend', 210: 'Machine Triceps Extension', 211: 'Barbell Curl', 212: 'Standing Biceps Cable Curl', 213: 'Alternate Hammer Curl', 214: 'Alternate Incline Dumbbell Curl', 215: 'Barbell Curls Lying Against An Incline',
    216: 'Cable Hammer Curls - Rope Attachment', 217: 'Cable Preacher Curl', 218: 'Close-Grip EZ Bar Curl', 219: 'Close-Grip Standing Barbell Curl', 220: 'Concentration Curls', 221: 'Cross Body Hammer Curl', 222: 'Drag Curl', 223: 'Dumbbell Alternate Bicep Curl',
    224: 'Dumbbell Bicep Curl', 225: 'Dumbbell Prone Incline Curl', 226: 'EZ-Bar Curl', 227: 'Hammer Curls', 228: 'Flexor Incline Dumbbell Curls', 229: 'High Cable Curls', 230: 'Incline Dumbbell Curl', 231: 'Incline Inner Biceps Curl', 232: 'Lying Cable Curl',
    233: 'Lying Close-Grip Bar Curl On High Pulley', 234: 'Lying High Bench Barbell Curl', 235: 'Lying Supine Dumbbell Curl', 236: 'Machine Preacher Curls', 237: 'One Arm Dumbbell Preacher Curl', 238: 'Overhead Cable Curl', 239: 'Preacher Curl',
    240: 'Preacher Hammer Dumbbell Curl', 241: 'Reverse Plate Curls', 242: 'Seated Close-Grip Concentration Barbell Curl', 243: 'Seated Dumbbell Curl', 244: 'Seated Dumbbell Inner Biceps Curl', 245: 'Spider Curl', 246: 'Standing Inner-Biceps Curl',
    247: 'Standing One-Arm Cable Curl', 248: 'Standing One-Arm Dumbbell Curl Over Incline Bench', 249: 'Two-Arm Dumbbell Preacher Curl', 250: 'Wide-Grip Standing Barbell Curl', 251: 'Zottman Curl', 252: 'Zottman Preacher Curl', 253: 'Machine Bicep Curl',
    257: 'Standing Dumbbell Reverse Curl', 272: 'Barbell Seated Calf Raise', 273: 'Calf Press On The Leg Press Machine', 274: 'Calf Raises - With Bands', 275: 'Donkey Calf Raises', 276: 'Dumbbell Seated One-Leg Calf Raise', 278: 'Rocking Standing Calf Raise',
    279: 'Seated Calf Raise', 280: 'Smith Machine Reverse Calf Raises', 281: 'Standing Barbell Calf Raise', 282: 'Standing Calf Raises', 283: 'Standing Dumbbell Calf Raise', 284: 'Air Bike', 285: 'Barbell Ab Rollout', 286: 'Barbell Ab Rollout - On Knees',
    287: 'Bent-Knee Hip Raise', 288: 'Cable Seated Crunch', 289: 'Cross-Body Crunch', 290: 'Crunch - Legs On Exercise Ball', 291: 'Crunches', 292: 'Decline Crunch', 293: 'Decline Oblique Crunch', 294: 'Dumbbell Side Bend', 295: 'Exercise Ball Crunch',
    296: 'Exercise Ball Pull-In', 298: 'Bent Over Barbell Row', 300: 'Cuban Press',
}
# Only in Everkinetic: a plain name, its equipment, and its muscles in the app's groups.
ONLY = {
    22: ('Smith machine rear delt row', 'machine', ['shoulders'], ['back', 'biceps']), 24: ('Dumbbell rear delt row', 'dumbbell', ['shoulders'], ['back', 'biceps']), 31: ('Incline dumbbell shoulder press', 'dumbbell', ['shoulders'], ['triceps']),
    41: ('Smith machine shrug', 'machine', ['back'], ['shoulders']), 44: ('Incline bench press (with bands)', 'bands', ['chest'], ['triceps', 'shoulders']), 69: ('Bosu ball push-up', 'other', ['chest'], ['triceps', 'shoulders']),
    90: ('Narrow parallel-grip chin-up', 'body only', ['back'], ['biceps', 'forearms']), 91: ('Wide-grip chin-up', 'body only', ['back'], ['biceps']), 98: ('Pullover on an exercise ball', 'dumbbell', ['back'], ['chest', 'triceps']),
    100: ('Smith machine deadlift', 'machine', ['back', 'hamstrings'], ['glutes', 'forearms']), 102: ('Smith machine good morning', 'machine', ['back'], ['hamstrings', 'glutes']), 104: ('Back extension on an exercise ball', 'exercise ball', ['back'], ['glutes', 'hamstrings']),
    107: ('Dumbbell deadlift', 'dumbbell', ['back', 'hamstrings'], ['glutes', 'forearms']), 121: ('Dumbbell walking lunge', 'dumbbell', ['quads', 'glutes'], ['hamstrings', 'calves']), 126: ('Smith machine hack squat', 'machine', ['quads'], ['glutes', 'hamstrings']),
    128: ('Barbell rear lunge', 'barbell', ['quads', 'glutes'], ['hamstrings', 'calves']), 148: ('One-arm barbell snatch', 'barbell', ['shoulders'], ['quads', 'glutes', 'back']), 182: ('Lying dumbbell triceps extension (across face)', 'dumbbell', ['triceps'], []),
    191: ('Seated one-arm dumbbell triceps extension', 'dumbbell', ['triceps'], []), 192: ('Seated two-arm dumbbell triceps extension', 'dumbbell', ['triceps'], []), 193: ('Seated overhead barbell triceps extension', 'barbell', ['triceps'], []),
    209: ('Incline dumbbell triceps extension', 'dumbbell', ['triceps'], []),
}
# Held for a time, not counted.
HOLDS = {'Plank', 'Side Bridge', 'Isometric Neck Exercise - Front And Back', 'Isometric Neck Exercise - Sides', "Farmer's Walk", 'Rickshaw Carry', 'Yoke Walk', "Conan's Wheel", 'Crucifix', 'Plate Pinch', 'Balance Board', 'Isometric Chest Squeezes'}

KEEP = {w.lower(): w for w in 'EZ EZ-Bar JM T-Bar V-Bar Smith Arnold Cuban Romanian Russian Turkish Zottman Zercher Jefferson Tate Pallof Svend Bradford Rocky Gironda Janda Bosu Otis Frankenstein London Bulgarian'.split()}


def tidy(name):
    """"Band Good Morning" as the app writes names: "Band good morning"."""
    name = re.sub(r'\s*-\s+(.+)$|\s+-(\w.+)$', lambda m: f' ({m[1] or m[2]})', name) if ' -' in name else name
    words = [w.replace(w.strip('()'), KEEP.get(w.lower().strip('()'), w.strip('()'))) for w in name.split()]
    out = ' '.join(w if w.strip('()').lower() in KEEP else w.lower() for w in words).replace('ez-bar', 'EZ-bar').replace('EZ-Bar', 'EZ bar').replace('T-Bar', 'T-bar').replace('V-Bar', 'V-bar')
    out = re.sub(r'\bdb\b', 'dumbbell', out).replace('flyes', 'flye').replace('flye', 'fly').replace('tricep ', 'triceps ').replace('bicep ', 'biceps ').replace('push-ups', 'push-up').replace('pushups', 'push-up').replace('conan', 'Conan').replace('step ups', 'step-up')
    return out[0].upper() + out[1:]


slug = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def steps_of(number):
    d = json.loads((EK / f'src/exercises/{number:04}/{number:04}.json').read_text('utf-8'))
    clean = [re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', s)).strip() for s in d['steps']]
    return [s for s in clean if len(s) > 8]


def picture(number):
    """Start and end, side by side on white. False when Everkinetic has no drawing of both."""
    sides = [EK / f'dist/png/{number:04}-{side}.png' for side in ('relaxation', 'tension')]
    if not all(p.exists() for p in sides):
        return False
    frames = [Image.open(p).convert('RGBA') for p in sides]
    # One scale for both, so that the body does not change size between them.
    scale = (FRAME - 16) / max(max(f.size) for f in frames)
    sheet = Image.new('L', (FRAME * 2, FRAME), 255)
    for i, f in enumerate(frames):
        f = f.resize((max(1, round(f.width * scale)), max(1, round(f.height * scale))), Image.LANCZOS)
        white = Image.new('RGBA', f.size, 'white')
        white.alpha_composite(f)
        sheet.paste(white.convert('L'), (i * FRAME + (FRAME - f.width) // 2, (FRAME - f.height) // 2))
    sheet.save(OUT / f'pictures/{number:04}.webp', quality=45, method=6)
    return True


fed = [x for x in json.loads((FED / 'dist/exercises.json').read_text('utf-8')) if x['category'] in KINDS or x['name'] in ALSO]
known = {x['name'] for x in fed}
for table in (OWN, RENAME, SAME.values(), HOLDS, [k for k in ALIAS if k[0].isupper()]):
    missing = set(table) - known
    assert not missing, missing
assert len(set(SAME.values())) == len(SAME)
number_of = {name: n for n, name in SAME.items()}
for old in (OUT / 'pictures').glob('*.webp'):
    old.unlink()

rows, steps = [], {}


def add(id, name, equipment, primary, secondary, number, hold, also):
    primary = list(dict.fromkeys(primary))
    row = {'id': id, 'name': name, 'on': equipment, 'primary': primary, 'secondary': [m for m in dict.fromkeys(secondary) if m not in primary]}
    if number:
        if picture(number):
            row['pic'] = f'{number:04}'
        steps[id] = steps_of(number)
    if hold:
        row['hold'] = True
    if also:
        row['also'] = also
    rows.append(row)


for x in fed:
    id, name = OWN.get(x['name']) or ('lib-' + slug(x['id']), RENAME.get(x['name']) or tidy(x['name']))
    on = {'e-z curl bar': 'EZ bar', 'kettlebells': 'kettlebell', 'body only': 'body only', None: 'other'}.get(x['equipment'], x['equipment'])
    add(id, name, on, [GROUP[m] for m in x['primaryMuscles']], [GROUP[m] for m in x['secondaryMuscles']], number_of.get(x['name']), x['name'] in HOLDS, ALIAS.get(id) or ALIAS.get(x['name']))
for number, (name, on, primary, secondary) in ONLY.items():
    add('lib-' + slug(name), name, on, primary, secondary, number, False, None)

rows.sort(key=lambda r: r['name'].lower())
for key in ('id', 'name'):
    seen = [r[key].lower() for r in rows]
    twice = {s for s in seen if seen.count(s) > 1}
    assert not twice, twice
write = lambda file, data: (OUT / file).write_text(data, 'utf-8', newline='\n')
write('library.json', '[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
write('steps.json', '{\n' + ',\n'.join(f'{json.dumps(k)}:{json.dumps(v, ensure_ascii=False)}' for k, v in sorted(steps.items())) + '\n}\n')
print(len(rows), 'exercises,', sum('pic' in r for r in rows), 'with drawings,', len(steps), 'with steps')
