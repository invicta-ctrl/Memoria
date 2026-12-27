# The anatomy figure

Memoria's own figure: a matte grey body without a face, in black shorts, with eleven muscle groups that light up on their own. Rules for using it: [docs/looks/studio/direction.md](../../docs/looks/studio/direction.md).

## Files

- `still/<light|dark>-<front|back>-figure.webp`: the plain figure, 760 x 1640, see-through background.
- `still/<light|dark>-<front|back>-<muscle group>.webp`: one group's lit fibres, the same size. Lay it exactly over the figure; its opacity is how strongly the group shows. Group names are `MuscleGroup` in `src/core/types.ts`. A view has no file for a group that cannot be seen from there: `biceps` and `chest` from the back, `glutes` and `hamstrings` from the front. `triceps` from the front is only a sliver.
- `still/run-<light|dark>.webp`: the running figure, 760 x 980, legs already lit.
- `figure.glb`: the same body in 3D, 13,223 points, 0.9 MB, in metres, facing +z, feet at y = -0.82, top of the head near y = 0.89, arms held away from the sides.
  - Morph targets `bodyFat`, `muscle`, `shoulders`, `waist`. Influence 0 is the body as drawn; about -1 to 1 is the useful range.
  - The colour attribute says which muscle a point belongs to: red x 16, rounded, is 0 for none, else its place in this list: 1 chest, 2 back, 3 shoulders, 4 biceps, 5 triceps, 6 forearms, 7 core, 8 glutes, 9 quads, 10 hamstrings, 11 calves. Green is how deep inside the muscle the point sits, 0 to 1. It carries data, not a colour to draw.
  - It has no shorts and no material: give it one matte grey material.

## Where a label can point

The middle of each group in the still figures, as a share of the width and height, on the figure's left side of the picture. Mirror the first number for the other side.

| Group | Front | Back |
|---|---|---|
| chest | 0.38, 0.24 | |
| back | 0.30, 0.30 | 0.40, 0.27 |
| shoulders | 0.21, 0.22 | 0.20, 0.22 |
| biceps | 0.23, 0.30 | |
| triceps | | 0.24, 0.28 |
| forearms | 0.21, 0.37 | 0.21, 0.39 |
| core | 0.40, 0.36 | 0.31, 0.36 |
| glutes | | 0.39, 0.47 |
| quads | 0.38, 0.61 | 0.30, 0.60 |
| hamstrings | | 0.39, 0.61 |
| calves | 0.36, 0.78 | 0.37, 0.77 |

## The live figure: `live.glb`

The body that moves, for the live view: metres, +y up, facing +z, feet on y = 0, 1.78 m tall. `scripts/figure/live.py` writes it; motions are keys of joint angles in that script.

- Meshes `body` and `shorts`, skinned to one skeleton of 39 joints with four weights a point. The skin well under the shorts is left out, so do not draw the body without them.
- Clips `stand`, `squat`, `curl`: one repetition each, the last frame the same as the first. Each clip also drives eight corrective morph targets (hip, knee, elbow and shoulder, left and right) on both meshes, so keep morphs on.
- Joints `grip.L` and `grip.R` sit in the closed fists; their local x runs along the handle. Three.js drops the dot from a node's name (`gripL`).
- `COLOR_0` on both meshes is data, as for `figure.glb`: red is the muscle number, green how deep inside it. Move it off `color`, or the loader tints the skin with it, and pick the muscle at each point, not each pixel: blending two numbers passes through others.
- A normal map with the muscle relief and skin grain, and one more picture on the occlusion slot: red is cavity shading, green the muscle fibres.
- It needs `KHR_mesh_quantization` and `EXT_texture_webp`, which three's `GLTFLoader` reads without any WebAssembly.

The front of the thigh and the belly each light as one muscle; the other groups follow the sculpt. The fibres, like the muscles, are drawn by our own scripts from noise. Nothing comes from Z-Anatomy or another licensed model.

## Where it comes from

The body starts from the MakeHuman base mesh, its shape targets and its bone weights, public domain under CC0 1.0, as shipped in the Python package `anny` 0.6.2 (`anny/data/mpfb2`, with its `LICENSE.md`). The plain head, muscles, fibres, shorts, poses, motions, light and pictures are Memoria's own, made by the scripts in `scripts/figure/` with Blender as a Python package: 5.3 (`bpy` 5.3.1) for the stills and `figure.glb`, 4.5.18 LTS for `live.glb`. It is a drawing of which muscles a set trains, not a medical model.
