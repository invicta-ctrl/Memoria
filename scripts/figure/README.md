# Making the anatomy figure

Draws the files in `src/figure/`. Not part of the app or its checks.

## What it needs

- Python 3.11 with Blender as a package (`bpy` 4.5.18 LTS), `numpy` 1.26 and `pillow`, installed into a folder of their own: `pip install --target <tools>/blender bpy==4.5.18 numpy==1.26.4 pillow`.
- The `mpfb2` data folder from the Python package `anny` 0.6.2 (CC0), unpacked into `<tools>/anny`.

`<tools>` is `worktrees/figure-tools` beside this worktree, or whatever `FIGURE_TOOLS` names. Nothing in it goes into Git. `go.py` puts Blender on the path, runs a script in `<tools>/work` and holds it to 8 processor cores.

The stills were first drawn with `bpy` 5.3.1 on Python 3.13. `build.py` and `sculpt.py` run unchanged on 4.5.18; the still and layer scripts have not been run again since.

## The live 3D figure

    python -I go.py build.py     # plain body: base mesh, targets, plain head, bone weights -> rest.npz     (40 s)
    python -I go.py sculpt.py    # muscles, one mask per group, fibre direction -> fig.npz                  (20 s)
    python -I go.py live.py      # light body, shorts, skeleton, motions, maps -> src/figure/live.glb       (1 min)
    python -I go.py check.py     # loads the file back, measures it, draws sheets -> test-results/figure/
    python -I go.py check.py refs      # beside each reference picture
    python -I go.py check.py close     # grips and deepest joints, large

A motion is a few keys of joint angles in `MOTIONS` in `live.py`. `check.py` draws with plain linear skinning and the file's own material, as three.js does.

## The stills

    python -I go.py views.py light front   # then light back, dark front, dark back -> set/*.png
    python -I go.py run.py light           # then dark
    python layers.py                       # one see-through layer per group -> web/*.webp (run inside <tools>/work)
    python -I go.py glb.py                 # the older 3D body with shape sliders -> web/figure.glb

`body.py`, `scene.py` and `fig.py` are shared parts that the others load. Make the folders `set` and `web` in `<tools>/work` first.
