# Making the anatomy figure

Draws the files in `src/figure/`. Not part of the app or its checks. Needs Python 3.13 with `bpy` 5.3.1, `numpy` and `pillow`, and the `mpfb2` data folder from the Python package `anny` 0.6.2 (CC0). Run in this folder, in this order, with `ANNY_DATA` set to that folder:

    python build.py      # plain body: base mesh, targets, plain head, bone weights -> rest.npz
    python sculpt.py     # muscles, one mask per group, fibre direction -> fig.npz
    python views.py light front   # then light back, dark front, dark back -> set/*.png
    python run.py light           # then dark
    python layers.py     # one see-through layer per group -> web/*.webp
    python glb.py        # the 3D body -> web/figure.glb

`body.py`, `scene.py` and `fig.py` are shared parts that the others load. Make the folders `set` and `web` first.
