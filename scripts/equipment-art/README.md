# Equipment artwork

Source for the Command Center card renders and the header linework. Both come from one parametric
model per module, so they always show the same machine.

| Output | Used by |
|---|---|
| `src/assets/equipment/<kind>-1280.webp`, `-640.webp` | `ReferenceArt.tsx` (module cards) |
| `src/assets/equipment/<kind>.json` | `CommandCenterAmbient.tsx` (header linework) |

## Rebuild

Needs Blender 5.3 (Cycles; a GPU helps) and Python with Pillow and numpy. Nothing here runs in the app build.

```powershell
blender -b --factory-startup -P scripts/equipment-art/build_equipment.py -- hx C:/tmp/equipment
blender -b --factory-startup -P scripts/equipment-art/build_equipment.py -- shop C:/tmp/equipment
blender -b --factory-startup -P scripts/equipment-art/build_equipment.py -- site C:/tmp/equipment
python scripts/equipment-art/export_assets.py C:/tmp/equipment
```

`--draft` renders a small, noisy preview. `--no-render` exports only the linework.

## Where the proportions come from

- **hx**: section sizes of `public/models/hx-bem-2pass.glb` (BEM, 816 mm shell). The shell is shortened to 2600 mm to suit the card.
- **shop**: the desktop Shop Tank canvas: 1200 mm ID, dish depth 0.21875 x ID, 25 mm straight flange, four 80 NB pipe legs at 0.92 R. Legs are shortened from 1016 mm to suit the card.
- **site**: Site Tank conventions: 1500 mm courses, 15 degree cone roof, central drum, curb, anchor chairs. 10 m diameter, six courses.

Nozzle positions, the stair and other fittings are typical, not taken from a job. These are reference
illustrations: do not read dimensions from them.

## Shared look

One camera (azimuth 36, elevation 17, field of view 15 degrees), one light rig scaled to the subject,
one set of steel finishes. The constants are at the top of `build_equipment.py`. The linework JSON
stores 3D polylines `[class, x, y, z, ...]` in thousandths of the frame half height; class 0 is
silhouette, 1 edge, 2 weld seam, 3 centreline.
