# Making the figure

Draws the pictures in `src/figure/`. Not part of the app or its checks.

Needs Python 3.11 with `bpy` 4.5.18, `numpy` 1.26 and `pillow`, and the `mpfb2` data folder from the Python package `anny` 0.6.2 (CC0). The anatomy step also needs `parts.npz`: the muscles and bones of [Z-Anatomy](https://www.z-anatomy.com) as plain points and triangles, one entry `kind|name|modifiers` in `names` with `v<i>` and `f<i>` (kept outside this repository, like the model).

Work in an ignored folder such as `test-results/figure/`, with `ANNY_DATA` set to that data folder:

    R=../../scripts/figure
    python $R/build.py                  # plain body: base mesh, targets, plain head, bone weights -> rest.npz
    python $R/sculpt.py                 # muscles, one mask per group, fibre direction -> fig.npz
    python $R/anatomy.py <parts.npz> chest back quads hamstrings calves
                                        # Z-Anatomy's outlines for these, its fibre directions for all, and our
                                        # own shoulder outline with its own fibre coordinates -> fig.npz
    python $R/render.py proof           # every pose small and plain -> proof/*.png: look before the long run
    python $R/render.py final light     # then dark: src/figure/still and src/figure/poses (about 25 minutes each)
    python $R/render.py data            # src/figure/poses.json, and the weights
    python $R/render.py sheet           # one sheet of every picture at one scale
    python $R/glb.py                    # only for the 3D body; make a folder web/ first

`render.py` also takes single names (`python $R/render.py final dark squat rdl`). Blender uses 6 threads.

| File | Holds |
|---|---|
| `poses.py` | The pose table: camera, canvas, lit muscles, angles and equipment |
| `rig.py` | Posing by rotation only: trunk, two-bone legs and arms to a target, hands and fingers |
| `equipment.py` | Bar, plates, dumbbells, bench, pull-up bar, cable |
| `render.py` | Camera, light, the size checks that fail a wrong picture, the files |
| `anatomy.py` | Muscle outlines and fibre directions from Z-Anatomy onto our skin |
| `body.py`, `scene.py`, `fig.py` | Shared parts that the others load |

The joint angles are set by hand from [poses.md](../../docs/looks/figure/poses.md): no measured pose or motion capture was used. Feet, hands and equipment are solved, so that soles rest on the floor and hands close on the bar.
