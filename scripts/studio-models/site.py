"""Field-erected storage tank: seven shell courses, cone roof on rafters, helical stair, ring-beam foundation.

Proportions follow the suite's Site Tank defaults (about 675 m3, H/D 1.15, 1500 courses, 15 degree cone,
central drum with main rafters, curb channel, anchor chairs). Tank axis = Z, grade at z = 0.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403

reset()
A = Assembly("site", "Site Tank", "Field-erected storage tank: seven shell courses, supported cone roof, helical stair and concrete ring beam.")
R, N, C = 4.55, 7, 1.5
THK = [0.012, 0.011, 0.010, 0.008, 0.008, 0.006, 0.006]
BASE = 0.55                        # top of the foundation
SHELL0 = BASE + 0.012              # courses stand on the annular plate
H = N * C
TOPZ = SHELL0 + H
CONE = math.radians(15)
VIEW = math.radians(-126)
SEG = 192


def d_of(a):
    return Vector((math.cos(a), math.sin(a), 0))


def at(a, z, r=0.0):
    return frame(d_of(a) * r + Z * z, d_of(a), Z)


def sf(a, z):
    return Matrix.Translation((0, 0, z)) @ Matrix.Rotation(a, 4, "Z")


def merge(obs):
    flat = []
    for o in obs:
        flat += o if isinstance(o, list) else [o]
    return flat


A.group("roof", "Roof")
A.group("structure", "Roof structure")
A.group("shellg", "Shell courses")
A.group("access", "Stair and handrails")
A.group("nozzles", "Nozzles and manholes")
A.group("base", "Bottom and foundation")
A.stage(0.0, "Erected", "The finished tank on its foundation.")
A.stage(0.18, "Access and fittings", "Stair, nozzles and anchor chairs move clear of the shell.")
A.stage(0.42, "Roof plates", "Roof plates lift off with their handrail and fittings and open the view to the framing.")
A.stage(0.6, "Roof structure", "Rafters, central drum and curb rise off the top course.")
A.stage(1.0, "Courses and bottom", "Shell courses separate at their girth welds; annular and bottom plates lift off the ring beam.")

STEP = 0.42
COURSE = lambda k: (Z, 1.25 + STEP * k, 0.6, 1.0)
RISE = COURSE(N - 1)
FRAME_UP = (Z, 1.3, 0.42, 0.6)
ROOF_UP = (Z, 2.1, 0.18, 0.42)

# ------------------------------------------------------------------ openings
MH_A, MH_Z = VIEW - 0.42, 0.78
IN_A, IN_Z = VIEW + 0.42, 0.62
OUT_A, OUT_Z = VIEW + 0.80, 0.50
OVER_A = VIEW + 0.62
first = [(MH_A, MH_Z, 0.300), (IN_A, IN_Z, 0.104), (OUT_A, OUT_Z, 0.131)]

# ------------------------------------------------------------------ shell courses
PLATES = 5
for k in range(N):
    t, z = THK[k], SHELL0 + k * C
    ob = tube(R, R + t, z, z + C, "tank_paint", SEG, edge=0.0004, cylinder=False)
    # inside of the plate is primed, not finished
    ob.data.materials.append(mat("tank_primer"))
    ob.data.attributes  # keep reference alive
    ops = first if k == 0 else [(OVER_A, H - 0.32 - k * C, 0.081)] if k == N - 1 else []
    if ops:
        cut(ob, [rod(r, R - 0.3, R + 0.3, "cut", 48, at(a, SHELL0 + k * C + zz), edge=0) for a, zz, r in ops])
    finish(ob, ((0, 0, 0), Z))
    for p in ob.data.polygons:
        c = Vector((p.center.x, p.center.y, 0))
        p.material_index = 1 if p.normal.dot(c.normalized()) < -0.9 else 0
    obs = [ob]
    off = (k % 3) * TAU / PLATES / 3 + 0.35
    for i in range(PLATES):
        obs.append(seam_weld(R + t, z + 0.01, z + C - 0.01, off + i * TAU / PLATES, 0.018, 0.0028))
    if k:
        obs.append(ring_weld(R + t, z, 0.020, 0.0032, SEG))
    for o in obs[1:]:
        o.data.materials[0] = mat("tank_weld")
    A.part(f"course_{k + 1}", f"Shell course {k + 1}" + (" (bottom)" if k == 0 else " (top)" if k == N - 1 else ""), "shellg", obs,
           "Five rolled plates butt welded into a ring. Vertical seams are staggered from the courses above and below; lower courses are thicker because the liquid load grows with depth.",
           COURSE(k), joint="welded")

# ------------------------------------------------------------------ bottom and foundation
fnd = revolve([(0, R - 0.55), (BASE - 0.02, R - 0.55), (BASE - 0.02, R + 0.42), (BASE - 0.045, R + 0.45), (0, R + 0.45)], "concrete", 144, edge=[0, 0.01, 0.004, 0.02, 0])
A.part("foundation", "Ring beam", "base", fnd, "Reinforced concrete ring under the shell. It carries the wall load and the anchor bolts.")
A.part("pad", "Tank pad", "base", revolve([(0, 0), (BASE - 0.02, 0), (BASE - 0.02, R - 0.552), (0, R - 0.552)], "bitumen", 96), "Compacted fill with a bitumen-sand cushion that supports the bottom plates.")
ann = [ring(R + 0.10, R - 0.62, 0.012, "tank_primer", bevel=0.001, seg=SEG, m=Matrix.Translation((0, 0, BASE)))]
for i in range(8):
    a = TAU * i / 8 + 0.2
    w = sweep([d_of(a) * (R - 0.60) + Z * (BASE + 0.012), d_of(a) * (R + 0.09) + Z * (BASE + 0.012)], "tank_weld", butt_section(0.02, 0.003), False, [(d_of(a + math.pi / 2), Z)] * 2)
    ann.append(w)
ann += [bake(flat_fillet(R + THK[0], BASE + 0.012, 0.012, SEG)), ring_weld_in := sweep([d_of(TAU * i / SEG) * R + Z * (BASE + 0.012) for i in range(SEG)], "tank_weld", [(0.012, -0.002), (0.012, 0.002), (0.002, 0.012), (-0.002, 0.012), (-0.002, -0.002)], True, [(-d_of(TAU * i / SEG), Z) for i in range(SEG)])]
ann[-2].data.materials[0] = mat("tank_weld")
A.part("annular", "Annular plates", "base", ann, "Thicker ring of butt-welded plates directly under the shell, where bending is highest.", (Z, 0.32, 0.6, 1.0), joint="welded")

rb, wdt, bot = R - 0.60, 1.6, []
rows = [(-rb + i * (wdt - 0.03)) for i in range(int(2 * rb / (wdt - 0.03)) + 1)]
for i, y0 in enumerate(rows):
    y1 = min(y0 + wdt, rb)
    if y1 - y0 < 0.05:
        continue
    split = 0.0 if i % 2 else 1.3
    for lo, hi in ((-rb, split + 0.02), (split - 0.02, rb)):
        poly = []
        for y in [y0 + (y1 - y0) * j / 14 for j in range(15)]:
            poly.append((min(hi, math.sqrt(max(0, rb * rb - y * y))), y))
        for y in [y1 + (y0 - y1) * j / 14 for j in range(15)]:
            poly.append((max(lo, -math.sqrt(max(0, rb * rb - y * y))), y))
        clean = [p for j, p in enumerate(poly) if math.dist(p, poly[j - 1]) > 0.004]
        if len(clean) > 2:
            bot.append(plate(clean, 0.008, "tank_primer", bevel=0.001, m=Matrix.Translation((0, 0, BASE + 0.0125 + 0.0045 * (i % 2) + (0.0012 if lo > -rb else 0)))))
A.part("bottom", "Bottom plates", "base", bot, "Rectangular and sketch plates lap welded over the pad.", (Z, 0.75, 0.6, 1.0), joint="welded")

chairs, chair_pos = [], [VIEW + 0.13 + TAU * i / 12 for i in range(12)]
for a in chair_pos:
    m = at(a, 0)
    d, s = d_of(a), d_of(a + math.pi / 2)
    r0 = R + THK[0]
    top = SHELL0 + 0.30
    chairs.append(plate(rect(0.13, 0.20, 0.01), 0.022, "tank_paint", [circle(0.017, 20, 0.012, 0)], 0.002, frame(d * (r0 + 0.064) + Z * top, Z, d)))
    for e in (-1, 1):
        gm = Matrix((d, Z, d.cross(Z))).transposed().to_4x4()
        gm.translation = d * (r0 - 0.001) + s * e * 0.075 + Z * SHELL0
        chairs.append(plate([(0, 0), (0.08, 0), (0.125, 0.30), (0, 0.30)], 0.012, "tank_paint", bevel=0.0015, m=gm @ Matrix.Translation((0, 0, -0.006))))
    p = Matrix.Translation(d * (r0 + 0.076))
    chairs += [rod(0.015, BASE - 0.1, top + 0.10, "galv", 16, p), nut(0.030, p @ Matrix.Translation((0, 0, top + 0.022)), "galv"), nut(0.030, p @ Matrix.Translation((0, 0, top + 0.052)), "galv")]
A.part("anchor_chairs", "Anchor chairs", "base", chairs, "Brackets that hold the empty tank down against wind and seismic uplift.", follows="course_1", joint="welded")

# ------------------------------------------------------------------ roof framing
EAVE = TOPZ + 0.02
RD = 0.55
def roof_z(r):
    return EAVE + (R + 0.075 - r) * math.tan(CONE)
curb = revolve([(TOPZ - 0.075, R + THK[-1]), (TOPZ + 0.0, R + THK[-1]), (TOPZ + 0.0, R - 0.002), (TOPZ + 0.010, R - 0.002), (TOPZ + 0.010, R + THK[-1] + 0.075), (TOPZ - 0.0, R + THK[-1] + 0.075), (TOPZ - 0.004, R + THK[-1] + 0.010), (TOPZ - 0.075, R + THK[-1] + 0.010)], "tank_paint", SEG, edge=0.001)
A.part("curb", "Curb angle", "structure", curb, "Rolled angle that stiffens the top edge and receives the roof plates.", FRAME_UP, f"course_{N}", "welded")
drum = [tube(RD - 0.012, RD, roof_z(RD) - 0.38, roof_z(RD) - 0.03, "tank_primer", 72), ring(RD + 0.05, RD - 0.10, 0.012, "tank_primer", m=Matrix.Translation((0, 0, roof_z(RD) - 0.392)), seg=72), ring(RD + 0.03, RD - 0.10, 0.012, "tank_primer", m=Matrix.Translation((0, 0, roof_z(RD) - 0.035)), seg=72)]
A.part("drum", "Central drum", "structure", drum, "Compression ring at the apex. All main rafters meet here.", follows="curb", joint="welded")
RAFT = 20
h, b, tw = 0.15, 0.075, 0.007
sec = [(0, 0), (b, 0), (b, tw), (tw, tw + 0.003), (tw, h - tw - 0.003), (b, h - tw), (b, h), (0, h)]
rafter_len = (R - 0.03 - RD) / math.cos(CONE)
proto = sweep([Vector((0, 0, 0)), Vector((rafter_len, 0, 0))], "tank_primer", [(x, y - h) for x, y in sec], False, [(Y, Z)] * 2)
def rafter_m(a):
    # local X runs down the slope from the drum to the shell, top flange just under the plates
    x = (d_of(a) * math.cos(CONE) - Z * math.sin(CONE)).normalized()
    y = Z.cross(d_of(a)).normalized()
    m = Matrix((x, y, x.cross(y))).transposed().to_4x4()
    m.translation = d_of(a) * RD + Z * (roof_z(RD) - 0.022) - y * b / 2
    return m
A.part("rafters", "Main rafters", "structure", proto, "Channel sections from the drum to the shell. They carry the roof plates and any live load.", follows="curb", joint="bolted", instances=[rafter_m(TAU * i / RAFT) for i in range(RAFT)], unit="Rafter")
purlins = []
for r in (1.75, 3.05):
    for i in range(RAFT):
        a0, a1 = TAU * i / RAFT + 0.05 / r, TAU * (i + 1) / RAFT - 0.05 / r
        p = [d_of(a) * r + Z * (roof_z(r) - 0.075) for a in (a0, a1)]
        purlins.append(sweep(p, "tank_primer", [(0, 0), (0.05, 0), (0.05, 0.006), (0.006, 0.006), (0.006, 0.05), (0, 0.05)], False))
A.part("purlins", "Tie angles", "structure", purlins, "Angles between the rafters that stop them from twisting.", follows="curb", joint="bolted")

# ------------------------------------------------------------------ roof plates
SECT, t_roof, sub = 10, 0.006, 8
mid_open = VIEW + 0.25
RMH_A, RMH_R = VIEW + 0.55, 2.95
def sector(i, a0, a1, r0, r1, lift=0.0):
    """Conical plate; its own closed solid, lapped over the neighbour."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("uv")
    nr = 6
    def grid(h):
        return [[bm.verts.new(d_of(a0 + (a1 - a0) * j / sub) * (r0 + (r1 - r0) * k / nr) + Z * (roof_z(r0 + (r1 - r0) * k / nr) + h + lift)) for j in range(sub + 1)] for k in range(nr + 1)]
    lo, hi = grid(0), grid(t_roof)
    def quad(vs):
        f = bm.faces.new(vs)
        for l in f.loops:
            c = l.vert.co
            l[uv].uv = (math.hypot(c.x, c.y), math.atan2(c.y, c.x) * r1)
        return f
    for k in range(nr):
        for j in range(sub):
            f = quad((lo[k][j], lo[k][j + 1], lo[k + 1][j + 1], lo[k + 1][j])); f.material_index = 1
            quad((hi[k][j], hi[k + 1][j], hi[k + 1][j + 1], hi[k][j + 1]))
    for k in range(nr):
        quad((lo[k][0], lo[k + 1][0], hi[k + 1][0], hi[k][0])), quad((lo[k][sub], hi[k][sub], hi[k + 1][sub], lo[k + 1][sub]))
    for j in range(sub):
        quad((lo[0][j], hi[0][j], hi[0][j + 1], lo[0][j + 1])), quad((lo[nr][j], lo[nr][j + 1], hi[nr][j + 1], hi[nr][j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("sector")
    bm.to_mesh(me), bm.free()
    ob = bpy.data.objects.new("sector", me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat("tank_paint")), me.materials.append(mat("tank_primer"))
    return finish(ob)
groups = {"roof_a": [], "roof_b": []}
for i in range(SECT):
    a0 = VIEW + TAU * i / SECT - 0.12
    a1 = a0 + TAU / SECT + 0.012
    ob = [sector(i, a0, a1, 0.42, R + 0.10, 0.0035 * (i % 2))]
    slope = lambda r, a: d_of(a) * r + Z * (roof_z(r) + t_roof + 0.0035)
    n = lambda a: (Z * math.cos(CONE) + d_of(a) * math.sin(CONE))
    ob.append(sweep([slope(0.44, a0), slope(R + 0.09, a0)], "tank_weld", butt_section(0.022, 0.005), False, [(d_of(a0 + math.pi / 2), n(a0))] * 2))
    groups["roof_a" if i in (0, 1, 2) else "roof_b"] += ob
TEXT = "Pie-shaped plates lap welded to each other and to the curb. The weak roof-to-shell weld is a deliberate safety feature of cone-roof tanks."
A.part("roof_a", "Roof plates, front", "roof", groups["roof_a"], TEXT, ROOF_UP, "curb", "welded")
A.part("roof_b", "Roof plates, rear", "roof", groups["roof_b"], TEXT, ROOF_UP, "curb", "welded")
cap = [revolve([(roof_z(0.46) + 0.010, 0), (roof_z(0.46) + 0.010 + 0.46 * math.tan(CONE), 0), (roof_z(0.46) + 0.016 + 0.46 * math.tan(CONE), 0), (roof_z(0.46) + 0.016, 0.47), (roof_z(0.46) + 0.010, 0.47)], "tank_paint", 72)]
vz = roof_z(0) - 0.03
cap += [tube(0.10, 0.108, vz, vz + 0.42, "tank_paint", 40), flat_fillet(0.108, vz + 0.045, 0.012, 48), ring(0.17, 0.10, 0.012, "tank_paint", (8, 0.29, 0.016), Matrix.Translation((0, 0, vz + 0.41))),
        revolve([(vz + 0.52, 0), (vz + 0.66, 0), (vz + 0.655, 0.06), (vz + 0.61, 0.22), (vz + 0.53, 0.29), (vz + 0.52, 0.29), (vz + 0.60, 0.21)], "galv", 56)]
cap += [box(0.02, 0.005, 0.18, "galv", Matrix.Translation(d_of(TAU * i / 4) * 0.14 + Z * (vz + 0.42)), 0.001) for i in range(4)]
A.part("vent", "Centre vent", "roof", cap, "Free vent with a weather cowl. It lets air in and out as the level changes.", (Z, 0.35, 0.18, 0.42), "roof_b", "welded")


def on_roof(a, r):
    return Matrix.Translation(d_of(a) * r + Z * roof_z(r))
def roof_neck(rad, a, r, height, flange_od, cover=True, bolts=16):
    m = on_roof(a, r)
    drop = rad * math.tan(CONE) + 0.03
    obs = [tube(rad - 0.008, rad, -drop, height, "tank_paint", 56, m), ring(flange_od / 2, rad - 0.008, 0.014, "tank_paint", (bolts, (flange_od / 2 + rad) , 0.018), m @ Matrix.Translation((0, 0, height)))]
    pts = [Vector((rad * math.cos(TAU * i / 56), rad * math.sin(TAU * i / 56), 0)) for i in range(56)]
    pts = [p + Z * (roof_z((d_of(a) * r + p).length) - roof_z(r) + t_roof + 0.004) for p in pts]
    obs.append(sweep(pts, "tank_weld", [(0.012, -0.004), (0.012, 0.001), (0.002, 0.012), (-0.003, 0.012), (-0.003, -0.004)], True, [(Vector((p.x, p.y, 0)).normalized(), Z) for p in pts], m=m))
    if cover:
        obs.append(ring(flange_od / 2, 0, 0.012, "tank_paint", m=m @ Matrix.Translation((0, 0, height + 0.017))))
        for x, y in bolt_circle(flange_od / 2 + rad, bolts):
            obs += [rod(0.007, height - 0.012, height + 0.045, "galv", 10, m @ Matrix.Translation((x, y, 0))), nut(0.014, m @ Matrix.Translation((x, y, height + 0.029)), "galv")]
    return obs
rm = roof_neck(0.30, RMH_A, RMH_R, 0.22, 0.76, bolts=20)
hd = on_roof(RMH_A, RMH_R)
rm.append(pipe([hd @ Vector(p) for p in ((-0.09, 0, 0.245), (-0.09, 0, 0.29), (-0.075, 0, 0.305), (0.075, 0, 0.305), (0.09, 0, 0.29), (0.09, 0, 0.245))], 0.008, "galv", 10, up=Y))
A.part("roof_manhole", "Roof manhole", "roof", rm, "Covered access through the roof for inspection and ventilation during entry.", (Z, 0.3, 0.18, 0.42), "roof_a", "bolted")
gz = roof_neck(0.084, VIEW + 1.02, 3.35, 0.25, 0.28, True, 8)
goose = on_roof(VIEW - 0.95, 2.4)
gz += roof_neck(0.084, VIEW - 0.95, 2.4, 0.2, 0.26, False, 8)
arc = [Vector((0, 0, 0.21)), Vector((0, 0, 0.40))] + [Vector((0.16 - 0.16 * math.cos(t), 0, 0.40 + 0.16 * math.sin(t))) for t in [math.pi * i / 14 for i in range(1, 15)]] + [Vector((0.32, 0, 0.33))]
gz.append(pipe([goose @ p for p in arc], 0.07, "tank_paint", 32, up=Y))
A.part("roof_fittings", "Gauge hatch and gooseneck", "roof", gz, "Hand gauging connection and an emergency vent bent downwards against rain.", (Z, 0.3, 0.18, 0.42), "roof_b", "bolted")

# ------------------------------------------------------------------ handrail round the eave
GATE = VIEW + 0.02                 # stair arrives here
rail, r_h = [], R + 0.02
gap = 0.115
a0, a1 = GATE + gap, GATE + TAU - gap
npost = 30
for i in range(npost + 1):
    a = a0 + (a1 - a0) * i / npost
    foot = roof_z(r_h) + t_roof
    rail += [pipe([d_of(a) * r_h + Z * foot, d_of(a) * r_h + Z * (foot + 1.07)], 0.019, "galv", 12), box(0.09, 0.07, 0.008, "galv", frame(d_of(a) * r_h + Z * foot, Z, d_of(a)))]
def hoop(z, r, rad, s0=a0, s1=a1, n=150):
    return pipe([d_of(s0 + (s1 - s0) * i / n) * r + Z * z for i in range(n + 1)], rad, "galv", 12)
foot = roof_z(r_h) + t_roof
rail += [hoop(foot + 1.07, r_h, 0.021), hoop(foot + 0.56, r_h, 0.017)]
rail.append(sweep([d_of(a0 + (a1 - a0) * i / 150) * r_h + Z * (foot + 0.02) for i in range(151)], "galv", [(-0.022, 0), (-0.017, 0), (-0.017, 0.10), (-0.022, 0.10)], False))
A.part("roof_rail", "Roof handrail", "access", rail, "Top rail, knee rail and toe plate round the working edge of the roof.", follows="roof_b", joint="bolted")

# ------------------------------------------------------------------ helical stair
W, R1 = 0.75, R + 0.20
R2, RM = R1 + W, R1 + W / 2
RISE_H = TOPZ + 0.02 - 0.0
steps = 48
sweep_ang = 1.95
top_a = GATE + 0.02
stair = []
ang = lambda i: top_a + sweep_ang * (1 - i / steps)     # climbs towards the gate
zed = lambda i: RISE_H * i / steps
SD = d_of(top_a + sweep_ang * 0.42)
STAIR = (SD, 2.3, 0.0, 0.18)
for r in (R1, R2):
    pts = [d_of(ang(i / 3)) * r + Z * (zed(i / 3) + 0.0) for i in range(3, steps * 3 + 1)]
    stair.append(sweep(pts, "galv", [(-0.005, -0.13), (0.005, -0.13), (0.005, 0.10), (-0.005, 0.10)], False))
stair.append(box(0.9, 0.35, 0.012, "galv", frame(d_of(ang(0.6)) * RM + Z * 0.0, Z, d_of(ang(0.6)))))
A.part("stair", "Helical stair", "access", stair, "Stringers rolled to the tank radius, carried on brackets welded to the shell.", STAIR, joint="bolted")

def tread():
    w, dp = W - 0.012, 0.25
    obs = [box(w, 0.005, 0.032, "galv", Matrix.Translation((0, y, -0.032)), 0) for y in (-dp / 2, dp / 2 - 0.005)]
    obs += [box(0.005, dp, 0.032, "galv", Matrix.Translation((x, 0, -0.032)), 0) for x in (-w / 2, w / 2)]
    for i in range(1, 9):
        obs.append(box(w, 0.004, 0.028, "galv", Matrix.Translation((0, -dp / 2 + dp * i / 9, -0.030)), 0))
    for i in range(1, 8):
        obs.append(box(0.004, dp, 0.008, "galv", Matrix.Translation((-w / 2 + w * i / 8, 0, -0.010)), 0))
    obs.append(box(w, 0.030, 0.005, "galv", Matrix.Translation((0, dp / 2 - 0.012, 0)), 0))
    return join(obs, "tread")
tm = []
for i in range(1, steps + 1):
    a = ang(i)
    # climbing direction is towards smaller bearings
    x, y = d_of(a), -d_of(a + math.pi / 2)
    m = Matrix((x, y, x.cross(y))).transposed().to_4x4()
    if m.determinant() < 0 or m.col[2].z < 0:
        m = Matrix((-x, y, (-x).cross(y))).transposed().to_4x4()
    m.translation = d_of(a) * RM + Z * zed(i)
    tm.append(m)
A.part("treads", "Stair treads", "access", tread(), "Open grating treads with a solid nosing.", follows="stair", joint="bolted", instances=tm, unit="Tread")

hr = []
for r, inner in ((R2 - 0.0, False), (R1, True)):
    if inner:
        continue
    for i in range(1, steps + 1, 3):
        p = d_of(ang(i)) * r + Z * (zed(i) + 0.05)
        hr.append(pipe([p, p + Z * 0.95], 0.019, "galv", 12))
    for up, rad in ((1.0, 0.021), (0.55, 0.017)):
        hr.append(pipe([d_of(ang(i / 3)) * r + Z * (zed(i / 3) + up) for i in range(3, steps * 3 + 1)], rad, "galv", 12))
A.part("stair_rail", "Stair handrail", "access", hr, "Continuous outer handrail with a knee rail.", follows="stair", joint="bolted")

br = []
for i in range(4, steps - 1, 6):
    a, z = ang(i), zed(i) - 0.10
    course_t = THK[min(N - 1, max(0, int((z - SHELL0) / C)))]
    br.append(sweep([d_of(a) * (R + course_t) + Z * z, d_of(a) * (R2 - 0.006) + Z * z], "galv", [(-0.03, 0), (0.03, 0), (0.03, -0.006), (-0.024, -0.006), (-0.024, -0.06), (-0.03, -0.06)], False))
    br.append(sweep([d_of(a) * (R + course_t) + Z * (z - 0.62), d_of(a) * (R2 - 0.18) + Z * (z - 0.02)], "galv", [(-0.025, 0), (0.025, 0), (0.025, -0.006), (-0.019, -0.006), (-0.019, -0.05), (-0.025, -0.05)], False))
A.part("stair_brackets", "Stair brackets", "access", br, "Triangular angle brackets that hang the stair from the shell.", follows="stair", joint="welded")

# landing between stair and roof
land = []
la0, la1 = top_a - 0.21, top_a + 0.015
pts = [d_of(la0 + (la1 - la0) * i / 8) * (R + 0.10) for i in range(9)] + [d_of(la1 + (la0 - la1) * i / 8) * R2 for i in range(9)]
zl = RISE_H + 0.005
land.append(plate([(p.x, p.y) for p in pts], 0.006, "galv", m=Matrix.Translation((0, 0, zl))))
for r in (R + 0.10, R2):
    land.append(sweep([d_of(la0 + (la1 - la0) * i / 8) * r + Z * zl for i in range(9)], "galv", [(-0.004, -0.12), (0.004, -0.12), (0.004, 0.10 if r > R1 else 0.0), (-0.004, 0.10 if r > R1 else 0.0)], False))
land.append(sweep([d_of(la0) * (R + 0.10) + Z * zl, d_of(la0) * R2 + Z * zl], "galv", [(-0.004, -0.12), (0.004, -0.12), (0.004, 0.10), (-0.004, 0.10)], False))
corner = [d_of(la1 + (la0 - la1) * i / 8) * R2 for i in range(9)] + [d_of(la0) * (R2 + (R + 0.12 - R2) * i / 3) for i in range(1, 4)]
for up, rad in ((1.07, 0.021), (0.56, 0.017)):
    land.append(pipe([p + Z * (zl + up) for p in corner], rad, "galv", 12))
for i in (0, 4, 8, 11):
    land.append(pipe([corner[i] + Z * zl, corner[i] + Z * (zl + 1.07)], 0.019, "galv", 12))
for a in (la0 + 0.03, la1 - 0.03):
    land.append(sweep([d_of(a) * (R + THK[-1]) + Z * (zl - 0.75), d_of(a) * (R2 - 0.1) + Z * (zl - 0.03)], "galv", [(-0.025, 0), (0.025, 0), (0.025, -0.006), (-0.019, -0.006), (-0.019, -0.05), (-0.025, -0.05)], False))
A.part("landing", "Top landing", "access", land, "Platform where the stair meets the roof.", follows="stair", joint="bolted")

# ------------------------------------------------------------------ shell nozzles
def shell_nozzle(pid, label, nb, a, z, k, out, text, extra=None, dist=0.75):
    ro = FLANGES[nb][0] / 2
    m = at(a, SHELL0 + z)
    rs = R + THK[k]
    obs = [bake(o, m) for o in nozzle(nb, math.sqrt(R * R - ro * ro) - 0.03, rs + out, "tank_paint", 0.009, "tank_paint")]
    padr = ro * 1.95
    obs += wrapped(rs, THK[k], lambda t: min(padr, (z - 0.05) / max(1e-3, -math.sin(t))) if math.sin(t) < 0 else padr, lambda t: ro + 0.001, "tank_paint", sf(a, SHELL0 + z), 88, 6, 0.010)
    obs.append(fillet_weld(rs + THK[k], ro, 0.011, 88, sf(a, SHELL0 + z)))
    for o in obs:
        for i, mt in enumerate(o.data.materials):
            if mt.name == "weld":
                o.data.materials[i] = mat("tank_weld")
    if extra:
        obs += extra(m, rs + out)
    A.part(pid, label, "nozzles", obs, text, (d_of(a), dist, 0.0, 0.18), f"course_{k + 1}", "welded")


def covered(m, face):
    _, fod, ft, pcd, n, hole, _ = FLANGES[600]
    c = m @ Matrix.Translation((0, 0, face))
    obs = [bake(gasket(600), c)] + [bake(o, c @ Matrix.Translation((0, 0, 0.0035))) for o in blind(600, "tank_paint")]
    grip = 0.0035 + ft + 0.0016
    for x, y in bolt_circle(pcd, n):
        q = c @ Matrix.Translation((x, y, 0))
        obs += [stud(0.030, -ft - 0.035, grip + 0.036, 0.034, q, "galv"), nut(0.030, q @ Matrix.Translation((0, 0, grip)), "galv"), nut(0.030, q @ Matrix.Translation((0, 0, -ft - 0.0016 - 0.0285)), "galv")]
    for s in (-1, 1):
        obs.append(pipe([c @ Vector(p) for p in ((0.07, s * 0.16, grip), (0.07, s * 0.16, grip + 0.05), (0.055, s * 0.16, grip + 0.062), (-0.055, s * 0.16, grip + 0.062), (-0.07, s * 0.16, grip + 0.05), (-0.07, s * 0.16, grip))], 0.009, "galv", 12))
    # davit
    side = (m.to_3x3() @ Y).normalized()
    out_d = (m.to_3x3() @ Z).normalized()
    foot_p = (c @ Vector((0, 0, -0.02))) + side * (fod / 2 + 0.05)
    tip = c @ Vector((0, 0, grip + 0.06))
    tip.z = foot_p.z + 0.52
    bend = foot_p + Z * 0.46
    obs += [pipe([foot_p - Z * 0.12, foot_p + Z * 0.2, bend, bend + Z * 0.045 + (tip - bend).normalized() * 0.03, tip], 0.022, "tank_paint", 20, up=out_d), rod(0.010, -0.44, 0.05, "galv", 14, Matrix.Translation(tip)), nut(0.020, Matrix.Translation(tip + Z * 0.022), "galv")]
    for z in (-0.10, 0.04):
        obs += [tube(0.024, 0.033, z, z + 0.06, "tank_paint", 28, Matrix.Translation(foot_p)), box(0.06, 0.02, 0.04, "tank_paint", frame(foot_p + Z * (z + 0.03) - side * 0.055, Z, side) @ Matrix.Translation((0, 0, -0.02)))]
    return obs


shell_nozzle("shell_manhole", "Shell manhole", 600, MH_A, MH_Z, 0, 0.26, "Bolted access into the empty tank, with a cover on a davit and a reinforcement pad.", covered, 0.95)
shell_nozzle("nozzle_in", "Inlet nozzle", 200, IN_A, IN_Z, 0, 0.24, "Filling connection in the bottom course.")
shell_nozzle("nozzle_out", "Outlet nozzle", 250, OUT_A, OUT_Z, 0, 0.24, "Suction connection close to the bottom.")
shell_nozzle("nozzle_overflow", "Overflow nozzle", 150, OVER_A, H - 0.32 - (N - 1) * C + (N - 1) * C, N - 1, 0.22, "Limits the highest liquid level below the roof.")

npm = at(MH_A + 0.18, SHELL0 + 1.12, R + THK[0] + 0.05) @ Matrix.Rotation(math.pi / 2, 4, "Z")
if (npm.to_3x3() @ Y).z < 0:
    npm = npm @ Matrix.Rotation(math.pi, 4, "Z")
np = [box(0.014, 0.18, 0.055, "tank_paint", npm @ Matrix.Translation((s * 0.17, 0, -0.053)), 0.001) for s in (-1, 1)]
np += text_plate([("MEGA", 0.062, 0.062), ("FIELD ERECTED STORAGE TANK", 0.019, 0.010), ("REFERENCE MODEL", 0.019, -0.026), ("NOT FOR CONSTRUCTION", 0.016, -0.060)], 0.40, 0.21, npm)
A.part("nameplate", "Nameplate", "nozzles", np, "Etched plate on a stand-off bracket. The studio model carries no ratings.", follows="course_1", joint="fixed")

args = sys.argv[sys.argv.index("--") + 1:]
A.export(args[0], args[1])
