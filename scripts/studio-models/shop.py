"""Shop-built vertical vessel: torispherical heads, two shell courses, pipe legs, manway with davit.

Proportions follow the suite's Shop Tank defaults (1250 course height, leg supports, H/D around 1.5).
Vessel axis = Z, floor at z = 0.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403

reset()
A = Assembly("shop", "Shop Tank", "Vertical shop-built vessel: two shell courses between dished heads, standing on four pipe legs.")
R, T, C = 0.75, 0.008, 1.25
Z0 = 0.78                          # bottom tangent line
Z1, Z2 = Z0 + C, Z0 + 2 * C
VIEW = math.radians(-126)          # bearing that faces the default camera


def at(angle, z, r=0.0):
    """Local Z radially outwards at a bearing in plan; local X up."""
    d = Vector((math.cos(angle), math.sin(angle), 0))
    return frame(d * r + Z * z, d, Z)


def sf(angle, z):
    """Frame for wrapped()/fillet_weld(): local X radial, local Z up."""
    return Matrix.Translation((0, 0, z)) @ Matrix.Rotation(angle, 4, "Z")


def hole(angle, z, r):
    return rod(r, R - 0.2, R + 0.2, "cut", 48, at(angle, z), edge=0)


A.group("heads", "Heads")
A.group("shellg", "Shell")
A.group("manway", "Manway")
A.group("nozzles", "Nozzles")
A.group("internals", "Internals")
A.group("supports", "Supports and handling")
A.stage(0.0, "Assembled", "The finished vessel on its legs.")
A.stage(0.3, "Manway opened", "Nuts, blind cover and gasket come away. This is the bolted access for inspection.")
A.stage(0.48, "Nozzles and legs", "Welded attachments move out along their own axes.")
A.stage(1.0, "Shell and heads", "Courses and top head lift apart at their circumferential welds, in reverse fabrication order.")

LIFT1 = (Z, 0.62, 0.48, 1.0)
LIFT2 = (Z, 0.55, 0.48, 1.0)
LIFT3 = (Z, 0.75, 0.48, 1.0)

# ------------------------------------------------------------------ shell courses
MW_A, MW_Z = VIEW + 0.30, Z0 + 0.66
LG_A = VIEW - 0.62
IN_A = VIEW + 1.75
openings1 = [(MW_A, MW_Z, 0.249), (LG_A, Z0 + 0.22, 0.026), (VIEW + 2.4, Z0 + 0.2, 0.026)]
openings2 = [(LG_A, Z1 + 0.95, 0.026), (IN_A, Z1 + 0.78, 0.052)]
SEAM1, SEAM2 = VIEW + 1.05, VIEW - 1.2


def course(z, ops, seam):
    ob = cut(tube(R, R + T, z, z + C, "ss_shell", 180, edge=0.0004, cylinder=False), [hole(*o) for o in ops])
    finish(ob, ((0, 0, 0), Z))
    return [ob, seam_weld(R + T, z + 0.004, z + C - 0.004, seam, 0.013, 0.0022), seam_weld_in(z, seam)]


def seam_weld_in(z, seam):
    d, t = Vector((math.cos(seam), math.sin(seam), 0)), Vector((-math.sin(seam), math.cos(seam), 0))
    return sweep([d * R + Z * (z + 0.004), d * R + Z * (z + C - 0.004)], "weld", butt_section(0.011, 0.0018), False, [(t, -d)] * 2, "weld")


def girth(z):
    return [ring_weld(R + T, z, 0.013, 0.0022, 180), ring_weld(R, z, 0.011, 0.0018, 180, inside=True)]


A.part("course_1", "Lower shell course", "shellg", course(Z0, openings1, SEAM1) + girth(Z0),
       "Rolled plate closed with one long seam. Carries the manway and the leg attachments.", LIFT1, joint="welded")
A.part("course_2", "Upper shell course", "shellg", course(Z1, openings2, SEAM2) + girth(Z1),
       "Second rolled course. Its long seam is offset from the one below.", LIFT2, "course_1", "welded")

# ------------------------------------------------------------------ heads
SFL = 0.03
def head(up, cutters=()):
    m = Matrix.Translation((0, 0, Z2 + SFL)) if up else Matrix.Translation((0, 0, Z0 - SFL)) @ Matrix.Rotation(math.pi, 4, "X")
    ob = revolve(head_profile(R, T, SFL), "ss_shell", 180, m, spun=True)
    if cutters:
        cut(ob, cutters), finish(ob)
    return ob
_, DEPTH = head_curve(R)
TOP = Z2 + SFL + DEPTH + T          # crown of the top head
BOT = Z0 - SFL - DEPTH - T
CROWN = 2 * R                       # crown radius


def crown_z(r):
    """Height of the outer top surface at radius r, inside the crown."""
    return TOP - (CROWN + T) + math.sqrt((CROWN + T) ** 2 - r * r)


top_nozzles = [("nozzle_inlet", "Inlet nozzle", 80, 0.34, VIEW + 0.95, 0.2, "Feeds the dip pipe, so liquid enters below the surface without splashing."),
               ("nozzle_vent", "Vent nozzle", 50, 0.0, 0.0, 0.2, "Highest point of the vessel. Lets it breathe while filling and emptying."),
               ("nozzle_relief", "Relief connection", 50, 0.36, VIEW - 1.15, 0.17, "Connection for a pressure or vacuum relief device.")]
cutters = [rod(FLANGES[nb][0] / 2 - 0.004, Z2, TOP + 0.2, "cut", 40, Matrix.Translation((r * math.cos(a), r * math.sin(a), 0)), edge=0) for _, _, nb, r, a, _, _ in top_nozzles]
A.part("head_top", "Top dished head", "heads", [head(True, cutters)], "Torispherical head: a shallow crown blended into a tight knuckle and a short straight flange.", LIFT3, "course_2", "welded")
A.part("head_bottom", "Bottom dished head", "heads", [head(False, [rod(0.0405, BOT - 0.2, Z0, "cut", 40, edge=0)])], "Same form as the top head. It drains to the outlet at the centre.", joint="welded")
girth_top = girth(Z2)
A.part("girth_top", "Top head weld", "heads", girth_top, "Circumferential butt weld between the upper course and the top head.", follows="course_2", joint="welded")

for pid, label, nb, r, a, out, text in top_nozzles:
    x, y = r * math.cos(a), r * math.sin(a)
    zs = crown_z(r)
    obs = nozzle(nb, zs - 0.03, zs + out)
    ro = FLANGES[nb][0] / 2
    # bead follows the crown around the neck
    pts, frames = [], []
    for i in range(48):
        t = TAU * i / 48
        px, py = ro * math.cos(t), ro * math.sin(t)
        rr = math.hypot(x + px, y + py)
        n = Vector((x + px, y + py, math.sqrt((CROWN + T) ** 2 - rr * rr))).normalized()
        o = Vector((math.cos(t), math.sin(t), 0))
        pts.append(Vector((px, py, crown_z(rr)))), frames.append(((o - n * o.dot(n)).normalized(), n))
    s = [(0.008, -0.002), (0.0082, 0.001), (0.005, 0.0045), (0.001, 0.008), (-0.002, 0.008), (-0.002, -0.002)]
    obs.append(sweep(pts, "weld", s, True, frames, "fillet"))
    A.part(pid, label, "nozzles", [bake(o, Matrix.Translation((x, y, 0))) for o in obs], text, (Z, 0.22, 0.3, 0.48), "head_top", "welded")

# ------------------------------------------------------------------ side and bottom nozzles
def side(pid, label, nb, a, z, out, text, follows, pad=True):
    ro = FLANGES[nb][0] / 2
    obs = [bake(o, at(a, z)) for o in nozzle(nb, math.sqrt(R * R - ro * ro) - 0.004, R + T + out)]
    base = R + T
    if pad:
        obs += wrapped(R + T, 0.008, lambda t: ro * 1.9, lambda t: ro + 0.001, "ss_plate", sf(a, z), 64, 5, 0.007)
        base += 0.008
    obs.append(fillet_weld(base, ro, 0.008, 56, sf(a, z)))
    d = Vector((math.cos(a), math.sin(a), 0))
    A.part(pid, label, "nozzles", obs, text, (d, 0.22, 0.3, 0.48), follows, "welded")


side("nozzle_level_low", "Lower level connection", 50, LG_A, Z0 + 0.22, 0.15, "Lower tapping for a level gauge.", "course_1")
side("nozzle_level_high", "Upper level connection", 50, LG_A, Z1 + 0.95, 0.15, "Upper tapping for a level gauge, on the same bearing as the lower one.", "course_2")
side("nozzle_overflow", "Overflow nozzle", 100, IN_A, Z1 + 0.78, 0.18, "Limits the highest liquid level.", "course_2")
flip = Matrix.Rotation(math.pi, 4, "X")
bn = [bake(o, flip) for o in nozzle(80, -BOT - 0.03, -BOT + 0.17)]
bn.append(flat_fillet(FLANGES[80][0] / 2, BOT + 0.0008, 0.008, 56, up=-1))
A.part("nozzle_outlet", "Bottom outlet", "nozzles", bn, "Drains the vessel completely. A vortex breaker sits just above it.", (-Z, 0.12, 0.3, 0.48), joint="welded")

# ------------------------------------------------------------------ manway
OD, FOD, FT, PCD, NB, BH, RFD = FLANGES[500]
D = 0.0286
FACE = R + T + 0.23
neck = [bake(tube(OD / 2 - 0.009, OD / 2, math.sqrt(R * R - (OD / 2) ** 2) - 0.006, FACE - 0.004, "ss_plate", 96), at(MW_A, MW_Z)),
        ring(FOD / 2, OD / 2 + 0.0005, FT, "ss_machined", (NB, PCD, BH), at(MW_A, MW_Z, FACE - 0.0016 - FT), 0.002),
        bake(revolve([(FACE - 0.012, OD / 2 - 0.009), (FACE, OD / 2 - 0.009), (FACE, RFD / 2), (FACE - 0.003, RFD / 2), (FACE - 0.012, OD / 2 + 0.004)], "ss_machined", 96), at(MW_A, MW_Z)),
        flat_fillet(OD / 2, FACE - 0.0016 - FT, 0.009, 96, at(MW_A, MW_Z), -1)]
neck += wrapped(R + T, 0.010, lambda t: OD / 2 * 1.42, lambda t: OD / 2 + 0.001, "ss_plate", sf(MW_A, MW_Z), 112, 6, 0.008)
neck.append(fillet_weld(R + T + 0.010, OD / 2, 0.010, 112, sf(MW_A, MW_Z)))
tell = frame(on_cylinder(R + T, 0, OD / 2 * 1.21, 0.0098), X, Z)
neck.append(rod(0.004, 0, 0.0006, "gasket", 14, sf(MW_A, MW_Z) @ tell, edge=0))
mdir = Vector((math.cos(MW_A), math.sin(MW_A), 0))
side_v = Vector((-math.sin(MW_A), math.cos(MW_A), 0))
# davit: socket on the flange edge, post and arm that carries the cover when it swings
post = mdir * (FACE - FT * 0.6) + side_v * (FOD / 2 + 0.045) + Z * MW_Z
sock = [bake(tube(0.0215, 0.030, z, z + 0.07, "ss_pipe", 32), Matrix.Translation(post)) for z in (-0.12, 0.05)]
for z in (-0.085, 0.085):
    sock.append(box(0.055, 0.02, 0.035, "ss_plate", frame(post + Z * z - side_v * 0.052, Z, side_v) @ Matrix.Translation((0, 0, -0.0175)), 0.001))
A.part("manway_neck", "Manway neck", "manway", neck + sock, "Large flanged opening for people and tools, with a reinforcement pad and a tell-tale hole.", (mdir, 0.16, 0.3, 0.48), "course_1", "welded")
A.part("manway_gasket", "Manway gasket", "manway", bake(gasket(500), at(MW_A, MW_Z, FACE)), "Full-circle gasket on the raised face.", (mdir, 0.2, 0.08, 0.3), "manway_neck", "bolted")
FC = FACE + 0.0035
cover = [bake(o, at(MW_A, MW_Z, FC)) for o in blind(500)]
out = FC + FT + 0.0016
ctr = lambda u, v, w: mdir * w + side_v * u + Z * (MW_Z + v)
cover.append(pipe([ctr(-0.09, -0.09, out - 0.004), ctr(-0.09, -0.09, out + 0.045), ctr(-0.075, -0.09, out + 0.06), ctr(0.075, -0.09, out + 0.06), ctr(0.09, -0.09, out + 0.045), ctr(0.09, -0.09, out - 0.004)], 0.008, "ss_pipe", 14))
arm = [post + Z * v for v in (-0.15, 0.1, 0.28)]
arm += [post + Z * (0.28 + 0.09 * math.sin(k)) + (mdir * (out + 0.055 - post.dot(mdir)) - side_v * (FOD / 2 + 0.045)).normalized() * (0.09 * (1 - math.cos(k))) for k in (0.4, 0.8, 1.2, math.pi / 2)]
tip = ctr(0, 0, out + 0.055); tip.z = post.z + 0.37
arm.append(tip)
cover += [pipe(arm, 0.019, "ss_pipe", 24, up=side_v), rod(0.0085, -0.335, 0.045, "fastener", 16, Matrix.Translation(tip)), nut(0.017, Matrix.Translation(tip + Z * 0.019))]
cover.append(lug_eye := plate(rect(0.05, 0.075, 0.008), 0.012, "ss_plate", [circle(0.012, 20, 0, 0.012)], 0.001, frame(ctr(0, 0.02, out + 0.03), side_v, mdir) @ Matrix.Translation((0, 0, -0.006))))
A.part("manway_cover", "Manway cover and davit", "manway", cover, "Blind flange hung from a swinging davit arm, so one person can open it.", (mdir, 0.46, 0.08, 0.3), "manway_neck", "bolted")
grip = FC + FT + 0.0016
base = at(MW_A, MW_Z)
back = FACE - 0.0016 - FT
proto = join([stud(D, back - 0.034, grip + 0.034), nut(D, Matrix.Translation((0, 0, back - 0.95 * D)))], "p")
spots = [base @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(0.5 * i, 4, "Z") for i, (x, y) in enumerate(bolt_circle(PCD, NB))]
A.part("manway_studs", "Manway stud bolts", "manway", proto, "Stay in the neck flange while the cover comes off.", follows="manway_neck", joint="bolted", instances=spots, unit="Stud bolt")
A.part("manway_nuts", "Manway nuts", "manway", nut(D), "Outer nuts that release the cover.", (mdir, 0.09, 0.0, 0.08), "manway_cover", "bolted", [s @ Matrix.Translation((0, 0, grip)) for s in spots], "Nut")

# ------------------------------------------------------------------ internals
ix, iy = 0.34 * math.cos(VIEW + 0.95), 0.34 * math.sin(VIEW + 0.95)
low = Z0 + 0.16
dip = [bake(tube(0.0255, 0.0301, low, crown_z(0.34) + 0.02, "ss_pipe", 32), Matrix.Translation((ix, iy, 0)))]
# weep hole cap ring and a guide bracket back to the shell
d = Vector((ix, iy, 0)).normalized()
for z in (Z0 + 0.5,):
    dip += [tube(0.0315, 0.040, z, z + 0.05, "ss_plate", 32, Matrix.Translation((ix, iy, 0)))]
A.part("dip_pipe", "Dip pipe", "internals", dip, "Carries the inlet flow down below the liquid surface.", follows="head_top", joint="welded", inside=True)
A.part("dip_bracket", "Dip pipe guide", "internals", box(0.05, 0.008, R - 0.34 - 0.038, "ss_plate", frame(Vector((ix, iy, Z0 + 0.525)) + d * 0.039, d, Z)), "Guides the lower end of the dip pipe while leaving it free to expand.", follows="course_1", joint="welded", inside=True)
vb = []
zb = Z0 - SFL - DEPTH + 0.012
for k in (0, 1):
    vb.append(plate(rect(0.26, 0.09, 0.012), 0.006, "ss_plate", m=Matrix.Rotation(k * math.pi / 2, 4, "Z") @ frame((0, -0.003, zb + 0.055), Y, X)))
vb.append(plate(circle(0.13, 48), 0.006, "ss_plate", m=Matrix.Translation((0, 0, zb + 0.1))))
A.part("vortex_breaker", "Vortex breaker", "internals", vb, "Crossed plates over the outlet stop a whirlpool from drawing gas into the drain.", (Z, 0.16, 0.48, 1.0), joint="welded", inside=True)
rungs = []
for i in range(6):
    z = MW_Z - 0.42 + i * 0.28 + 0.0
    if z > Z1 - 0.06:
        break
    a = MW_A + math.pi * 0.62
    c, s_ = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    p0 = c * math.sqrt(R * R - 0.15 ** 2)
    rungs.append(pipe([p0 + s_ * 0.15 + c * 0.003 + Z * z, p0 + s_ * 0.15 - c * 0.13 + Z * z, p0 + s_ * 0.14 - c * 0.142 + Z * z, p0 - s_ * 0.14 - c * 0.142 + Z * z, p0 - s_ * 0.15 - c * 0.13 + Z * z, p0 - s_ * 0.15 + c * 0.003 + Z * z], 0.0095, "ss_pipe", 14))
A.part("rungs", "Internal ladder rungs", "internals", rungs, "Welded rungs reached from the manway.", follows="course_1", joint="welded", inside=True)

# ------------------------------------------------------------------ legs, lugs, nameplate
LEG = 0.057
for k in range(4):
    a = VIEW + math.pi / 4 + 0.12 + k * math.pi / 2
    d, s_ = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    rc = R + T + 0.008 + LEG - 0.002
    zt = Z0 + 0.36
    pad = wrapped(R + T, 0.008, rounded_rect(0.2, 0.44, 0.035), lambda t: 0.0, "ss_plate", sf(a, Z0 + 0.2), 64, 6, 0.006)
    obs = [bake(tube(LEG - 0.006, LEG, 0.016, zt, "ss_pipe", 48), Matrix.Translation(d * rc)), plate(circle(LEG + 0.002, 48), 0.006, "ss_plate", m=Matrix.Translation(d * rc + Z * zt)), ring_weld(LEG, zt, 0.007, 0.002, 48, Matrix.Translation(d * rc))]
    for e in (-1, 1):
        q = d * (R + T + 0.0085) + s_ * e * 0.030
        obs.append(sweep([q + Z * (Z0 - 0.01), q + Z * (zt - 0.006)], "weld", [(0.012, -0.003), (0.012, 0.003), (0.004, 0.010), (-0.010, 0.020), (-0.012, -0.003)], False, [(s_ * e, d)] * 2, "legweld"))
    bp = frame(d * rc, Z, d)
    holes = [circle(0.011, 20, sx * 0.072, sy * 0.072) for sx in (-1, 1) for sy in (-1, 1)]
    obs += [plate(rect(0.2, 0.2, 0.01), 0.016, "ss_plate", holes, 0.002, bp), flat_fillet(LEG, 0.016, 0.007, 48, Matrix.Translation(d * rc))]
    for t in range(4):
        g = d * math.cos(t * math.pi / 2 + math.pi / 4) + s_ * math.sin(t * math.pi / 2 + math.pi / 4)
        tri = [(0, 0), (0.05, 0), (0.05, 0.012), (0.012, 0.085), (0, 0.085)]
        gm = Matrix((g, Z, g.cross(Z))).transposed().to_4x4()
        gm.translation = d * rc + g * (LEG - 0.001) + Z * 0.016
        obs.append(plate(tri, 0.008, "ss_plate", bevel=0.001, m=gm @ Matrix.Translation((0, 0, -0.004))))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p = d * (rc + sx * 0.072) + s_ * sy * 0.072 + Z * 0.016
            obs += [rod(0.008, -0.012, 0.036, "fastener", 14, Matrix.Translation(p)), nut(0.016, Matrix.Translation(p))]
    A.part(f"leg_{k + 1}", f"Support leg {k + 1}", "supports", obs + pad, "Pipe leg welded to a wear pad, with a gusseted base plate and anchor bolts.", (d, 0.3, 0.3, 0.48), joint="welded")

lugs = []
for a in (VIEW + 0.62 + math.pi / 2, VIEW + 0.62 - math.pi / 2):
    d, s_ = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    zc = Z2 - 0.16
    lugs += wrapped(R + T, 0.008, rounded_rect(0.16, 0.26, 0.025), lambda t: 0.0, "ss_plate", sf(a, zc), 56, 5, 0.006)
    prof = [(0, -0.09), (0.03, -0.09), (0.075, 0.03)] + [(0.045 + 0.045 * math.cos(t), 0.075 + 0.045 * math.sin(t)) for t in [math.pi * i / 14 - 0.5 for i in range(16)]] + [(0, 0.075)]
    gm = Matrix((d, Z, d.cross(Z))).transposed().to_4x4()
    gm.translation = d * (R + T + 0.007) + Z * zc
    lugs.append(plate(prof, 0.016, "ss_plate", [circle(0.019, 24, 0.045, 0.075)], 0.002, gm @ Matrix.Translation((0, 0, -0.008))))
A.part("lifting_lugs", "Lifting lugs", "supports", lugs, "Pair of plate lugs near the top tangent line for upending and setting the vessel.", follows="course_2", joint="welded")

na, nz = VIEW + 0.02, Z1 + 0.42
npm = at(na, nz, R + T + 0.032) @ Matrix.Rotation(math.pi / 2, 4, "Z")
if (npm.to_3x3() @ Y).z < 0:
    npm = npm @ Matrix.Rotation(math.pi, 4, "Z")
np = [box(0.01, 0.10, 0.034, "ss_plate", npm @ Matrix.Translation((s * 0.085, 0, -0.034)), 0.001) for s in (-1, 1)]
np += text_plate([("MEGA", 0.032, 0.032), ("SHOP FABRICATED VESSEL", 0.0115, 0.006), ("REFERENCE MODEL", 0.0105, -0.014), ("NOT FOR CONSTRUCTION", 0.0085, -0.032)], 0.2, 0.112, npm)
A.part("nameplate", "Nameplate", "supports", np, "Stand-off bracket and etched plate. The studio model carries no ratings.", follows="course_2", joint="fixed")

args = sys.argv[sys.argv.index("--") + 1:]
A.export(args[0], args[1])
