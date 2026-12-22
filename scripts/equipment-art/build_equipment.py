"""Command Center equipment artwork: one parametric model per module, two outputs.

  blender -b --factory-startup -P scripts/equipment-art/build_equipment.py -- <hx|shop|site> <out dir> [--draft] [--no-render]

For each module this writes
  <kind>.png   Cycles render, transparent film, contact shadow in the alpha channel
  <kind>.json  hidden-line-removed edges of the SAME meshes, for the header linework

Reference illustrations only: proportions follow the suite's engineering references
(BEM exchanger twin, Shop Tank canvas, Site Tank chart), not any particular job.
Units are metres, Z up. See README.md in this folder.
"""
import bpy, json, math, os, random, sys
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:]
KIND, OUT = ARGS[0], ARGS[1]
DRAFT = "--draft" in ARGS
RENDER = "--no-render" not in ARGS
# One camera for all three: same azimuth, elevation and field of view.
AZIMUTH, ELEVATION, FOV = math.radians(36), math.radians(17), math.radians(15)
WIDTH, HEIGHT = 1600, 900
FILL_W, FILL_H = 0.84, 0.90
random.seed(7)
TAU = math.tau
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
CAM_DIR = Vector((-math.sin(AZIMUTH) * math.cos(ELEVATION), -math.cos(AZIMUTH) * math.cos(ELEVATION), math.sin(ELEVATION)))
CAM_ANGLE = math.atan2(CAM_DIR.y, CAM_DIR.x)  # bearing (plan view) that faces the camera

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
curves = []  # explicit linework: (class, points)
OUTLINE, EDGE, SEAM, AXIS = 0, 1, 2, 3


# ---------------------------------------------------------------- materials
def material(name, color, rough, metallic=1.0, brush=0.0, aniso=0.0, mottle=0.05, bump=0.0, tone=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Anisotropic"].default_value = aniso
    uv = n.new("ShaderNodeUVMap"); uv.uv_map = "uv"
    if aniso:
        t = n.new("ShaderNodeTangent"); t.direction_type = "UV_MAP"; t.uv_map = "uv"
        l.new(t.outputs[0], b.inputs["Tangent"])

    def noise(scale, stretch, detail=3):
        mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (*stretch, 1)
        tx = n.new("ShaderNodeTexNoise"); tx.inputs["Scale"].default_value = scale; tx.inputs["Detail"].default_value = detail
        l.new(uv.outputs[0], mp.inputs[0]); l.new(mp.outputs[0], tx.inputs["Vector"])
        return tx.outputs[0]

    def math_node(op, a, b_, c=None):
        x = n.new("ShaderNodeMath"); x.operation = op
        for i, v in enumerate((a, b_) if c is None else (a, b_, c)):
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: l.new(v, x.inputs[i])
        return x.outputs[0]

    grain = noise(1.0, (1.6 * SCALE, 260 * SCALE), 4)
    cloud = noise(1.0, (1.7 * SCALE, 2.6 * SCALE), 4)
    r = math_node("MULTIPLY_ADD", math_node("SUBTRACT", grain, 0.5), brush, rough)
    r = math_node("ADD", r, math_node("MULTIPLY", math_node("SUBTRACT", cloud, 0.5), mottle * 2))
    l.new(r, b.inputs["Roughness"])
    # Plate-to-plate tone comes from the object's own colour; grain and handling marks on top.
    info = n.new("ShaderNodeObjectInfo")
    v = math_node("ADD", 1.0, math_node("MULTIPLY", math_node("SUBTRACT", cloud, 0.5), mottle * 3))
    v = math_node("ADD", v, math_node("MULTIPLY", math_node("SUBTRACT", grain, 0.5), brush * 1.1))
    v = math_node("ADD", v, math_node("MULTIPLY", math_node("SUBTRACT", info.outputs["Random"], 0.5), tone * 2))
    mix = n.new("ShaderNodeVectorMath"); mix.operation = "SCALE"; mix.inputs[0].default_value = color
    l.new(v, mix.inputs["Scale"]); l.new(mix.outputs[0], b.inputs["Base Color"])
    if bump:
        bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = 0.002 / SCALE
        l.new(grain, bp.inputs["Height"]); l.new(bp.outputs[0], b.inputs["Normal"])
    return m


SCALE = {"hx": 1.0, "shop": 1.3, "site": 0.26}[KIND]  # texture density per metre, so grain reads alike in every card
M = {
    "shell": material("brushed steel", (0.47, 0.478, 0.487), 0.33 if KIND == "hx" else 0.34, brush=0.20 if KIND == "hx" else 0.13, aniso=0.5 if KIND == "hx" else 0.0, bump=0.05, tone=0.13 if KIND == "site" else 0.03),
    "head": material("spun head", (0.47, 0.478, 0.487), 0.31, brush=0.16, aniso=0.5, bump=0.04),
    "pipe": material("pipe", (0.47, 0.478, 0.487), 0.32, brush=0.04, mottle=0.04),
    "machined": material("machined flange", (0.57, 0.572, 0.572), 0.27, brush=0.16, aniso=0.6, mottle=0.03),
    "weld": material("weld", (0.33, 0.325, 0.32), 0.42, mottle=0.12),
    "fastener": material("fastener", (0.34, 0.345, 0.35), 0.36),
    "gasket": material("gasket", (0.03, 0.03, 0.032), 0.7, metallic=0.0),
    "painted": material("primed structural steel", (0.15, 0.16, 0.17), 0.46, metallic=0.0, mottle=0.06),
    "galv": material("galvanised", (0.50, 0.515, 0.525), 0.44, mottle=0.10),
    "nameplate": material("etched plate", (0.40, 0.40, 0.395), 0.40, mottle=0.03),
    "bore": material("bore", (0.10, 0.10, 0.105), 0.55),
    "floor": material("studio floor", (0.48, 0.48, 0.48), 0.8, metallic=0.0, mottle=0.0),
    "concrete": material("concrete", (0.20, 0.198, 0.192), 0.9, metallic=0.0, mottle=0.10),
}


# ---------------------------------------------------------------- geometry
def frame(origin, z, xhint=None):
    z = Vector(z).normalized()
    h = Vector(xhint) if xhint else (Z if abs(z.z) < 0.9 else X)
    x = (h - z * h.dot(z)).normalized()
    y = z.cross(x)
    return Matrix.Translation(Vector(origin)) @ Matrix((x, y, z)).transposed().to_4x4()


def add_mesh(name, verts, faces, mat, uvs=None, mtx=None, sharp=28, wire=EDGE, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(M[mat])
    if uvs:
        layer = me.uv_layers.new(name="uv")
        for p in me.polygons:
            for li, uv in zip(p.loop_indices, uvs[p.index]): layer.data[li].uv = uv
    else:
        layer = me.uv_layers.new(name="uv")
        for p in me.polygons:
            a = max(range(3), key=lambda i: abs(p.normal[i]))
            for li in p.loop_indices:
                c = me.vertices[me.loops[li].vertex_index].co
                layer.data[li].uv = [(c.y, c.z), (c.x, c.z), (c.x, c.y)][a]
    if smooth:
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(sharp))
    ob = bpy.data.objects.new(name, me)
    if mtx: ob.matrix_world = mtx
    ob["wire"] = -1 if wire is None else wire
    scene.collection.objects.link(ob)
    return ob


def lathe(name, profile, mat, mtx=None, segs=144, wire=EDGE, a0=0.0, a1=TAU, sharp=28):
    """Revolve (r, z) about local Z. Order the profile so outward is on its left going up."""
    full = abs(a1 - a0 - TAU) < 1e-6
    n = segs if full else max(8, int(segs * (a1 - a0) / TAU))
    rows, verts, s = [], [], [0.0]
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]): s.append(s[-1] + math.hypot(r1 - r0, z1 - z0))
    rmax = max(r for r, _ in profile)
    for r, z in profile:
        if r < 1e-7: rows.append([len(verts)] * (n + 1)); verts.append((0, 0, z)); continue
        row = []
        for i in range(n if full else n + 1):
            a = a0 + (a1 - a0) * i / n
            row.append(len(verts)); verts.append((r * math.cos(a), r * math.sin(a), z))
        if full: row.append(row[0])
        rows.append(row)
    faces, uvs = [], []
    for j in range(len(profile) - 1):
        for i in range(n):
            q = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]]
            u = [(a0 + (a1 - a0) * k / n) * rmax for k in (i, i + 1, i + 1, i)]
            t = [s[j], s[j], s[j + 1], s[j + 1]]
            f, w = [], []
            for a, b, c in zip(q, u, t):
                if a not in f: f.append(a); w.append((b, c))
            if len(f) > 2: faces.append(f); uvs.append(w)
    return add_mesh(name, verts, faces, mat, uvs, mtx, wire=wire, sharp=sharp)


def bevel_ring(ri, ro, z0, z1, c):
    """Closed annulus profile with chamfered outer edges."""
    return [(ri, z1), (ri, z0), (ro - c, z0), (ro, z0 + c), (ro, z1 - c), (ro - c, z1), (ri, z1)]


def box(name, size, mat, mtx, wire=EDGE, bevel=0.0):
    x, y, z = (s / 2 for s in size)
    v = [(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = add_mesh(name, v, f, mat, None, mtx, wire=wire, smooth=False)
    if bevel:
        b = ob.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = 2
    return ob


def plate(name, outline, thick, mat, mtx, wire=EDGE):
    """Extrude a 2D outline (local XY, CCW) symmetrically along local Z."""
    n = len(outline)
    v = [(x, y, -thick / 2) for x, y in outline] + [(x, y, thick / 2) for x, y in outline]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return add_mesh(name, v, f, mat, None, mtx, wire=wire)


def tube(name, pts, r, mat, closed=False, wire=EDGE, line=None, res=5):
    """Round bar along a polyline. `line` draws its centreline in the linework instead of two edges."""
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True
    sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1); sp.use_cyclic_u = closed
    for p, q in zip(sp.points, pts): p.co = (*q, 1)
    tmp = bpy.data.objects.new(name, cu); scene.collection.objects.link(tmp)
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp)
    me.materials.clear(); me.materials.append(M[mat]); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(40))
    if not me.uv_layers: me.uv_layers.new(name="uv")
    me.uv_layers[0].name = "uv"
    ob = bpy.data.objects.new(name, me); ob["wire"] = -1 if (wire is None or line is not None) else wire
    scene.collection.objects.link(ob)
    if line is not None: curves.append((line, [Vector(p) for p in pts] + ([Vector(pts[0])] if closed else [])))
    return ob


def weld(pts, r, closed=True, line=SEAM):
    tube("weld", pts, r, "weld", closed, None, line, res=3)


def circle(mtx, r, z, n=128): return [mtx @ Vector((r * math.cos(TAU * i / n), r * math.sin(TAU * i / n), z)) for i in range(n)]


def bolts(mtx, pcd_r, count, d, z0, z1, phase=0.5, wire=None):
    """Studs with a hex nut on each side of a joint spanning z0..z1."""
    v, f = [], []
    def prism(cx, cy, r, a, b, n, rot=0.0):
        k = len(v)
        for z in (a, b): v.extend((cx + r * math.cos(rot + TAU * i / n), cy + r * math.sin(rot + TAU * i / n), z) for i in range(n))
        f.append(tuple(range(k, k + n))[::-1]); f.append(tuple(range(k + n, k + 2 * n)))
        f.extend((k + i, k + (i + 1) % n, k + n + (i + 1) % n, k + n + i) for i in range(n))
    for i in range(count):
        a = TAU * (i + phase) / count; x, y = pcd_r * math.cos(a), pcd_r * math.sin(a)
        prism(x, y, d * 0.5, z0 - 1.25 * d, z1 + 1.25 * d, 12)
        prism(x, y, d * 0.92, z1, z1 + 0.9 * d, 6, a); prism(x, y, d * 0.92, z0 - 0.9 * d, z0, 6, a)
    return add_mesh("bolting", v, f, "fastener", None, mtx, sharp=30, wire=wire)


def drill(ob, mtx, pcd_r, count, d, z0, z1):
    v, f, n = [], [], 20
    for i in range(count):
        a = TAU * (i + 0.5) / count; k = len(v)
        for z in (z0, z1): v.extend((pcd_r * math.cos(a) + d / 2 * math.cos(TAU * j / n), pcd_r * math.sin(a) + d / 2 * math.sin(TAU * j / n), z) for j in range(n))
        f.append(tuple(range(k, k + n))[::-1]); f.append(tuple(range(k + n, k + 2 * n)))
        f.extend((k + j, k + (j + 1) % n, k + n + (j + 1) % n, k + n + j) for j in range(n))
    c = add_mesh("cutter", v, f, "bore", None, mtx, wire=None)
    c.hide_render = True; c["cutter"] = True
    m = ob.modifiers.new("holes", "BOOLEAN"); m.object = c; m.operation = "DIFFERENCE"; m.solver = "EXACT"


def nozzle(mtx, r, reach, root, holes=8, blind=False, fr=1.72, seam=None, sunk=0.0):
    """Weld-neck nozzle along local Z. `root` = distance to the shell surface, `reach` = flange face."""
    t = r * 0.27; fo = r * fr; hub = r * 1.22; face = reach
    lathe("neck", [(r, root - sunk), (r, face - t - r * 0.62), (hub, face - t)], "pipe", mtx, 96)
    body = [(r * 0.86, face - t), (fo - t * .08, face - t), (fo, face - t * .92), (fo, face - t * .08), (fo - t * .08, face),
            (r * 1.36, face), (r * 1.36, face + t * .10), (r * 0.86, face + t * .10), (r * 0.86, face - t)]
    fl = lathe("nozzle flange", body, "machined", mtx, 96)
    pcd = (fo + r * 1.36) / 2
    if blind:
        lathe("gasket", bevel_ring(r * .86, r * 1.34, face + t * .10, face + t * .22, 0), "gasket", mtx, 96, wire=None)
        lathe("blind", [(fo - t * .08, face + t * .22), (fo, face + t * .3), (fo, face + t * 1.14), (fo - t * .08, face + t * 1.22), (0, face + t * 1.22)], "machined", mtx, 96)
        bolts(mtx, pcd, holes, t * .62, face - t, face + t * 1.22)
    else:
        drill(fl, mtx, pcd, holes, t * .72, face - t * 2, face + t)
        lathe("bore", [(r * .86, face + t * .05), (r * .86, face - r * 2.4), (0, face - r * 2.4)], "bore", mtx, 64, wire=None)
    if seam: weld(seam, r * .075)
    weld(circle(mtx, r * 1.005, face - t - r * .64), r * .045, line=None)


def on_cylinder(R, axis_mtx, r, bearing, h, n=96):
    """Intersection of a radial branch (radius r) with a cylinder of radius R about local Z."""
    out = []
    for i in range(n):
        a = TAU * i / n; t = r * math.cos(a)
        th = bearing + math.asin(t / R)
        out.append(axis_mtx @ Vector((R * math.cos(th), R * math.sin(th), h + r * math.sin(a))))
    return out


def pad(R, axis_mtx, r0, r1, bearing, h, thick, mat="shell"):
    """Reinforcing pad: an annulus wrapped on the cylinder."""
    v, f, n = [], [], 96
    for rad, off in ((r0, thick), (r1 - thick * .5, thick), (r1, thick * .4), (r1, 0)):
        for i in range(n):
            a = TAU * i / n; th = bearing + math.asin(rad * math.cos(a) / R)
            v.append(((R + off) * math.cos(th), (R + off) * math.sin(th), h + rad * math.sin(a)))
    for j in range(3): f += [(j * n + i, (j + 1) * n + i, (j + 1) * n + (i + 1) % n, j * n + (i + 1) % n) for i in range(n)]
    add_mesh("pad", v, f, mat, None, axis_mtx)


def torispherical(R, depth, n=40, z=0.0, up=1):
    """2:1-style head approximated by the dish depth used in the Shop Tank canvas; superellipse keeps the knuckle."""
    return [(R * math.cos(t) ** 0.94 if t < math.pi / 2 - 1e-9 else 0.0, z + up * depth * math.sin(t)) for t in (math.pi / 2 * i / n for i in range(n + 1))]


def head_z(R, depth, r):
    t = math.acos(min(1, (r / R) ** (1 / 0.94))); return depth * math.sin(t)


def radial(axis_mtx, bearing, h): return frame(axis_mtx @ Vector((0, 0, h)), axis_mtx.to_3x3() @ Vector((math.cos(bearing), math.sin(bearing), 0)), axis_mtx.to_3x3() @ Z)


def lug(mtx, w, h, t, hole):
    """Lifting lug: rounded plate standing on local XY, drilled. Local Z is up."""
    o = [(-w / 2, 0), (w / 2, 0)] + [(w / 2 * math.cos(a), h - w / 2 + w / 2 * math.sin(a)) for a in (math.pi * i / 20 for i in range(21))]
    m = mtx @ Matrix.Rotation(math.pi / 2, 4, "X")
    ob = plate("lug", o, t, "shell", m)
    c = lathe("cutter", [(0, -t * 2), (hole, -t * 2), (hole, t * 2), (0, t * 2)], "bore", m @ Matrix.Translation((0, h - w / 2, 0)), 32, wire=None)
    c.hide_render = True; c["cutter"] = True
    b = ob.modifiers.new("hole", "BOOLEAN"); b.object = c; b.operation = "DIFFERENCE"; b.solver = "EXACT"
    box("lug pad", (w * 1.5, w * .75, t * .5), "shell", mtx @ Matrix.Translation((0, 0, t * .1)), wire=None, bevel=t * .1)


# ---------------------------------------------------------------- equipment
def heat_exchanger():
    """BEM fixed-tubesheet exchanger; section sizes from public/models/hx-bem-2pass.glb, shell shortened to suit the frame."""
    R, L, axis = 0.408, 2.60, 0.93
    A = frame((0, 0, axis), X, Z)  # local Z = exchanger axis (+X world), local X = up
    h = L / 2
    up, down = 0.0, math.pi
    lathe("shell", [(R, -h), (R, 0)], "shell", A, 192); lathe("shell", [(R, 0), (R, h)], "shell", A, 192)
    weld(circle(A, R, 0), .0055)
    for z in (-h + .006, h - .006): weld(circle(A, R + .001, z), .008, line=None)
    side = A.inverted().to_3x3() @ CAM_DIR; face = math.atan2(side.y, side.x)
    for a, b, off in ((-h, 0, .62), (0, h, .95)):  # staggered long seams
        weld([A @ Vector((R * math.cos(face + off), R * math.sin(face + off), z)) for z in (a, b)], .0045, closed=False)
    fo, pcd, ts, fl = 0.482, 0.450, .054, .046
    for sgn, chan in ((-1, .43), (1, .17)):
        B = A if sgn > 0 else A @ Matrix.Rotation(math.pi, 4, "X")
        z = h
        lathe("tubesheet", bevel_ring(.30, fo, z, z + ts, .003), "machined", B, 192); z += ts
        lathe("gasket", bevel_ring(.36, fo - .036, z, z + .006, 0), "gasket", B, 144, wire=None); z += .006
        lathe("channel flange", bevel_ring(.36, fo, z, z + fl, .003), "machined", B, 192)
        bolts(B, pcd, 28, .021, h, z + fl); z += fl
        lathe("hub", [(R + .020, z), (R, z + .062)], "machined", B, 192); weld(circle(B, R, z + .064), .006); z += .062
        lathe("channel", [(R, z), (R, z + chan)], "shell", B, 192)
        zc = z + chan * .5; z += chan
        weld(circle(B, R, z), .006)
        lathe("dished head", [(R, z), (R, z + .038)] + torispherical(R, .205, 48, z + .038)[1:], "head", B, 192)
        if sgn < 0:
            zz = -zc
            for b in (up, down):
                nozzle(radial(A, b, zz), .084, .655, R - .02, 8, seam=on_cylinder(R, A, .084, b, zz), sunk=.03)
    for zz, b in ((-h + .34, up), (h - .34, down)):
        pad(R, A, .10, .178, b, zz, .010); nozzle(radial(A, b, zz), .1095, .665, R - .02, 8, seam=on_cylinder(R + .009, A, .1095, b, zz), sunk=.03)
    for zz in (-.38, .62): lug(frame(A @ Vector((R + .004, 0, zz)), Z, X), .10, .125, .020, .020)
    # Saddles: wear plate, web, ribs and base plate, primed carbon steel, one per end.
    for zz in (-h * .56, h * .56):
        half = math.radians(60)
        lathe("wear plate", [(R + .001, -.115), (R + .011, -.115), (R + .011, .115), (R + .001, .115)], "painted", A @ Matrix.Translation((0, 0, zz)), 192, a0=math.pi - half, a1=math.pi + half)
        rr, w, bz = R + .011, .345, .022
        arc = [(rr * math.sin(t), axis - rr * math.cos(t)) for t in (half * .97 * (1 - 2 * i / 40) for i in range(41))]
        o = [(-w, bz), (w, bz)] + arc
        plate("web", o, .014, "painted", Matrix.Translation((zz, 0, 0)) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X"))
        for yy in (-w + .007, -.13, .13, w - .007):
            top = axis - math.sqrt(rr * rr - yy * yy) if abs(yy) < rr else axis
            box("rib", (.17, .014, top - bz), "painted", Matrix.Translation((zz, yy, (top + bz) / 2)))
        box("saddle base", (.21, .78, bz), "painted", Matrix.Translation((zz, 0, bz / 2)), bevel=.002)
        for sx in (-.06, .06):
            for sy in (-.33 , .33): lathe("anchor", [(.016, bz), (.016, bz + .02), (0, bz + .02)], "fastener", Matrix.Translation((zz + sx * 1.1, sy, 0)) , 6, wire=None)
    # Nameplate on a stand-off bracket, left blank: no invented data.
    P = radial(A, face + .10, .16)
    box("bracket", (.10, .17, .03), "shell", P @ Matrix.Translation((0, 0, R + .012)), wire=None)
    box("nameplate", (.13, .20, .004), "nameplate", P @ Matrix.Translation((0, 0, R + .029)), bevel=.001)
    curves.append((AXIS, [A @ Vector((0, 0, z)) for z in (-h - 1.05, h + .8)]))


def shop_tank():
    """Shop Tank defaults: 1200 ID, dish 0.21875 x ID, 25 mm straight flange, four 80 NB pipe legs at 0.92 R on 150 mm base plates."""
    R, H, dish, sf, leg = .604, 1.36, .2625, .025, .70
    B = Matrix.Translation((0, 0, leg)); front = CAM_ANGLE
    seam = .98
    lathe("course", [(R, 0), (R, seam)], "shell", B, 192); lathe("course", [(R, seam), (R, H)], "shell", B, 192)
    lathe("bottom head", [(r, -z - sf) for r, z in reversed(torispherical(R, dish, 48))] + [(R, 0)], "head", B, 192)
    lathe("top head", [(R, H), (R, H + sf)] + [(r, H + sf + z) for r, z in torispherical(R, dish, 48)[1:]], "head", B, 192)
    for z in (0, seam, H): weld(circle(B, R, z, 160), .0052)
    for a, z0, z1 in ((front - .78, 0, seam), (front + .55, seam, H)):
        weld([B @ Vector((R * math.cos(a), R * math.sin(a), z)) for z in (z0, z1)], .0045, closed=False)
    # Legs
    for i in range(4):
        a = front + math.radians(45 + 90 * i) - .16; rr = R * .92
        x, y = rr * math.cos(a), rr * math.sin(a)
        top = leg - sf - head_z(R, dish, rr - .03) + .05
        lathe("leg", [(.0445, .016), (.0445, top + .10)], "pipe", Matrix.Translation((x, y, 0)), 64)
        F = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(a, 4, "Z")
        box("base plate", (.17, .17, .016), "machined", F @ Matrix.Translation((0, 0, .008)), bevel=.002)
        for q in range(4):
            box("gusset", (.034, .008, .07), "shell", F @ Matrix.Rotation(q * math.pi / 2 + math.pi / 4, 4, "Z") @ Matrix.Translation((.058, 0, .05)), wire=None)
        weld(circle(Matrix.Translation((x, y, 0)), .046, .018, 48), .004, line=None)
    # Shell manway: neck, flange, bolted cover, grab handle and hinge davit.
    ba, hz, mr = front - .30, .52, .205
    pad(R, B, mr, mr + .085, ba, hz, .008)
    N = radial(B, ba, hz)
    face = R + .135; t = .026; fo = mr + .062
    lathe("manway neck", [(mr, R * .90), (mr, face - t)], "shell", N, 128); weld(on_cylinder(R + .008, B, mr, ba, hz, 128), .007)
    lathe("manway flange", bevel_ring(mr * .9, fo, face - t, face, .002), "machined", N, 144)
    lathe("manway gasket", bevel_ring(mr * .9, mr + .018, face, face + .005, 0), "gasket", N, 128, wire=None)
    c0 = face + .005
    lathe("manway cover", [(fo - .002, c0), (fo, c0 + .002), (fo, c0 + t - .002), (fo - .002, c0 + t), (0, c0 + t)], "machined", N, 144)
    bolts(N, mr + .040, 20, .0165, face - t, c0 + t)
    for s in (-1, 1):
        tube("handle", [N @ Vector(p) for p in ((.0, s * .055, c0 + t), (0, s * .055, c0 + t + .035))], .0065, "fastener", wire=None)
    tube("handle", [N @ Vector((0, y, c0 + t + .035)) for y in (-.055, .055)], .0065, "fastener", wire=None)
    # Davit arm on the side of the manway
    tube("davit", [N @ Vector(p) for p in ((-.10, fo + .035, face - .02), (fo + .075, fo + .035, face - .02), (fo + .105, fo + .010, face - .005), (fo + .105, .02, face + .012), (fo + .105, 0, c0 + t * .5), (fo - .02, 0, c0 + t * .5))], .0125, "shell", line=EDGE)
    for q in (-.06, .05): box("davit bracket", (.05, .05, .02), "shell", N @ Matrix.Translation((q, fo + .012, face - .02)), wire=None, bevel=.002)
    # Head and shell nozzles
    apex = H + sf + dish
    nozzle(B, .0575, apex + .150, apex - .02, 8, seam=circle(B, .0575, H + sf + head_z(R, dish, .0575), 64), sunk=.02)
    for a, rr, r in ((front + 1.25, .36, .043), (front - 1.55, .36, .043)):
        o = Matrix.Translation((rr * math.cos(a), rr * math.sin(a), leg))
        z = H + sf + head_z(R, dish, rr)
        nozzle(o, r, apex + .085, z - .03, 4, sunk=.03)
    sa = front + 1.02
    pad(R, B, .050, .092, sa, .30, .006); nozzle(radial(B, sa, .30), .0445, R + .16, R - .02, 8, seam=on_cylinder(R + .005, B, .0445, sa, .30, 64), sunk=.03)
    nozzle(radial(B, sa, 1.12), .030, R + .13, R - .02, 4, seam=on_cylinder(R, B, .030, sa, 1.12, 64), sunk=.03)
    nozzle(Matrix.Translation((0, 0, leg)) @ Matrix.Rotation(math.pi, 4, "X"), .0575, sf + dish + .145, sf + dish - .02, 8, sunk=.02)
    for a in (front + math.pi / 2 - .35, front - math.pi / 2 - .35):
        P = B @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((R + .010, 0, H - .16)) @ Matrix.Rotation(math.pi / 2, 4, "Z")
        lug(P, .085, .23, .018, .019)
    P = radial(B, front + .42, .78)
    box("bracket", (.08, .13, .03), "shell", P @ Matrix.Translation((0, 0, R + .010)), wire=None)
    box("nameplate", (.10, .15, .004), "nameplate", P @ Matrix.Translation((0, 0, R + .027)), bevel=.001)
    curves.append((AXIS, [Vector((0, 0, z)) for z in (-.02, leg + apex + .32)]))


def site_tank():
    """Field-erected cone-roof tank: six 1500 mm courses, 15 degree roof, curb, central drum, anchor chairs, helical stair."""
    R, CH, N = 5.0, 1.5, 6
    H = CH * N; cone = math.radians(15); z0 = .35; front = CAM_ANGLE
    B = Matrix.Translation((0, 0, z0)); rt = lambda z: H + .05 + (R + .10 - z) * math.tan(cone)
    lathe("ring wall", [(R + .42, 0), (R + .42, z0 - .10), (R + .36, z0 - .04), (0, z0 - .04)], "concrete", None, 192)
    lathe("annular plate", [(R + .16, -.04), (R + .16, .0), (R - .1, .0)], "shell", B, 192)
    weld(circle(B, R + .012, .015, 192), .022, line=None)
    plates = 5
    for c in range(N):
        thick = .020 - .002 * c  # lower courses are heavier: a faint real step at each seam
        off = front + .33 + c * (TAU / plates) * .38
        for p in range(plates):
            a = off + TAU * p / plates
            lathe("course plate", [(R + thick, c * CH), (R + thick, (c + 1) * CH)], "shell", B, 200, a0=a, a1=a + TAU / plates, wire=OUTLINE)
            weld([B @ Vector(((R + thick) * math.cos(a), (R + thick) * math.sin(a), z)) for z in (c * CH, (c + 1) * CH)], .013, closed=False)
        if c: weld(circle(B, R + thick + .001, c * CH, 200), .016)
    # Curb angle and conical roof laid in sector plates
    lathe("curb", [(R, H - .16), (R + .11, H - .16), (R + .11, H - .13), (R + .035, H - .13), (R + .035, H + .02), (R, H + .02)], "shell", B, 200)
    sectors = 16; rd = .62
    for s in range(sectors):
        a = front + TAU * (s + .35) / sectors
        lathe("roof plate", [(R + .10, rt(R + .10) - .03), (R + .10, rt(R + .10)), (rd * .8, rt(rd * .8))], "head", B, 192, a0=a, a1=a + TAU / sectors, wire=OUTLINE)
        weld([B @ Vector((r * math.cos(a), r * math.sin(a), rt(r) + .002)) for r in (R + .09, rd)], .013, closed=False)
    weld(circle(B, R + .10, rt(R + .10) - .012, 200), .012, line=EDGE)
    zd = rt(rd)
    lathe("central drum", [(rd, zd - .1), (rd, zd + .16), (rd + .07, zd + .16), (rd + .07, zd + .20), (0, zd + .24)], "machined", B, 96)
    # Roof fittings: centre vent, roof manway, one nozzle
    V = B @ Matrix.Translation((0, 0, 0))
    lathe("vent neck", [(.17, zd + .18), (.17, zd + .60)], "shell", V, 64)
    lathe("vent cowl", [(.18, zd + .55), (.33, zd + .55), (.33, zd + .62), (.20, zd + .76), (0, zd + .80)], "shell", V, 64)
    def on_roof(bearing, r): return B @ Matrix.Translation((r * math.cos(bearing), r * math.sin(bearing), rt(r)))
    G = on_roof(front - .62, 3.3)
    lathe("roof manway", [(.30, -.15), (.30, .26), (.40, .26), (.40, .31), (.39, .315), (.39, .37), (0, .37)], "machined", G, 72); bolts(G, .352, 16, .032, .26, .37)
    nozzle(on_roof(front - 1.25, 3.7), .13, .55, -.1, 8, sunk=.05)
    # Anchor chairs
    for i in range(24):
        a = front + TAU * (i + .5) / 24
        F = B @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((R + .095, 0, 0))
        for s in (-1, 1): box("chair gusset", (.17, .02, .30), "shell", F @ Matrix.Translation((0, s * .085, .15)), wire=None)
        box("chair top", (.20, .24, .03), "shell", F @ Matrix.Translation((.01, 0, .315)), wire=None)
        lathe("anchor bolt", [(.024, -.1), (.024, .42), (0, .42)], "fastener", F @ Matrix.Translation((.02, 0, 0)), 12, wire=None)
        lathe("anchor nut", [(.048, .33), (.048, .375), (0, .375)], "fastener", F @ Matrix.Translation((.02, 0, 0)), 6, wire=None)
    # Shell manway with bolted cover and pad, and two shell nozzles
    ba, hz, mr = front + .60, 1.02, .38
    pad(R + .02, B, mr, mr + .30, ba, hz, .022)
    Q = radial(B, ba, hz); f0 = R + .34; fo = mr + .12
    lathe("manway neck", [(mr, R - .1), (mr, f0 - .05)], "shell", Q, 96); weld(on_cylinder(R + .04, B, mr, ba, hz), .022)
    lathe("manway flange", bevel_ring(mr * .9, fo, f0 - .05, f0, .005), "machined", Q, 96)
    lathe("gasket", bevel_ring(mr * .9, mr + .03, f0, f0 + .012, 0), "gasket", Q, 96, wire=None)
    lathe("manway cover", [(fo, f0 + .012), (fo, f0 + .060), (0, f0 + .060)], "machined", Q, 96); bolts(Q, mr + .075, 24, .034, f0 - .05, f0 + .06)
    for a, hh, r in ((front - .52, .85, .20), (front - .95, .85, .14), (front - .52, 7.7, .13)):
        pad(R + .015, B, r, r * 2.0, a, hh, .018); nozzle(radial(B, a, hh), r, R + .48, R - .05, 8, seam=on_cylinder(R + .03, B, r, a, hh), sunk=.05)
    # Helical stair: two stringers, open treads, both-side handrail, landing at the curb
    s0, s1 = front - .36, front + 1.36  # start and finish bearings
    ri, ro, top = R + .16, R + .96, H + .06
    def helix(r, dz, n=90, u0=0.0, u1=1.0): return [B @ Vector((r * math.cos(s0 + (s1 - s0) * u), r * math.sin(s0 + (s1 - s0) * u), top * u + dz)) for u in (u0 + (u1 - u0) * i / n for i in range(n + 1))]
    def stringer(r, line):
        n, v, f = 90, [], []
        for u in (i / n for i in range(n + 1)):
            a = s0 + (s1 - s0) * u
            for dr, dz in ((-.025, -.17), (.025, -.17), (.025, .13), (-.025, .13)): v.append(((r + dr) * math.cos(a), (r + dr) * math.sin(a), max(-.03, top * u + dz)))
        for i in range(n): f += [(4 * i + k, 4 * i + (k + 1) % 4, 4 * i + 4 + (k + 1) % 4, 4 * i + 4 + k) for k in range(4)]
        f += [(3, 2, 1, 0), (4 * n, 4 * n + 1, 4 * n + 2, 4 * n + 3)]
        add_mesh("stringer", v, f, "galv", None, B, wire=None)
        if line: curves.extend([(EDGE, helix(r, .13)), (EDGE, helix(r, -.17, u0=.02))])
    stringer(ri, False); stringer(ro, True)
    # The stair lands on its own plinth, level with the ring wall
    F = Matrix.Rotation(s0 + .02, 4, "Z") @ Matrix.Translation(((ri + ro) / 2 + .10, 0, (z0 - .04) / 2))
    box("stair plinth", (1.25, 1.0, z0 - .04), "concrete", F, bevel=.03)
    steps = 44
    for i in range(1, steps):
        u = i / steps; a = s0 + (s1 - s0) * u
        F = B @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation(((ri + ro) / 2, 0, top * u))
        box("tread", (ro - ri, .27, .045), "galv", F, wire=None)
        if i % 2 == 0: curves.append((SEAM, [F @ Vector((s * (ro - ri) / 2, 0, .02)) for s in (-1, 1)]))
        if i % 4 == 0:
            tube("bracket", [F @ Vector(p) for p in ((.40, 0, -.10), (-.55, 0, -.62))], .032, "galv", wire=None)
    for hgt, rad in ((1.10, .030), (.60, .022)): tube("handrail", helix(ro, hgt), rad, "galv", line=EDGE)
    tube("handrail", helix(ri, 1.10), .024, "galv", wire=None)
    for i in range(0, steps + 1, 4):
        u = i / steps; a = s0 + (s1 - s0) * u; o = Vector((ro * math.cos(a), ro * math.sin(a), top * u))
        tube("post", [B @ (o + Z * .02), B @ (o + Z * 1.10)], .026, "galv", line=EDGE)
    # Landing and the guardrail around it
    p1 = s1 + .24
    arc = lambda r, z, a, b, n=14: [B @ Vector((r * math.cos(a + (b - a) * i / n), r * math.sin(a + (b - a) * i / n), z)) for i in range(n + 1)]
    lathe("landing", [(R + .12, top - .06), (ro + .05, top - .06), (ro + .05, top + .02), (R + .12, top + .02)], "galv", B, 200, a0=s1, a1=p1)
    for z, rad in ((1.10, .030), (.60, .022)):
        tube("landing rail", arc(ro, top + z, s1, p1) + [B @ Vector((R * math.cos(p1), R * math.sin(p1), top + z))], rad, "galv", line=EDGE)
        # Short run of roof-edge guardrail either side of the landing
        for a, b in ((s1 - .55, s1 - .02), (p1, p1 + .5)): tube("roof rail", arc(R - .02, top + z, a, b), rad, "galv", line=EDGE)
    for a, r in [(s1, ro), (s1 + .12, ro), (p1, ro), (p1, R)] + [(s1 - .55 + .265 * k, R - .02) for k in range(3)] + [(p1 + .25 * k, R - .02) for k in (1, 2)]:
        o = Vector((r * math.cos(a), r * math.sin(a), top)); tube("post", [B @ o, B @ (o + Z * 1.10)], .026, "galv", line=EDGE)
    curves.append((AXIS, [Vector((0, 0, z)) for z in (0, z0 + zd + 1.3)]))


{"hx": heat_exchanger, "shop": shop_tank, "site": site_tank}[KIND]()
bpy.context.view_layer.update()
solid = [o for o in scene.objects if not o.get("cutter")]

# ---------------------------------------------------------------- camera fit
right = Z.cross(CAM_DIR).normalized(); upv = CAM_DIR.cross(right)
pts = [o.matrix_world @ v.co for o in solid for v in o.data.vertices]
tan = math.tan(FOV / 2); aspect = WIDTH / HEIGHT
target = sum((Vector((f(p.x for p in pts), f(p.y for p in pts), f(p.z for p in pts))) for f in (min, max)), Vector()) / 2
dist = 10 * max((p - target).length for p in pts)
for _ in range(40):
    q = []
    for p in pts[::3]:
        d = p - target; k = dist - d.dot(CAM_DIR); q.append((d.dot(right) / k / tan, d.dot(upv) / k / tan * aspect))
    x0, x1 = min(a for a, _ in q), max(a for a, _ in q); y0, y1 = min(b for _, b in q), max(b for _, b in q)
    target += (right * (x0 + x1) / 2 + upv * (y0 + y1) / 2 / aspect) * dist * tan
    dist *= max((x1 - x0) / 2 / FILL_W, (y1 - y0) / 2 / FILL_H)
half_h = dist * tan / aspect
target += upv * -half_h * .02
eye = target + CAM_DIR * dist
print(f"{KIND}: fit {x1 - x0:.2f} x {y1 - y0:.2f}, distance {dist:.2f}")


# ---------------------------------------------------------------- linework
def linework():
    for o in solid:
        if o["wire"] < 0: continue
        dg = bpy.context.evaluated_depsgraph_get()
        me = o.evaluated_get(dg).to_mesh(); mw = o.matrix_world; nm = mw.to_3x3()
        co = [mw @ v.co for v in me.vertices]
        me.calc_loop_triangles()
        fn = [nm @ p.normal for p in me.polygons]; edge_faces = {}
        for p in me.polygons:
            for e in p.edge_keys: edge_faces.setdefault(e, []).append(p.index)
        chain = []
        if o["wire"] == EDGE:
            for (a, b), fs in edge_faces.items():
                hard = len(fs) == 1 or fn[fs[0]].angle(fn[fs[1]], 0) > math.radians(28)
                if hard: chain.append((co[a], co[b], EDGE, sum((fn[i] for i in fs), Vector()).normalized()))
        # Smooth silhouette: zero crossing of n.v across each triangle
        cn = [nm @ Vector(c.vector) for c in me.corner_normals]
        for t in me.loop_triangles:
            P = [co[i] for i in t.vertices]; s = [cn[i].dot(eye - p) for i, p in zip(t.loops, P)]
            hit = [P[i].lerp(P[j], s[i] / (s[i] - s[j])) for i, j in ((0, 1), (1, 2), (2, 0)) if (s[i] > 0) != (s[j] > 0)]
            if len(hit) == 2 and (hit[0] - hit[1]).length > 1e-6: chain.append((*hit, OUTLINE, cn[t.loops[0]].normalized()))
        # Flat-faced profile edges of prismatic parts are already hard edges.
        yield from chain


def visible(p, eps, normal):
    d = eye - p; o = p + d.normalized() * eps + normal * eps * .5
    ok, loc, *_ = scene.ray_cast(bpy.context.evaluated_depsgraph_get(), o, d.normalized(), distance=d.length)
    return not ok


def export_lines():
    for o in list(scene.objects):
        if o.get("cutter"): o.hide_viewport = True
        for m in o.modifiers: m.show_viewport = False  # holes are too fine for the header scale
    for o in solid:  # welds and slender bars never hide linework
        if o.name.startswith(("weld", "bolting", "handrail", "post", "tread", "landing rail", "roof rail")): o.hide_viewport = True
    raw = [(c, [a, b], nv) for a, b, c, nv in linework()]
    for c, p in curves:
        for a, b in zip(p, p[1:]): raw.append((c, [a, b], Vector()))
    eps = half_h * .008; step = half_h * .03; segs = {0: [], 1: [], 2: [], 3: []}
    for c, (a, b), nv in raw:
        n = max(1, int((b - a).length / step))
        for i in range(n):
            p, q = a.lerp(b, i / n), a.lerp(b, (i + 1) / n)
            if c == AXIS or visible((p + q) / 2, eps, nv): segs[c].append((p, q))
    # Project to the picture plane only to drop duplicates and collinear points; the export stays 3D.
    def uv(p): d = p - target; k = dist / (dist - d.dot(CAM_DIR)); return (d.dot(right) * k / half_h, d.dot(upv) * k / half_h)
    out = []; seen = set()
    for c in (0, 1, 2, 3):
        key = lambda p: tuple(round(v / (half_h * .004)) for v in p)
        nodes, adj, used = {}, {}, set()
        for i, (p, q) in enumerate(segs[c]):
            a, b = key(p), key(q)
            if a == b: continue
            u, v = uv(p), uv(q); cell = tuple(sorted((tuple(round(t * 110) for t in u), tuple(round(t * 110) for t in v))))
            if cell[0] != cell[1] and cell in seen: continue
            seen.add(cell); nodes.setdefault(a, p); nodes.setdefault(b, q); adj.setdefault(a, set()).add(b); adj.setdefault(b, set()).add(a)
        def walk(a):
            line = [a]
            while True:
                nxt = [b for b in adj[line[-1]] if frozenset((line[-1], b)) not in used]
                if len(line) > 1 and len(nxt) > 1:
                    d0 = (nodes[line[-1]] - nodes[line[-2]]).normalized(); nxt.sort(key=lambda b: -(nodes[b] - nodes[line[-1]]).normalized().dot(d0))
                    if (nodes[nxt[0]] - nodes[line[-1]]).normalized().dot(d0) < .7: break
                if not nxt: break
                used.add(frozenset((line[-1], nxt[0]))); line.append(nxt[0])
            return line
        for a in sorted(adj, key=lambda k: len(adj[k]) != 1):
            while any(frozenset((a, b)) not in used for b in adj[a]):
                line = [nodes[k] for k in walk(a)]
                if len(line) > 1: out.append((c, simplify(line, uv, .0035)))
    keep = []
    for c, l in out:
        q = [uv(p) for p in l]; length = sum(math.dist(a, b) for a, b in zip(q, q[1:]))
        if length > .035: keep.append([c] + [round(t * 1000 / half_h) for p in l for t in (p - target)])
    data = {"camera": {"azimuth": round(AZIMUTH, 5), "elevation": round(ELEVATION, 5), "distance": round(dist / half_h, 3)},
            "extent": [round(max(abs(uv(p)[i]) for p in pts[::5]), 3) for i in (0, 1)], "lines": keep}
    with open(os.path.join(OUT, KIND + ".json"), "w") as f: json.dump(data, f, separators=(",", ":"))
    print(f"{KIND}: {len(keep)} polylines, {sum((len(k) - 1) // 3 for k in keep)} points")
    for o in solid:
        o.hide_viewport = False
        for m in o.modifiers: m.show_viewport = True


def simplify(l, uv, tol):
    if len(l) < 3: return l
    a, b = uv(l[0]), uv(l[-1]); dx, dy = b[0] - a[0], b[1] - a[1]; n = math.hypot(dx, dy)
    best, k = -1, 0
    for i in range(1, len(l) - 1):
        p = uv(l[i]); d = abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / n if n > 1e-9 else math.dist(p, a)
        if d > best: best, k = d, i
    return [l[0], l[-1]] if best < tol else simplify(l[:k + 1], uv, tol)[:-1] + simplify(l[k:], uv, tol)


# ---------------------------------------------------------------- studio
def studio():
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.angle = FOV; cam.data.clip_end = dist * 4; cam.data.clip_start = dist * .05
    cam.matrix_world = Matrix.Translation(eye) @ Matrix((right, upv, CAM_DIR)).transposed().to_4x4()
    S = half_h  # rig scales with the subject, so all three are lit identically
    floor = target.copy(); floor.z = 0
    world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
    n, l = world.node_tree.nodes, world.node_tree.links
    tc = n.new("ShaderNodeTexCoord"); sx = n.new("ShaderNodeSeparateXYZ"); rp = n.new("ShaderNodeValToRGB"); mr = n.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = -1
    l.new(tc.outputs["Generated"], sx.inputs[0]); l.new(sx.outputs[2], mr.inputs[0]); l.new(mr.outputs[0], rp.inputs[0]); l.new(rp.outputs[0], n["Background"].inputs[0])
    e = rp.color_ramp.elements
    e[0].position, e[0].color = .30, (.075, .078, .083, 1); e[1].position, e[1].color = 1, (.20, .206, .215, 1)
    for pos, v in ((.49, .075), (.52, .030), (.66, .075)): x = rp.color_ramp.elements.new(pos); x.color = (v, v * 1.02, v * 1.06, 1)

    def area(name, az, el, d, sx_, sy_, power, color=(1, 1, 1)):
        a = AZIMUTH + math.radians(az); el = math.radians(el)
        v = Vector((-math.sin(a) * math.cos(el), -math.cos(a) * math.cos(el), math.sin(el)))
        li = bpy.data.lights.new(name, "AREA"); li.shape = "RECTANGLE"; li.size, li.size_y = sx_ * S, sy_ * S; li.energy = power * S * S; li.color = color
        o = bpy.data.objects.new(name, li); scene.collection.objects.link(o); o.location = floor + Z * S * .8 + v * d * S; o.rotation_euler = v.to_track_quat("Z", "Y").to_euler(); o.visible_camera = False
    # Vertical shells seen from above mirror the floor, so its grey sets their mid-tone and the tall
    # strips shape them. A white floor flattens the tanks; no floor turns them black.
    area("key", 64, 16, 5.5, 2.4, 7.0, 430, (1, .985, .96))
    area("overhead", 10, 80, 5, 5.0, 2.4, 190)
    area("rim", -108, 6, 6, 1.4, 7.0, 250, (.93, .965, 1))
    area("fill", -30, 10, 8, 2.4, 6, 40, (.95, .97, 1))
    bpy.ops.mesh.primitive_plane_add(size=60 * S, location=(floor.x, floor.y, 0)); bpy.context.object.is_shadow_catcher = True; bpy.context.object.data.materials.append(M["floor"])
    r = scene.render; r.engine = "CYCLES"; r.film_transparent = True; r.resolution_x, r.resolution_y = WIDTH, HEIGHT; r.resolution_percentage = 40 if DRAFT else 100
    c = scene.cycles; c.samples = 32 if DRAFT else 256; c.use_denoising = True; c.max_bounces = 8; c.sample_clamp_indirect = 6; c.filter_width = 1.3
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for t in ("OPTIX", "CUDA"):
        try: prefs.compute_device_type = t; prefs.get_devices(); break
        except TypeError: pass
    for d in prefs.devices: d.use = d.type != "CPU"
    c.device = "GPU"; print(KIND, "render devices:", [d.name for d in prefs.devices if d.use])
    scene.view_settings.view_transform = "AgX"; scene.view_settings.look = "AgX - Medium High Contrast"; scene.view_settings.exposure = 0
    r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"; r.image_settings.color_depth = "8"
    r.filepath = os.path.join(OUT, KIND + ".png")
    bpy.ops.render.render(write_still=True)


os.makedirs(OUT, exist_ok=True)
export_lines()
if RENDER: studio()
