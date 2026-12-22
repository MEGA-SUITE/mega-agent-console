"""Turn build_equipment.py output into the shipped assets.

  python scripts/equipment-art/export_assets.py <render dir> [asset dir]

- fades the contact shadow to nothing before the frame edge, so no card shows a cut line
- writes <kind>-1280.webp and <kind>-640.webp (alpha kept) and copies <kind>.json
Needs Pillow and numpy.
"""
import shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image

src = Path(sys.argv[1])
dst = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parents[2] / "src/assets/equipment"
dst.mkdir(parents=True, exist_ok=True)


def ramp(n, inner):
    """1 in the middle, smoothstep to 0 at both ends; the ramp covers `inner` of each side."""
    t = np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * inner), 0, 1)
    return t * t * (3 - 2 * t)


for kind in ("hx", "shop", "site"):
    a = np.asarray(Image.open(src / f"{kind}.png").convert("RGBA")).astype(np.float32)
    h, w = a.shape[:2]
    # Shadow = near-black, partly transparent. The equipment itself is opaque and never faded.
    shadow = (a[..., 3] < 250) & (a[..., :3].max(axis=2) < 40)
    # Shadow fades with distance from the equipment's own footprint, then again at the frame edge.
    cols = np.where((a[..., 3] >= 250).any(axis=0))[0]
    x = np.arange(w); out = np.maximum(np.maximum(cols[0] - x, x - cols[-1]), 0) / w
    reach = np.clip(1 - out / 0.26, 0, 1); reach = reach * reach * (3 - 2 * reach)
    fade = np.outer(np.minimum(ramp(h, 0.10), 1), ramp(w, 0.16) * reach)
    # The exponent thins the wide penumbra and keeps the contact shadow under the supports.
    a[..., 3] = np.where(shadow, 255 * (a[..., 3] / 255) ** 1.45 * fade * 0.9, a[..., 3])
    im = Image.fromarray(a.round().astype(np.uint8), "RGBA")
    for size in (1280, 640):
        f = dst / f"{kind}-{size}.webp"
        im.resize((size, size * 9 // 16), Image.LANCZOS).save(f, quality=88, alpha_quality=92, method=6)
        print(f.name, f"{f.stat().st_size / 1024:.0f} KB")
    shutil.copyfile(src / f"{kind}.json", dst / f"{kind}.json")
