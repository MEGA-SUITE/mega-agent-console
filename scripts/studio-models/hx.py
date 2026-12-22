"""TEMA AEM shell-and-tube exchanger: removable channel cover, one-pass shell, fixed tube sheets, rear bonnet.

Proportions follow the suite's GA reference (shell ID 920, tube length 3000, five segmental baffles).
Axis along X, front (channel) end at -X, floor at z = 0.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *  # noqa: E402,F403

reset()
A = Assembly("hx", "Heat Exchanger", "Shell and tube, TEMA type AEM: channel with removable cover, one-pass shell, fixed tube sheets, rear bonnet. Two tube passes.")

R, T = 0.46, 0.008                 # shell inside radius, wall
L = 3.0                            # between the inner faces of the tube sheets
TS = 0.045                         # tube sheet thickness
AXIS = 1.12                        # height of the centreline
FL_OD, FL_T, PCD, N_BOLT, D_BOLT = 0.555, 0.045, 1.045, 28, 0.024
GAP = 0.004                        # compressed gasket
CH = 0.50                          # channel barrel, flange face to flange face
COVER_T = 0.05
HALF = L / 2
O = Vector((0, 0, AXIS))


def ax(x, flip=False):
    """Local Z along the exchanger axis (+X, or -X when flipped); local X is up."""
    return frame(O + X * x, -X if flip else X, Z)


def radial(x, angle, r=0.0):
    """Local Z pointing away from the axis at `angle` (0 = up, 90 = towards the viewer at -Y)."""
    d = Z * math.cos(angle) - Y * math.sin(angle)
    return frame(O + X * x + d * r, d, X)


def shell_frame(x, angle):
    """Frame for wrapped()/fillet_weld(): local +X radial, local Z along the exchanger axis."""
    d = Z * math.cos(angle) - Y * math.sin(angle)
    m = Matrix((d, X.cross(d), X)).transposed().to_4x4()
    m.translation = O + X * x
    return m


def opening(x, angle, r):
    return rod(r, 0.2, 0.8, "cut", 48, radial(x, angle), edge=0)


def hex_grid():
    """25.4 mm tubes on a 32 mm triangular pitch with a lane for the pass partition."""
    pitch, otl, rows = 0.032, 0.4385, []
    dz = pitch * math.sqrt(3) / 2
    for side in (1, -1):
        for j in range(20):
            z = side * (0.024 + j * dz)
            for i in range(-16, 17):
                y = (i + (0.5 if j % 2 else 0)) * pitch
                if math.hypot(y, z) + 0.0127 <= otl:
                    rows.append((y, z))
    return rows


tubes = hex_grid()
# Tie rods replace the outermost tube closest to each target; all stay inside the baffle overlap zone.
rods = []
for ang in (22, 158, 202, 338):
    t = Vector((0.43 * math.cos(math.radians(ang)), 0.43 * math.sin(math.radians(ang))))
    best = min(tubes, key=lambda p: (Vector(p) - t).length)
    rods.append(best), tubes.remove(best)
rods += [(-0.12, 0.0), (0.12, 0.0)]

A.group("front", "Front channel")
A.group("shellside", "Shell")
A.group("bundle", "Tube bundle")
A.group("rear", "Rear bonnet")
A.group("supports", "Supports and details")
A.stage(0.0, "Assembled", "The complete unit on its saddles.")
A.stage(0.12, "Nuts removed", "Outer nuts come off; the studs stay seated.")
A.stage(0.42, "Covers opened", "Channel cover, channel and rear bonnet leave their gasket faces. These are bolted joints.")
A.stage(0.56, "Rear tube sheet", "In service this joint is welded to the shell. It is separated here in reverse fabrication order.")
A.stage(1.0, "Bundle withdrawn", "Front tube sheet, tie rods, baffles and tubes slide out along the shell axis as one cage.")

# movement shared by the parts that travel together
BUNDLE = (-X, 2.45, 0.56, 1.0)
CHANNEL = (-X, 0.62, 0.12, 0.42)
COVER = (-X, 0.52, 0.12, 0.42)
REAR_TS = (X, 0.38, 0.42, 0.56)
BONNET = (X, 0.62, 0.12, 0.42)

FRONT = -HALF - TS                 # gasket face of the front tube sheet
REAR = HALF + TS

# ------------------------------------------------------------------ bundle
holes = [circle(0.0129, 14, z, -y) for y, z in tubes]            # local x = up, local y = -Y
bolt_holes = [circle(D_BOLT * 0.58, 16, x, y) for x, y in bolt_circle(PCD, N_BOLT)]
ts = plate(circle(FL_OD, 128), TS, "ss_machined", holes + bolt_holes, 0.0012, name="ts", steps=0)
front_ts = linked(ts, ax(FRONT))
rear_ts = linked(ts, ax(HALF))
bpy.data.objects.remove(ts, do_unlink=True)
A.part("tubesheet_front", "Front tube sheet", "bundle", front_ts,
       "Drilled plate that seals the channel from the shell and carries the tube ends. Extended as a flange so the channel bolts to it.",
       BUNDLE, joint="welded")

tl = L + 2 * TS + 0.006
proto = tube(0.0106, 0.0127, -tl / 2, tl / 2, "ss_tube", 14, edge=0)
A.part("tubes", "Tubes", "bundle", proto, "Heat transfer surface. Each tube runs through both tube sheets and every baffle.",
       follows="tubesheet_front", instances=[ax(0) @ Matrix.Translation((z, -y, 0)) for y, z in tubes], unit="Tube", joint="welded")

baffle_r = R - 0.004
def baffle_mesh(sign):
    a = math.acos(0.5)                                           # 25 % cut: edge at half the radius
    # local x is up; the segment missing is at sign * x > R / 2
    pts = [(sign * baffle_r * math.cos(t), baffle_r * math.sin(t)) for t in [a + (TAU - 2 * a) * i / 90 for i in range(91)]]
    hs = [circle(0.0131, 10, z, -y) for y, z in tubes if sign * z < baffle_r * 0.5 - 0.016]
    hs += [circle(0.0068, 12, z, -y) for y, z in rods]
    return plate(pts, 0.006, "ss_plate", hs, 0.0, name="baffle")
stations = [-0.85 + 0.425 * i for i in range(5)]
protos = {1: baffle_mesh(1), -1: baffle_mesh(-1)}
for i, x in enumerate(stations):
    A.part(f"baffle_{i + 1}", f"Baffle {i + 1}", "bundle", linked(protos[1 if i % 2 else -1], ax(x - 0.003)),
           "Single segmental baffle. Alternating windows make the shell fluid cross the bundle and hold the tubes against vibration.",
           follows="tubesheet_front", inside=True)
for o in protos.values():
    bpy.data.objects.remove(o, do_unlink=True)

A.part("tie_rods", "Tie rods", "bundle",
       [rod(0.006, -HALF - 0.02, stations[-1] + 0.035, "ss_pipe", 14, ax(0) @ Matrix.Translation((z, -y, 0))) for y, z in rods]
       + [nut(0.012, ax(stations[-1] + 0.003 + 0.011 * k) @ Matrix.Translation((z, -y, 0))) for y, z in rods for k in (0, 1)],
       "Screwed into the front tube sheet and locked with nuts behind the last baffle. They hold the baffle cage together.", follows="tubesheet_front", inside=True)
spans = [(-HALF, stations[0] - 0.003)] + [(a + 0.003, b - 0.003) for a, b in zip(stations, stations[1:])]
A.part("spacers", "Spacers", "bundle",
       [tube(0.0068, 0.0105, a, b, "ss_tube", 14, ax(0) @ Matrix.Translation((z, -y, 0)), edge=0) for y, z in rods for a, b in spans],
       "Sleeves over the tie rods that set the distance between baffles.", follows="tubesheet_front", inside=True)

# ------------------------------------------------------------------ shell
N3, N4 = 1.12, -1.12               # both on top: six cross passes bring the flow back up
SEAM = math.radians(118)           # local angle of the long seam, away from the default view
seams = [-0.5, 0.5]
wall = tube(R, R + T, -HALF, HALF, "ss_shell", 160, ax(0), edge=0.0005, cylinder=False)
cut(wall, [opening(N3, 0, 0.1045), opening(N4, 0, 0.1045), opening(-1.36, math.pi, 0.0165), opening(1.36, 0, 0.0165)])
finish(wall, (O, X))
shell_welds = [ring_weld(R + T, x, 0.013, 0.0022, 160, ax(0)) for x in seams]
edges = [-HALF, *seams, HALF]
for i, (a, b) in enumerate(zip(edges, edges[1:])):
    shell_welds.append(seam_weld(R + T, a + 0.004, b - 0.004, SEAM + i * 0.6, 0.013, 0.0022, ax(0)))
shell_welds += [flat_fillet(R + T, -HALF, 0.009, 128, ax(0), 1), flat_fillet(R + T, HALF, 0.009, 128, ax(0), -1)]
A.part("shell", "Shell", "shellside", [wall] + shell_welds,
       "Rolled and welded cylinder in three strakes with staggered long seams. It contains the shell-side fluid.", joint="welded")


def shell_nozzle(pid, label, x, ang, nb, text, out=0.24, move=0.26):
    od = FLANGES[nb][0]
    m = radial(x, ang)
    obs = [bake(o, m) for o in nozzle(nb, math.sqrt((R) ** 2 - (od / 2) ** 2) - 0.004, R + T + out)]
    pad = lambda t: od / 2 * 1.75
    obs += wrapped(R + T, 0.008, pad, lambda t: od / 2 + 0.001, "ss_plate", shell_frame(x, ang), 72, 5, 0.007)
    obs.append(fillet_weld(R + T + 0.008, od / 2, 0.009, 72, shell_frame(x, ang)))
    d = Z * math.cos(ang) - Y * math.sin(ang)
    A.part(pid, label, "shellside", obs, text, (d, move, 0.42, 0.6), joint="welded")


shell_nozzle("nozzle_shell_in", "Shell inlet nozzle", N3, 0, 200, "Weld-neck flanged nozzle with reinforcement pad, at the rear end of the shell.")
shell_nozzle("nozzle_shell_out", "Shell outlet nozzle", N4, 0, 200, "Weld-neck flanged nozzle with reinforcement pad, at the front end of the shell.")


def coupling(x, ang):
    m = radial(x, ang)
    return [bake(tube(0.0085, 0.0225, R - 0.002, R + T + 0.035, "ss_machined", 32, edge=0.0015), m),
            bake(plate(circle(0.0175, 6), 0.016, "fastener", bevel=0.001), m @ Matrix.Translation((0, 0, R + T + 0.035))),
            fillet_weld(R + T, 0.0225, 0.006, 40, shell_frame(x, ang))]
A.part("vent", "Vent connection", "shellside", coupling(1.36, 0), "Plugged coupling at the high point of the shell.", joint="welded")
A.part("drain", "Drain connection", "shellside", coupling(-1.36, math.pi), "Plugged coupling at the low point of the shell.", joint="welded")


def body_flange(face, outward, gasket_side=1):
    """Drilled ring with a tapered hub; `outward` = True when the barrel is on the -X side of the face."""
    m = ax(face, outward)
    hub = [(FL_T - 0.004, R), (FL_T + 0.045, R), (FL_T + 0.045, R + T), (FL_T + 0.012, R + T + 0.012), (FL_T - 0.004, R + T + 0.02)]
    return [ring(FL_OD, R, FL_T, "ss_machined", (N_BOLT, PCD, D_BOLT * 1.16), m, 0.002, 128), revolve(hub, "ss_machined", 128, m, edge=0.002),
            ring_weld(R + T, FL_T + 0.047, 0.012, 0.002, 128, m)]


def studs_and_nuts(prefix, group, face, grip_in, grip_out, sign, follows, out_follows, where):
    """Studs with their inner nuts stay with the inner plate; the outer nuts back off on their own.
    `face` is the joint face, sign the outward axial direction."""
    d = X * sign
    proto = join([stud(D_BOLT, -grip_in - 0.034, grip_out + 0.034), nut(D_BOLT, Matrix.Translation((0, 0, -grip_in - 0.95 * D_BOLT)))], "p")
    base = ax(face, sign < 0)
    spots = [base @ Matrix.Translation((x, y, 0)) @ Matrix.Rotation(0.4 * i, 4, "Z") for i, (x, y) in enumerate(bolt_circle(PCD, N_BOLT))]
    A.part(f"{prefix}_studs", f"{where} stud bolts", group, proto, "Fully threaded studs, tightened in a star pattern to seat the gasket evenly.",
           follows=follows, joint="bolted", instances=spots, unit="Stud bolt")
    A.part(f"{prefix}_nuts", f"{where} nuts", group, nut(D_BOLT), "Heavy hex nuts on the outer face of the joint.",
           (d, 0.075, 0.0, 0.12), out_follows, "bolted", [s @ Matrix.Translation((0, 0, grip_out)) for s in spots], "Nut")


# ------------------------------------------------------------------ front channel
CF = FRONT - GAP                   # channel flange face
CO = CF - CH                       # cover-side flange face
NX = (CF + CO) / 2
barrel = tube(R, R + T, CO + FL_T + 0.04, CF - FL_T - 0.04, "ss_shell", 160, ax(0), edge=0.0005, cylinder=False)
cut(barrel, [opening(NX, 0, 0.0795), opening(NX, math.pi, 0.0795)])
finish(barrel, (O, X))
A.part("channel", "Channel head", "front", [barrel, body_flange(CF, True), body_flange(CO, False), seam_weld(R + T, CO + 0.1, CF - 0.1, SEAM, m=ax(0))],
       "Short barrel flanged at both ends. It distributes the tube-side fluid and can be opened without disturbing the piping when only the cover is removed.",
       CHANNEL, "tubesheet_front", "bolted")
pp = frame((0, 0, AXIS - 0.005), Z, X)
A.part("partition", "Pass partition plate", "front", box(CH - 0.006, 2 * R - 0.002, 0.010, "ss_plate", pp @ Matrix.Translation((NX, 0, 0))),
       "Splits the channel so the fluid makes two passes through the tubes.", follows="channel", joint="welded", inside=True)


def channel_nozzle(pid, label, ang, text):
    od = FLANGES[150][0]
    obs = [bake(o, radial(NX, ang)) for o in nozzle(150, R - 0.012, R + T + 0.2)]
    obs.append(fillet_weld(R + T, od / 2, 0.009, 72, shell_frame(NX, ang)))
    A.part(pid, label, "front", obs, text, follows="channel", joint="welded")


channel_nozzle("nozzle_tube_in", "Tube inlet nozzle", math.pi, "Tube-side fluid enters below the partition.")
channel_nozzle("nozzle_tube_out", "Tube outlet nozzle", 0, "Tube-side fluid leaves above the partition after two passes.")
GR = (0.497, R + 0.003)
A.part("gasket_front", "Channel gasket", "front", ring(*GR, GAP, "gasket", m=ax(CF), bevel=0.0006), "Seals the channel flange to the front tube sheet.",
       (-X, 0.3, 0.12, 0.42), "tubesheet_front", "bolted")
studs_and_nuts("front", "front", FRONT, TS, GAP + FL_T, -1, "tubesheet_front", "channel", "Channel")

cov = [ring(FL_OD, 0, COVER_T, "ss_machined", (N_BOLT, PCD, D_BOLT * 1.16), ax(CO - GAP, True), 0.0025, 128)]
cov.append(rod(0.43, 0, 0.006, "ss_machined", 128, ax(CO - GAP - COVER_T + 0.0005, True), edge=0.002))
lug = [(-0.045, 0), (0.045, 0), (0.045, 0.045)] + [(0.045 * math.cos(math.pi * i / 14), 0.045 + 0.045 * math.sin(math.pi * i / 14)) for i in range(1, 14)] + [(-0.045, 0.045)]
def lug_plate(m, thk=0.016, scale=1.0, material="ss_plate"):
    pts = [(x * scale, y * scale) for x, y in lug]
    return plate(pts, thk, material, [circle(0.019 * scale, 24, 0, 0.047 * scale)], 0.002, m @ Matrix.Translation((0, 0, -thk / 2)))
for s in (-1, 1):
    # welded to the outer face of the cover for handling
    face_m = frame(O + X * (CO - GAP - COVER_T - 0.005) + Y * s * 0.2 + Z * 0.23, Y, Z)
    cov.append(lug_plate(face_m @ Matrix.Rotation(math.pi / 2, 4, "Z"), 0.014, 0.9))
A.part("channel_cover", "Channel cover", "front", cov, "Flat bolted cover. Taking it off gives access to every tube end for inspection and cleaning.", COVER, "channel", "bolted")
A.part("gasket_cover", "Cover gasket", "front", ring(*GR, GAP, "gasket", m=ax(CO, True), bevel=0.0006), "Seals the flat cover to the channel.",
       (-X, 0.26, 0.12, 0.42), "channel", "bolted")
studs_and_nuts("cover", "front", CO, FL_T, GAP + COVER_T, -1, "channel", "channel_cover", "Cover")

# ------------------------------------------------------------------ rear bonnet
A.part("tubesheet_rear", "Rear tube sheet", "bundle", rear_ts, "Second fixed tube sheet, at the return end. Welded to the shell in service.", REAR_TS, joint="welded")
RF = REAR + GAP
B = 0.17
bonnet = [bake(revolve(head_profile(R, T, 0.028), "ss_shell", 160, spun=True), ax(RF + B + 0.028)), tube(R, R + T, FL_T + 0.04, B, "ss_shell", 160, ax(RF)), body_flange(RF, False),
          ring_weld(R + T, B, 0.013, 0.0022, 160, ax(RF)), seam_weld(R + T, FL_T + 0.055, B - 0.006, SEAM, m=ax(RF))]
A.part("bonnet", "Bonnet", "rear", bonnet, "Integral dished head on a flanged barrel. The fluid turns round here for its second pass.", BONNET, "tubesheet_rear", "bolted")
A.part("gasket_rear", "Bonnet gasket", "rear", ring(*GR, GAP, "gasket", m=ax(REAR), bevel=0.0006), "Seals the bonnet flange to the rear tube sheet.",
       (X, 0.3, 0.12, 0.42), "tubesheet_rear", "bolted")
studs_and_nuts("rear", "rear", REAR, TS, GAP + FL_T, 1, "tubesheet_rear", "bonnet", "Bonnet")

# ------------------------------------------------------------------ saddles, lugs, nameplate
def saddle(x, slotted):
    ro = R + T + 0.010
    half = math.radians(62)
    w, base = 0.86, 0.018
    zb = -AXIS + base
    top = [(ro * math.sin(a), -ro * math.cos(a)) for a in [half - 2 * half * i / 40 for i in range(41)]]
    web = [(-w / 2 + 0.03, zb), (w / 2 - 0.03, zb), *top]
    # plate() draws in local XY: local x = +Y world, local y = up, thickness along X
    m = Matrix(((0, 0, 1, x), (1, 0, 0, 0), (0, 1, 0, AXIS), (0, 0, 0, 1)))
    obs = [plate(web, 0.012, "cs_paint", bevel=0.0015, m=m @ Matrix.Translation((0, 0, -0.006)))]
    for y in (-0.385, -0.14, 0.14, 0.385):
        reach = -math.sqrt(ro ** 2 - y ** 2) if abs(y) < ro else -0.2
        h = reach - zb
        for s in (-1, 1):
            obs.append(box(0.068, 0.012, h, "cs_paint", Matrix.Translation((x + s * 0.040, y, base))))
    hole = rect(0.05, 0.024, 0.0119) if slotted else circle(0.013, 20)
    holes = [[(px + sx * 0.062, py + sy * 0.26) for px, py in hole] for sx in (-1, 1) for sy in (-1, 1)]
    obs.append(plate(rect(0.20, w, 0.004), base, "cs_paint", holes, 0.002, Matrix.Translation((x, 0, 0))))
    # wear plate between saddle and shell
    span = lambda t: rounded_rect(2 * math.radians(70) * (R + T), 0.24, 0.03)(t)
    obs += wrapped(R + T, 0.010, span, lambda t: 0.0, "ss_plate", shell_frame(x, math.pi), 96, 14, 0.006)
    for sy in (-1, 1):
        for sx in (-1, 1):
            p = Matrix.Translation((x + sx * 0.062, sy * 0.26, base))
            obs += [rod(0.010, -0.017, 0.045, "fastener", 16, p), ring(0.021, 0.0105, 0.003, "fastener", m=p, bevel=0.0005, seg=24), nut(0.02, p @ Matrix.Translation((0, 0, 0.003)))]
    return obs


A.part("saddle_front", "Front saddle (fixed)", "supports", saddle(-0.86, False), "Welded steel saddle on a wear plate. This end is anchored.", joint="welded")
A.part("saddle_rear", "Rear saddle (sliding)", "supports", saddle(0.86, True), "Slotted base holes let the shell grow with temperature.", joint="welded")
lugs = []
for x in (-0.62, 0.62):
    d = frame(O + X * x + Z * (R + T + 0.006), -Y, X)
    lugs.append(lug_plate(d @ Matrix.Rotation(0, 4, "Z"), 0.018, 1.15))
    lugs += wrapped(R + T, 0.008, rounded_rect(0.13, 0.2, 0.02), lambda t: 0.0, "ss_plate", shell_frame(x, 0), 48, 4, 0.006)
A.part("lifting_lugs", "Lifting lugs", "supports", lugs, "Plate lugs on doubler pads for handling the empty unit.", joint="welded")

np_a = math.radians(62)
npm = radial(0.02, np_a, R + T + 0.034) @ Matrix.Rotation(-math.pi / 2, 4, "Z")
if (npm.to_3x3() @ X).x < 0:
    npm = npm @ Matrix.Rotation(math.pi, 4, "Z")
bracket = []
for s in (-1, 1):
    bracket.append(box(0.012, 0.12, 0.038, "ss_plate", npm @ Matrix.Translation((s * 0.095, 0, -0.038)), 0.001))
A.part("nameplate", "Nameplate", "supports", bracket + text_plate([("MEGA", 0.034, 0.038), ("SHELL & TUBE HEAT EXCHANGER", 0.0105, 0.010), ("TEMA TYPE AEM", 0.0105, -0.010), ("REFERENCE MODEL", 0.0105, -0.030), ("NOT FOR CONSTRUCTION", 0.0085, -0.046)], 0.22, 0.13, npm),
       "Stand-off bracket and etched plate. The studio model carries no ratings.", joint="fixed")

args = sys.argv[sys.argv.index("--") + 1:]
A.export(args[0], args[1])
