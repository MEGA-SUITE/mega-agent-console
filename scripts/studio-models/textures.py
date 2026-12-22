"""Tileable surface detail for the studio materials (normal, roughness and a few colour maps).

  blender -b --factory-startup -P scripts/studio-models/textures.py -- public/studio/textures

All noise is synthesised in frequency space, so every map wraps without a seam. No third-party images.
"""
import os
import sys

import bpy
import numpy as np

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(1405)


def noise(h, w, fx, fy, power=1.0, seed=None):
    """Periodic noise; fx/fy = correlation (in cycles) along width and height."""
    g = np.random.default_rng(seed) if seed is not None else rng
    ky, kx = np.meshgrid(np.fft.fftfreq(h) * h, np.fft.fftfreq(w) * w, indexing="ij")
    k = np.sqrt((kx / fx) ** 2 + (ky / fy) ** 2)
    amp = 1 / (1 + k ** 2) ** power
    amp[0, 0] = 0
    f = np.fft.ifft2(np.fft.fft2(g.standard_normal((h, w))) * amp).real
    return f / f.std()


def save(name, rgb, quality=88):
    h, w = rgb.shape[:2]
    if rgb.ndim == 2:
        rgb = np.repeat(rgb[..., None], 3, 2)
    im = bpy.data.images.new(name, w, h, alpha=False)
    im.colorspace_settings.name = "Non-Color"
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.clip(rgb, 0, 1)
    im.pixels.foreach_set(px.ravel())
    im.filepath_raw = os.path.abspath(os.path.join(OUT, name + ".webp"))
    im.file_format = "WEBP"
    im.save(quality=quality)


def normal(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = np.dstack([-dx, -dy, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


def scratches(n, count, seed, length=(40, 260), slope=0.25):
    g, out = np.random.default_rng(seed), np.zeros((n, n))
    for _ in range(count):
        x, y, a = g.uniform(0, n), g.uniform(0, n), g.normal(0, slope)
        t = np.arange(int(g.uniform(*length)))
        ix, iy = (x + t * np.cos(a)).astype(int) % n, (y + t * np.sin(a)).astype(int) % n
        out[iy, ix] = np.maximum(out[iy, ix], np.sin(np.pi * t / len(t)) * g.uniform(0.3, 1))
    return out


N = 1024
# Brushed stainless: long grain along U, broken up by slow variation and a few handling marks.
grain = noise(N, N, 5, 330, 0.8, 1) + 0.5 * noise(N, N, 14, 500, 0.7, 2)
cloud = noise(N, N, 5, 5, 1.3, 3)
marks = scratches(N, 60, 4)
save("brushed_n", normal(grain * 0.5 - marks * 1.5, 0.055), 90)
save("brushed_r", 0.79 + 0.045 * grain + 0.020 * cloud + 0.08 * marks)

# Hot-rolled and pickled plate: matt, blotchy, very fine pitting.
fine = noise(N, N, 260, 260, 0.7, 5)
blot = noise(N, N, 7, 7, 1.2, 6)
save("plate_n", normal(fine * 0.5 + blot * 0.8, 0.045), 90)
save("plate_r", 0.80 + 0.035 * fine + 0.035 * blot + 0.06 * scratches(N, 90, 7, slope=1.5))

# Turned faces: concentric lay is too fine to resolve, so a soft fine grain stands in for it.
turned = noise(N, N, 420, 420, 0.5, 8)
save("machined_n", normal(turned * 0.35, 0.05), 90)
save("machined_r", 0.81 + 0.03 * turned + 0.02 * noise(N, N, 6, 6, 1.3, 9))

# Weld bead: overlapping solidification ripples along U (one tile = 60 mm).
u, v = np.meshgrid(np.linspace(0, 1, 512, False), np.linspace(-1, 1, 128, False))
wob = noise(128, 512, 6, 1, 1.4, 10) * 0.05
phase = (u * 16 + 0.55 * v ** 2 + wob) % 1
ripple = phase ** 0.7 * (1 - np.clip((phase - 0.86) / 0.14, 0, 1))
weld = ripple + 0.06 * noise(128, 512, 60, 20, 0.8, 11)
save("weld_n", normal(weld, 0.9), 92)
save("weld_r", 0.70 + 0.16 * ripple + 0.04 * noise(128, 512, 20, 10, 1, 12))

# Sprayed paint: orange peel, dust, faint runs of dirt along V.
peel = noise(N, N, 95, 95, 1.6, 13)
dirt = np.clip(noise(N, N, 26, 3, 1.2, 14), 0, 3)
save("paint_n", normal(peel * 0.8, 0.09), 90)
save("paint_r", 0.80 + 0.025 * peel + 0.035 * noise(N, N, 5, 5, 1.2, 15) + 0.03 * dirt)
tone = 0.965 + 0.007 * noise(N, N, 4, 4, 1.3, 16) - 0.009 * dirt
save("paint_c", np.dstack([tone, tone - 0.001 * dirt, tone - 0.004 * dirt]))

# Galvanising: spangle cells.
g = np.random.default_rng(17)
M, cells = 512, 420
pts, val = g.uniform(0, M, (cells, 2)), g.uniform(0, 1, cells)
yy, xx = np.mgrid[0:M, 0:M]
best, idx = np.full((M, M), 1e9), np.zeros((M, M), int)
for i, (px, py) in enumerate(pts):
    dx, dy = np.abs(xx - px), np.abs(yy - py)
    d = np.minimum(dx, M - dx) ** 2 + np.minimum(dy, M - dy) ** 2
    m = d < best
    best[m], idx[m] = d[m], i
sp = val[idx]
save("galv_c", 0.88 + 0.055 * sp + 0.02 * noise(M, M, 8, 8, 1, 18))
save("galv_r", 0.74 + 0.12 * sp + 0.03 * noise(M, M, 100, 100, 0.7, 19))

# Concrete: cement paste, blow holes, formwork stains.
paste = noise(N, N, 9, 9, 1.1, 20)
sand = noise(N, N, 300, 300, 0.6, 21)
pores = np.clip(noise(N, N, 75, 75, 1.8, 22) - 2.3, 0, 1)
save("concrete_n", normal(sand * 0.25 + paste * 0.3 - pores * 5, 0.10), 90)
base = 0.82 + 0.018 * paste + 0.022 * sand - 0.32 * pores
save("concrete_c", np.dstack([base, base * 0.985, base * 0.955]))
save("concrete_r", 0.90 + 0.03 * sand + 0.03 * paste)
print("TEXTURES ok")
