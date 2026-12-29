# The figure in poses: what to draw

For the writer who renders the pictures. Written 2026-12-28. The look stays [studio/direction.md](../studio/direction.md): the same matte grey body without a face, black shorts, working muscles in lit orange fibres. New: still poses, light files, and **one body scale in every picture**.

Marks: **[S]** = from a source listed at the end (read its caveat there). **[J]** = my own judgement. Every joint angle, stance width, camera angle and budget below is **[J]** unless marked: I found no source that gives a full table of angles. They are starting values to render, look at and correct.

## 1. The set

Fourteen pose pictures beside the standing front and back, best first (by how often the sample week uses them, `src/core/seed-data.ts`). Incline press shares the bench picture because the app gives both the same muscles (chest; shoulders, triceps).

Camera: azimuth 0° = from the front, 90° = from the figure's left side, 180° = from behind. Elevation 0° unless said. Strength: 1 = full light, 0.5 = the layer at half opacity, as the app does for a secondary muscle now.

| # | Pose id | Camera | Lit in the picture (the app's list) | Equipment | Canvas |
|---|---|---|---|---|---|
| 1 | `run` | 52° (as now) | quads, hamstrings, calves 1; glutes 0.5 | none | upright |
| 2 | `squat` | 60° | quads, glutes 1; core, hamstrings 0.5 | bar, 2 plates | upright |
| 3 | `bench` (also incline) | 36°, elev. 22° | chest 1; triceps, shoulders 0.5 | flat bench, bar, 2 plates | 1200 × 1080 |
| 4 | `press` | 40° | shoulders 1; triceps, core 0.5 | bar, 2 small plates | 1200 × 1440 |
| 5 | `pullup` | 180° | back, biceps 1; forearms 0.5 | pull-up bar | upright (hanging) |
| 6 | `deadlift` | 60° | back, hamstrings 1; glutes, forearms 0.5 | bar, 2 plates | upright |
| 7 | `curl` | 35° | biceps 1; forearms 0.5 | 2 dumbbells | upright |
| 8 | `lunge` | 70° | quads, glutes 1; hamstrings 0.5 | 2 dumbbells | upright |
| 9 | `plank` | 75°, elev. 0° | core 1 | 1 plate on the back | wide |
| 10 | `row` | 120° | back 1; biceps, forearms 0.5 | bar, 2 plates | upright |
| 11 | `rdl` | 110° | hamstrings, glutes 1; back 0.5 | bar, 2 plates | upright |
| 12 | `bjj` | 58° | core 1; back, forearms 0.67; shoulders, glutes 0.33 | none | upright |
| 13 | `pushdown` | 68° | triceps 1 | short bar, cable going up out of the picture | upright |
| 14 | `lateral` | 20° | shoulders 1 | 2 dumbbells | 1080 × 1200 |

`run` and `bjj` strengths are `CARDIO_MUSCLES` in `src/core/rules.ts` divided by their largest.

## 2. Form

Angles in degrees. Spine = lean of the trunk from vertical, + forward. Neck = head against trunk, + bent forward. Shoulder F/A/R = flexion (− is extension) / abduction / rotation (+ external), against the trunk. Elbow, knee: 0 = straight. Forearm: + supination, 0 = thumb leading, − pronation. Wrist: + extension. Ankle: + dorsiflexion. W = shoulder width, joint to joint; **measure it on the armature** (I estimate 0.40 m). L/R is the figure's own. One value = both sides.

| Pose | Spine / neck | Shoulder F, A, R | Elbow | Forearm | Wrist | Hip | Knee | Ankle | Grip / stance |
|---|---|---|---|---|---|---|---|---|---|
| run | 14 / −8 | R 42, 10, 0; L −52, 10, 0 | R 88; L 82 | 0 | 0 | L 72; R −30 | L 92; R 34 | L 8; R −38 | feet on one line, hip width |
| squat | 40 / −10 | −20, 35, 60 | 140 | −80 | 10 | 125 | 120 | 30 | grip 1.6 W; stance 1.15 W, toes out 20 |
| bench | lying flat / 0 | 45, 60, 45 | 90 | −80 | 0 to 10 | 0 to −10 | 90 | 0 | grip 1.75 W; feet 1.3 W |
| press | 0 / −5 | 170, 15, 20 | 8 | −80 | 10 | 0 | 0 | 0 | grip 1.2 W; stance 1.0 W |
| pullup | 0 to −5 / −10 | 20, 40, 30 | 130 | −80 | 0 | 10 | 90 | −20 | grip 1.5 W; ankles may cross |
| deadlift | 55 / −20 | 50, 8, 0 | 0 | one −80, one 80, or both −80 | 0 | 110 | 75 | 15 | grip 1.15 W, outside the knees; stance 0.8 W, toes out 10 |
| curl | 0 / 0 | 10, 8, 10 | 100 | 80 | 0 | 0 | 5 | 0 | stance 1.0 W |
| lunge | 8 / −5 | 0, 10, 0 | 8 | 0 | 0 | L 95; R −10 | L 90; R 95 | L 12; R 10, heel up | stride 0.9 m; feet 0.6 W apart sideways |
| plank | about 6° above level / 0 | 90, 8, 0 | 90 | 0 | 0 | 0 | 0 | 0, toes tucked | elbows 1.0 W, under the shoulders; feet 0.6 W |
| row | 65 / −20 | −10, 30, 0 | 100 | −80 | 0 | 85 | 25 | 8 | grip 1.3 W; stance 0.9 W |
| rdl | 70 / −20 | 70, 8, 0 | 0 | −80 | 0 | 85 | 20 | 0 | grip 1.15 W; stance 0.8 W |
| bjj | 20, turned 15 to the post hand / 0 | R −45, 30, 0 (post); L 60, 5, 0 (shield) | R 5; L 40 | R −80; L 0 | R 70; L 0 | L 80; R 45 | L 100; R 10 | L 10; R 0 | R palm 0.3 m behind the hips; L foot flat |
| pushdown | 12 / 0 | 5, 10, 0 | 30 | −80 | 0 | 12 | 10 | 5 | grip 0.8 W; stance 0.9 W |
| lateral | 8 / 0 | 25, 80, 0 (plane of the shoulder blade) | 15 | −20 | 0 | 8 | 8 | 3 | stance 0.9 W |

The `run` numbers are the ones `run(R)` in `scripts/figure/fig.py` already uses, read as joint angles; keep that function.

### Corrected after rendering

The table above holds the starting values; `scripts/figure/poses.py` holds what is drawn. All of it is set by hand: no measured pose or motion capture was used. Feet, hands and equipment are solved to their targets, so some angles follow from those.

- `bench`: at 55° and 25° the near plate and the bar hid the head and chest. 36° and 22° shows the chest; the canvas is 1200 × 1080.
- `press`: at 30° the 2.2 m bar did not fit; 40° and a 1200 wide canvas. `lateral` needs 1080.
- `bjj`: a trunk 20° from vertical leaves the post hand far off the floor with a 0.52 m arm. The trunk now leans about 45° back and to the side, the hips stay just clear, and the head is kept level.
- `pullup`: with knees at 90° the shins pointed at the camera and read as stumps; they hang nearly straight down, a little back.
- `pushdown`: at 40° the lit triceps was a sliver; 68° shows it.
- `press`, `lateral`: a nearly straight arm does not say how its bone is rolled, and the elbow hint chose by chance (99.5° off in the press), which turned the deltoid away. The roll is now set: the least one from rest, and 32° outwards in the press, as a lockout turns the arm. The press also smooths the skin at each shoulder's tip; the lateral raise, the armpit.
- `lateral`: the hands are at the height of the shoulders (abduction about 90°, not 80°).
- `bjj`: the propping hand is flat on the floor, palm down and fingers apart, the arm nearly straight; the hips are as low as that needs, and the shorts stay plain.
- `run`: the old turn splayed the fingers; they are loose fists.
- `plank`: the plate tilts to rest on the back ahead of and behind its middle.
- Hips: volume-preserving skinning swelled a deeply bent hip into a ball, so ordinary skinning is mixed in there.
- Bench, floor: from above, what is nearer than the pelvis is drawn below its floor point, so its `floorRow` is not `height − 36`. Screens read `floorRow`.

## 3. Why each moment, and what a drawing gets wrong

| Pose | The moment, and why it reads at 120 px | Keep right |
|---|---|---|
| run | Mid-flight, one knee driven up, arms opposite: no other pose looks like it | Arm and leg must be opposite (R arm with L leg). Source figures for swing: hip about 55°, knee about 90 to 125° [S13]; ours drives the knee a little higher to read |
| squat | Bottom, thigh level: standing with a bar reads as anything | Bar on the upper back, over mid-foot, touching the body; knees in line with the toes, not caving in; heels down; flat back [S1] |
| bench | Elbows at 90°, bar about 0.2 m over the chest: at the very bottom the bar and arms hide the lit chest | Head, upper back, hips and both feet touch [S1]; forearms vertical, wrists over elbows; elbows not flared to 90° [S1]; bar over the lower chest, not the neck |
| press | Lockout overhead: the one silhouette that cannot be mistaken | Bar over the mid-foot, head slightly forward through the arms; ribs down, no lean back; wrists stacked |
| pullup | Chin at the bar: hanging straight reads as a dead hang | Chin over bar height, elbows down and in front of the back plane, shoulders away from ears; hands wrap the bar |
| deadlift | Start, plates on the floor: the plates on the ground say "deadlift" and separate it from rdl | Bar over mid-foot, touching shins; shoulders just ahead of the bar; hips above knees, below shoulders; back flat [S1]; arms straight |
| curl | Elbows a little past 90° | Elbows stay at the sides; palms up; wrists straight, not curled back; no lean back |
| lunge | Bottom of the step | Front knee over the foot, not caving; back knee just off the floor; trunk upright; feet not on one line |
| plank | The only hold; side view shows the straight line | Ear, shoulder, hip, ankle in one line: no sagging or piked hips; elbows under shoulders; the plate rests flat on the mid back and does not float |
| row | Bar touching the lower ribs | Back flat, not rounded; bar touches the body; elbows go back past the trunk; do not stand up |
| rdl | Bar just below the knee, hips far back | Knees soft, shins near vertical; bar slides on the thighs; flat back; do not squat it |
| bjj | The technical stand-up: one post hand, one planted foot, hips off the floor, other leg through, free hand out as a shield. It is a solo drill, needs no opponent, and is not a gym lift [J] | Hips clearly off the floor (0.15 to 0.25 m), shield hand forward, eyes forward. No belt or jacket |
| pushdown | Near the bottom, elbows at 30° | Elbows pinned to the sides; wrists flat; the cable must run to the bar in a straight line |
| lateral | Arms just under level | Arms slightly forward of the body line, elbows soft, hands not above shoulder height, no shrug |

## 4. Muscles: the app against the evidence

The pictures light **the app's lists**, so the picture and the words agree. These are the differences I found; the app is not changed.

| Exercise | Seen from its camera | Evidence or my reading (strength), where it differs |
|---|---|---|
| squat | quads, glutes, core (side), hamstrings | Adductors and lower back work hard; the app has no adductor group, and `back` 0.4 would be fair [J]. Hamstrings are small helpers, 0.3 [J] |
| bench, incline | chest, shoulders (front), triceps | Narrower grip moves work to triceps [S5, S6]; flat bench with a 1.5 to 2.0 shoulder-width grip favours the chest [S7]. Incline should weight `shoulders` higher than flat, 0.7 [J] |
| deadlift | back, hamstrings, glutes, forearms | A review found erector spinae and quadriceps more active than glutes and biceps femoris [S3]: `quads` 0.6 is missing in the app |
| rdl | hamstrings, glutes, back | Less erector activity than hamstring activity [S3]; agrees with the app. `forearms` 0.4 for grip [J] |
| press | shoulders, triceps, core | `chest` upper fibres 0.3 and upper `back` (trapezius) 0.5 are fair to add [S8, J] |
| row | back, biceps (partly), forearms | `shoulders` (rear) 0.4, `core` (lower back) 0.4 [J] |
| pullup | back, biceps, forearms | Lat work is very high; chin-up raises biceps and chest over pull-up [S9]; the app's list is good |
| lunge | quads, glutes, hamstrings | Gluteus maximus is high in lunge forms [S4]; agrees. `calves` 0.3 [J] |
| curl | biceps, forearms | Agrees |
| pushdown | triceps | Agrees; `forearms` 0.2 [J] |
| lateral | shoulders | Upper trapezius works too, more with inward rotation [S10]: `back` 0.3 |
| plank | core | Agrees; glutes, shoulders, quads hold, 0.3 [J]. Rectus abdominis is **hard to see from the side**: check the render, and go to 60° if the light is lost |
| run | quads, hamstrings, calves, glutes | As the app |
| bjj | core, back, forearms, shoulders, glutes | The app's mix. Research measures grip and whole-body effort, not this drill [S11, S12] |

Rear triceps from the front is only a sliver (`src/figure/README.md`): in `bench`, `press` and `pushdown` check that the camera angle shows it.

## 5. Equipment

Real sizes in metres, matte dark neutral, never orange, never branded. Sizes are standard gym sizes from my knowledge [J]; only the 2.2 m bar length did a search confirm [S2].

| Thing | Size | May be left out |
|---|---|---|
| Barbell | 2.20 long, 0.028 shaft, 0.050 sleeves | knurling, collars |
| Plate | 0.45 across, 0.05 thick, one a side (press: 0.35 across, so it fits) | lettering, holes, more plates |
| Dumbbell | 0.30 long, heads 0.14 across and 0.07 thick, handle 0.032 | shape of the heads (a cylinder is enough) |
| Flat bench | 1.22 long, 0.30 wide, top 0.43 high | uprights, rack; keep two plain legs |
| Pull-up bar | 0.032 across, 1.4 long, ends cut off plain | the whole frame |
| Cable | 0.006 cable to the top edge; bar 0.45 long, 0.028 across | machine, pulley, stack |

Never draw a floor, a rack or a room.

## 6. One size: the rule a script can check

### Why the run came out smaller

| | Standing (`views.py`) | Run (`run.py`) |
|---|---|---|
| Picture | 760 × 1640 | 760 × 980 |
| Lens (36 mm sensor on the longer side) | 119 mm | 112 mm |
| Camera distance | 6.00 | 5.83 |
| Focal length in pixels = lens / 36 × height | 5421 | 3049 |
| Pixels for each metre = focal / distance | **903.6** | **523.1** |

523.1 / 903.6 = **0.579**: the same body is drawn at 58 %. Height in pixels gives 0.598, the lens 0.941, the distance 1.030. The screens then scale by the box, which changes it again: about 62 % on Home on a phone (16rem against the standing figure's 15rem) and about 44 % on a workout card (run `contain` against figure `height: 218%`). Computed from the code, not measured on a screen.

### The rule

1. **Orthographic camera for every picture, standing front and back included.** `ortho_scale = max(width_px, height_px) / S`. Camera distance then cannot change size.
2. **S = 600 pixels for each metre**, everywhere. A standing body (1.71 m in `figure.glb`, sole to crown) is about 1026 px tall. [J]: it gives 2.6 pixels per CSS pixel when a whole 2.0 m canvas is 450 CSS px high, and it keeps files near today's weight.
3. **Never scale the body, a bone or the armature.** Pose by rotation and by moving the root only. Use the `fig.npz` body; do not take `live.py`'s reshaping (`build_up`, `warp`, `HEIGHT=1.78`).
4. **Head:** measured along the head's own axis. Record the head bone's two ends in 3D; their distance must equal the rest distance. On screen it projects to `rest × S × cos(tilt out of the picture plane)`.
5. **Floor line:** the floor (z = 0 under the soles of the standing figure) is at pixel row `height − 36` in every picture that stands, sits or lies (36 px = 0.06 m). At elevation above 0° this is the floor point under the pelvis. Hanging: the pull-up bar's centre is at row 180, feet end above row `height − 36`.
6. **Empty room:** at least 36 px between any drawn pixel and every edge; centre the drawn box left to right. The cable is the one thing allowed to leave by the top.
7. **Canvases** (width × height):

| Kind | Pixels | Metres | For |
|---|---|---|---|
| upright | 960 × 1200 | 1.6 × 2.0 | standing, run, most lifts, pull-up (hanging) |
| wide | 1200 × 900 | 2.0 × 1.5 | bench, plank |
| tall | 960 × 1440 | 1.6 × 2.4 | overhead press (bar top near 2.3 m) |

If something does not fit, change its camera azimuth or take the next larger canvas; never change S. Widen a canvas in steps of 120 px if 960 is too narrow, and record it.

### On a screen

Each picture carries `{ w, h, ppm: 600, floorRow }` in one data file the script writes. A screen picks **one** `P` = CSS pixels for each metre for a place (a card row, a stage), and draws each picture at `width = w / ppm × P`, bottoms aligned on `floorRow`. Choose `P` from the largest canvas that place can show (`P = min(slotWidth / 2.0, slotHeight / 2.4)`), not from the picture at hand. No `object-fit: contain` or `cover`, and no height in per cent of the box, for comparing bodies. Empty canvas may be clipped.

A close crop of the standing figure (thumbnails, the set screen) may still zoom; it must never stand beside a pose.

As built (`src/figure/figure.css`): a place that shows poses takes `P = min(slotWidth / 2.0, slotHeight / 2.46)`; 2.46 m is the highest drawing with the floor line 0.26 m above the bottom. The Form tab's running card shows the `run` pose while its 3D body loads, and on a machine without a graphics chip.

The standing front and back are rendered on the 960 × 1200 canvas and kept as a 494 × 1066 part of it (left 233, top 107): empty canvas only, at 600 px/m, and the framing the screens were made for, so their crops and the CSS that zooms them stand.

### The test that proves it

In the render script, fail if any of these is false:

- the camera is `ORTHO` and `ortho_scale * 600 == max(w, h)`;
- every pose bone's length equals its rest length within 0.1 %, and every scale is 1;
- the projected distance between the head bone's ends equals `rest × 600 × cos(tilt)` within 1 px;
- the webp's alpha box (alpha > 8) equals the box of the projected evaluated meshes (`world_to_camera_view`) within 3 px. This ties the file to the declared scale;
- floor row and the 36 px margin hold.

In the app's tests: every pose entry has `ppm === 600`, its webp header size equals `w × h`, and a light and a dark file exist. In a browser test: in one card row, `img.getBoundingClientRect().width / (w / 600)` is the same for every picture within 0.5 %.

Also look once: put all pictures on one sheet at the same zoom, heads side by side.

## 7. Weight

- **One flat picture per pose and theme, muscles already lit.** Separate layers are not worth it: a pose stands for one exercise whose muscles are fixed, and layers would mean about 3 to 5 files and requests for each pose and theme. Make it as now: render plain and one pass per group, composite the groups at 1 or 0.5 (`layers.py`), then save one file. The standing front and back keep their layers, because any mix of muscles must light there.
- **Budget: at most 45 kB a picture, aim for 35 kB; the 14 poses in two themes at most 1.1 MB in all.** WebP quality 80, alpha 80; drop to 72 if over. Measured: today's standing figure with three layers flattened and resized to 600 px/m is 43 kB at 80 and 38 kB at 72. Today's whole `still/` folder is 801 kB.
- Load lazily, ask only for the current theme.

## 8. Which picture an exercise gets

The light is baked in, so a pose may only be used when it tells the truth about the muscles.

1. A sample exercise id (`squat`, `bench`, …; `incline` → `bench`): its pose.
2. Else match the name with the word rules in `motions.ts` on `origin/feat/live-figure` (`motionFor`; `incline` → `bench`), **and** keep the match only if the exercise's first primary muscle is one of the pose's full-light muscles.
3. Else, by muscles: among poses whose full-light muscles are **all** in the exercise's primary list and include its first primary, take the one that shares the most primary muscles, then the earlier in section 1. `run` and `bjj` are never used this way.
4. Else the standing figure, front or back by `bestView`, lit by layers. An exercise with no muscles gets the plain standing figure.

Sessions: a run uses `run`, a class uses `bjj`. A workout card and Home use the pose of the first exercise whose picture lights the workout's tagged muscle (its most worked one) in full, else of the first exercise that has a pose; a screen that reports **all** the muscles of a workout (the detail, with its Front and Back switch) keeps the standing figure. [J]: the owner may prefer otherwise.

## Sources

"Snippet" means I saw only a search result's summary, not the text. PubMed Central showed a browser check, ExRx and an NSCA manual refused the request, and the academic search tool wanted a contact email; I did not work around any of these.

- S1. Resistance exercise technique, secondary summaries around NSCA material (snippet): [NSCA basics manual](https://www.nsca.com/uploadedFiles/NSCA/Resources/PDF/Publications/basics_of_strength_and_conditioning_manual.pdf), [exam guide](https://open-exam-prep.com/exams/cscs/exercise-technique/resistance-training-technique)
- S2. [IPF Technical Rules](https://www.fpio.org.ru/data/04-docs/IPF_Technical_Rules_Book_2024_24_Jan.pdf) (snippet for the bar length; the PDF's sizes were not readable here)
- S3. Martín-Fuentes et al. 2020, deadlift EMG review, [PubMed 32107499](https://pubmed.ncbi.nlm.nih.gov/32107499/) (snippet)
- S4. Gluteus maximus activation review 2020, [PubMed 32132843](https://pubmed.ncbi.nlm.nih.gov/32132843/) (snippet)
- S5. Bench grip width, 2005, [PubMed 16095407](https://pubmed.ncbi.nlm.nih.gov/16095407/) (snippet)
- S6. Bench grip width, [PMC8296276](https://pmc.ncbi.nlm.nih.gov/articles/PMC8296276) (snippet)
- S7. Bench press meta-analysis 2023, [PMC10203828](https://pmc.ncbi.nlm.nih.gov/articles/PMC10203828/) (snippet; I infer which result is this link)
- S8. Coratella et al. 2022, overhead press EMG, [Frontiers](https://www.frontiersin.org/journals/physiology/articles/10.3389/fphys.2022.825880/pdf) (snippet)
- S9. Youdas et al. 2010, pull-up and chin-up, [PubMed 21068680](https://pubmed.ncbi.nlm.nih.gov/21068680/) (snippet)
- S10. Coratella et al. 2020, lateral raise, [IJERPH](https://www.mdpi.com/1660-4601/17/17/6015) (snippet)
- S11. BJJ physiology review, [PMC5306420](https://pmc.ncbi.nlm.nih.gov/articles/PMC5306420) (snippet)
- S12. BJJ simulated tournament and strength, [PubMed 27435030](https://pubmed.ncbi.nlm.nih.gov/27435030/) (snippet)
- S13. [Physio-pedia, running biomechanics](https://www.physio-pedia.com/Running_Biomechanics) and a textbook chapter (snippet; they disagree on knee flexion)

No source was found for: biceps curl, triceps pushdown, weighted plank and barbell row EMG; the technical stand-up; a joint-angle table for any lift.
