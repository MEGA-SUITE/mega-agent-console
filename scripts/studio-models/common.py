"""Geometry library for the 3D Engineering Studio models.

Everything is a closed solid in metres, Z up, so the browser's section view can paint the cut faces.
UVs are in metres (1 UV unit = 1 m) so every texture keeps one physical scale on every part.
Materials are only names here; src/studio/scene/materials.ts gives them their look.
"""
import json
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

TAU = math.tau
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
SHARP = math.radians(38)
# Blender Z-up -> glTF Y-up
TO_GLTF = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def _object(mesh, name, material):
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    mesh.materials.clear()
    mesh.materials.append(mat(material))
    return ob


def frame(origin, axis, up=None):
    """Matrix whose local +Z is `axis`; local +X is as close to `up` as possible."""
    z = Vector(axis).normalized()
    ref = Vector(up) if up is not None else (Z if abs(z.z) < 0.9 else X)
    x = (ref - z * ref.dot(z)).normalized()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = Vector(origin)
    return m


# ------------------------------------------------------------------ finishing
def finish(ob, cylinder=None):
    """Smooth shading with crisp edges; `cylinder`=(origin, axis) gives rolled plate exact radial normals."""
    me = ob.data
    me.shade_smooth()
    me.set_sharp_from_angle(angle=SHARP)
    mod = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    mod.weight = 90
    apply(ob)
    if cylinder:
        me = ob.data
        o, a = Vector(cylinder[0]), Vector(cylinder[1]).normalized()
        normals = [n.vector.copy() for n in me.corner_normals]
        for p in me.polygons:
            c = p.center - o
            radial = (c - a * c.dot(a)).normalized()
            facing = p.normal.dot(radial)
            if abs(facing) > 0.985 and abs(p.normal.dot(a)) < 0.03:
                sign = 1 if facing > 0 else -1
                for li in p.loop_indices:
                    v = me.vertices[me.loops[li].vertex_index].co - o
                    normals[li] = (v - a * v.dot(a)).normalized() * sign
        me.normals_split_custom_set(normals)
    return ob


def apply(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)


def bake(ob, m=None):
    """Move the object transform (and an optional extra one) into the mesh."""
    ob.data.transform((m or Matrix()) @ ob.matrix_basis)
    ob.matrix_basis = Matrix()
    return ob


def cut(ob, cutters):
    for c in cutters:
        mod = ob.modifiers.new("cut", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.solver = "EXACT"
        mod.object = c
    apply(ob)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    return ob


# ------------------------------------------------------------------ profiles
def fillet(points, r, steps=3):
    """Round every corner of a closed (a, b) polygon. `r` is one radius or one per point."""
    n, out = len(points), []
    radii = r if isinstance(r, (list, tuple)) else [r] * n
    for i, p in enumerate(points):
        p, a, b = Vector(p), Vector(points[i - 1]), Vector(points[(i + 1) % n])
        u, v = a - p, b - p
        rad = min(radii[i], u.length * 0.45, v.length * 0.45)
        if rad <= 1e-6 or p.y <= 1e-9:
            out.append(tuple(p))
            continue
        u.normalize(), v.normalize()
        angle = u.angle(v)
        if angle > math.radians(172):
            out.append(tuple(p))
            continue
        d = min(rad / math.tan(angle / 2), (a - p).length * 0.45, (b - p).length * 0.45)
        p0, p1 = p + u * d, p + v * d
        for k in range(steps + 1):
            t = k / steps
            out.append(tuple(p0 * (1 - t) ** 2 + p * 2 * t * (1 - t) + p1 * t ** 2))
    return out


def head_curve(radius, crown=1.0, knuckle=0.1, steps=10):
    """Torispherical meridian from the apex (s = depth, r = 0) to the tangent line (s = 0, r = radius)."""
    d = 2 * radius
    big, small = crown * d, knuckle * d
    alpha = math.asin((radius - small) / (big - small))
    depth = big - (big - small) * math.cos(alpha)
    pts = [(depth - big + big * math.cos(alpha * i / (steps * 2)), big * math.sin(alpha * i / (steps * 2))) for i in range(steps * 2 + 1)]
    cs, cr = 0.0, radius - small
    pts += [(cs + small * math.cos(alpha + (math.pi / 2 - alpha) * i / steps), cr + small * math.sin(alpha + (math.pi / 2 - alpha) * i / steps)) for i in range(1, steps + 1)]
    return pts, depth


def head_profile(radius, thk, straight=0.03):
    """Closed (s, r) section of a dished head: inside radius `radius`, tangent line at s = 0, dome towards +s."""
    inner, _ = head_curve(radius)
    outer = []
    for i, p in enumerate(inner):
        a, b = Vector(inner[max(0, i - 1)]), Vector(inner[min(len(inner) - 1, i + 1)])
        t = (b - a).normalized()
        nrm = Vector((-t.y, t.x)) if t.y < 0 else Vector((t.y, -t.x))
        if i == 0:
            nrm = Vector((1, 0))
        if i == len(inner) - 1:
            nrm = Vector((0, 1))
        outer.append((p[0] + nrm.x * thk, max(0.0, p[1] + nrm.y * thk)))
    return inner + [(-straight, radius), (-straight, radius + thk)] + outer[::-1]


# ------------------------------------------------------------------ solids
def revolve(profile, material, seg=96, m=None, name="rev", cylinder=False, edge=0.0, spun=False):
    """Closed (s, r) polygon turned about local Z (s along Z). `spun` keeps the grain circular, as on polished heads."""
    if edge:
        profile = fillet(profile, edge)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("uv")
    n = len(profile)
    ref = max(r for _, r in profile)
    length = [0.0]
    for i in range(n):
        a, b = profile[i], profile[(i + 1) % n]
        length.append(length[-1] + math.hypot(a[0] - b[0], a[1] - b[1]))
    rings = []
    for s, r in profile:
        if r < 1e-7:
            rings.append([bm.verts.new((0, 0, s))] * seg)
        else:
            rings.append([bm.verts.new((r * math.cos(TAU * k / seg), r * math.sin(TAU * k / seg), s)) for k in range(seg)])
    for i in range(n):
        j = (i + 1) % n
        if profile[i][1] < 1e-7 and profile[j][1] < 1e-7:
            continue
        # Flat rings map as a disc so brushing does not converge on the centre.
        flat = not spun and abs(profile[i][0] - profile[j][0]) < 0.25 * abs(profile[i][1] - profile[j][1])
        for k in range(seg):
            q = (k + 1) % seg
            ring = [(rings[i][k], k, i, length[i]), (rings[i][q], k + 1, i, length[i]), (rings[j][q], k + 1, j, length[i + 1]), (rings[j][k], k, j, length[i + 1])]
            uniq, seen = [], set()
            for e in ring:
                if e[0] not in seen:
                    seen.add(e[0]), uniq.append(e)
            f = bm.faces.new([e[0] for e in uniq])
            for loop, e in zip(f.loops, uniq):
                loop[uv].uv = (e[0].co.x, e[0].co.y) if flat else (TAU * e[1] / seg * ref, e[3])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me), bm.free()
    ob = _object(me, name, material)
    finish(ob, ((0, 0, 0), (0, 0, 1)) if cylinder else None)
    return bake(ob, m) if m else ob


def tube(r_in, r_out, z0, z1, material, seg=64, m=None, edge=0.001, cylinder=True, **k):
    return revolve([(z0, r_in), (z1, r_in), (z1, r_out), (z0, r_out)], material, seg, m, edge=edge, cylinder=cylinder, **k)


def rod(r, z0, z1, material, seg=24, m=None, edge=0.001, **k):
    return revolve([(z0, 0), (z1, 0), (z1, r), (z0, r)], material, seg, m, edge=[0, 0, edge, edge], **k)


def box_uv(me):
    # Curve conversion leaves a 0..1 layer behind; joined parts must share exactly one layer.
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    uv = me.uv_layers.new(name="uv").data
    for p in me.polygons:
        a = max(range(3), key=lambda i: abs(p.normal[i]))
        u, v = [(1, 2), (0, 2), (0, 1)][a]
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (c[u], c[v])


def circle(r, n=48, cx=0.0, cy=0.0, a0=0.0):
    return [(cx + r * math.cos(a0 + TAU * i / n), cy + r * math.sin(a0 + TAU * i / n)) for i in range(n)]


def bolt_circle(pcd, n, half=True):
    return [(pcd / 2 * math.cos(TAU * (i + (0.5 if half else 0)) / n), pcd / 2 * math.sin(TAU * (i + (0.5 if half else 0)) / n)) for i in range(n)]


def plate(outline, thk, material, holes=(), bevel=0.0015, m=None, name="plate", steps=2):
    """Flat plate in local XY from z = 0 to thk, rounded edges, any number of holes."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions, cu.fill_mode = "2D", "BOTH"
    for loop in [outline, *holes]:
        sp = cu.splines.new("POLY")
        sp.points.add(len(loop) - 1)
        for pt, (x, y) in zip(sp.points, loop):
            pt.co = (x, y, 0, 1)
        sp.use_cyclic_u = True
    cu.extrude = max(thk / 2 - bevel, 0)
    if bevel:
        cu.bevel_depth, cu.bevel_resolution, cu.offset = bevel, steps, -bevel
    tmp = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg), depsgraph=dg)
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me), bm.free()
    me.transform(Matrix.Translation((0, 0, thk / 2)))
    box_uv(me)
    ob = finish(_object(me, name, material))
    return bake(ob, m) if m else ob


def ring(r_out, r_in, thk, material, bolts=None, m=None, bevel=0.0015, seg=96):
    """Flat ring; bolts=(count, pcd, hole diameter)."""
    holes = [circle(r_in, seg)] if r_in else []
    if bolts:
        holes += [circle(bolts[2] / 2, 16, x, y) for x, y in bolt_circle(bolts[1], bolts[0])]
    return plate(circle(r_out, seg), thk, material, holes, bevel, m)


def rect(w, h, r=0.0, steps=5, cx=0.0, cy=0.0):
    if not r:
        return [(cx - w / 2, cy - h / 2), (cx + w / 2, cy - h / 2), (cx + w / 2, cy + h / 2), (cx - w / 2, cy + h / 2)]
    out = []
    for sx, sy, a in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for i in range(steps + 1):
            t = math.radians(a + 90 * i / steps)
            out.append((cx + sx * (w / 2 - r) + r * math.cos(t), cy + sy * (h / 2 - r) + r * math.sin(t)))
    return out


def box(sx, sy, sz, material, m=None, bevel=0.0015):
    return plate(rect(sx, sy), sz, material, bevel=bevel, m=m)


def sweep(path, material, section, closed=False, frames=None, name="sweep", m=None, up=Z):
    """Closed 2D section along a 3D path. frames = [(n1, n2)] per point, or a parallel frame from `up`."""
    pts = [Vector(p) for p in path]
    n, k = len(pts), len(section)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("uv")
    per = [0.0]
    for i in range(k):
        per.append(per[-1] + math.dist(section[i], section[(i + 1) % k]))
    rows, dist = [], [0.0]
    for i, p in enumerate(pts):
        a = pts[i - 1] if (i or closed) else p
        b = pts[(i + 1) % n] if (i < n - 1 or closed) else p
        t = (b - a).normalized()
        if frames:
            n1, n2 = frames[i]
        else:
            n1 = t.cross(up)
            n1 = n1.normalized() if n1.length > 1e-4 else t.cross(X).normalized()
            n2 = n1.cross(t).normalized()
            # keep the section width through mitred corners
            if 0 < i < n - 1 or closed:
                c = (p - a).normalized().dot(t)
                n1 = n1 / max(c, 0.5)
        rows.append([bm.verts.new(p + n1 * s[0] + n2 * s[1]) for s in section])
        dist.append(dist[-1] + (pts[(i + 1) % n] - p).length)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for q in range(k):
            w = (q + 1) % k
            f = bm.faces.new((rows[i][q], rows[j][q], rows[j][w], rows[i][w]))
            for loop, val in zip(f.loops, ((dist[i], per[q]), (dist[i + 1], per[q]), (dist[i + 1], per[q + 1]), (dist[i], per[q + 1]))):
                loop[uv].uv = val
    if not closed:
        bm.faces.new(rows[0]), bm.faces.new(rows[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me), bm.free()
    ob = finish(_object(me, name, material))
    return bake(ob, m) if m else ob


def pipe(path, r, material, seg=14, closed=False, m=None, up=Z):
    if closed:
        return sweep(path, material, circle(r, seg), True, m=m, up=up)
    # Carry one frame along the path, so an elbow never twists however it is oriented.
    pts = [Vector(p) for p in path]
    ts = [(pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(len(pts))]
    n1 = ts[0].orthogonal().normalized()
    frames = [(n1, n1.cross(ts[0]).normalized())]
    for a, b in zip(ts, ts[1:]):
        n1 = (a.rotation_difference(b) @ n1)
        n1 = (n1 - b * n1.dot(b)).normalized()
        frames.append((n1, n1.cross(b).normalized()))
    return sweep(pts, material, circle(r, seg), False, frames, m=m)


def arc_pts(center, a, b, r, t0, t1, n):
    c, a, b = Vector(center), Vector(a), Vector(b)
    return [c + a * (r * math.cos(t0 + (t1 - t0) * i / n)) + b * (r * math.sin(t0 + (t1 - t0) * i / n)) for i in range(n + 1)]


# ------------------------------------------------------------------ welds and wrapped plate
def butt_section(width, height):
    """Low crowned cap; the root is buried in the plate so the bead stays a closed solid."""
    top = [(width / 2 * math.cos(math.pi * i / 6), height * math.sin(math.pi * i / 6)) for i in range(7)]
    return top + [(-width / 2, -height), (width / 2, -height)]


def ring_weld(r, z, width=0.012, height=0.0022, seg=128, m=None, inside=False, material="weld"):
    s = -1 if inside else 1
    pts = [Vector((r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), z)) for i in range(seg)]
    frames = [(Z, Vector((p.x, p.y, 0)).normalized() * s) for p in pts]
    return sweep(pts, material, butt_section(width, height), True, frames, "weld", m)


def seam_weld(r, z0, z1, angle, width=0.012, height=0.0022, m=None):
    d = Vector((math.cos(angle), math.sin(angle), 0))
    t = Vector((-math.sin(angle), math.cos(angle), 0))
    return sweep([d * r + Z * z0, d * r + Z * z1], "weld", butt_section(width, height), False, [(t, d)] * 2, "weld", m)


def on_cylinder(R, u, v, h):
    """Unrolled position (u along the circumference, v along the axis) at height h over radius R, about +X."""
    a = u / R
    return Vector(((R + h) * math.cos(a), (R + h) * math.sin(a), v))


def fillet_weld(R, r, leg=0.009, seg=72, m=None):
    """Bead where a pipe of radius r meets a cylinder of radius R (axis local Z, pipe along local +X)."""
    pts, frames = [], []
    for i in range(seg):
        t = TAU * i / seg
        y, z = r * math.cos(t), r * math.sin(t)
        x = math.sqrt(R * R - y * y)
        nrm = Vector((x, y, 0)).normalized()
        out = Vector((0, math.cos(t), math.sin(t)))
        tangent = (out - nrm * out.dot(nrm)).normalized()
        pts.append(Vector((x, y, z))), frames.append((tangent, nrm))
    s = [(leg, -leg * 0.3), (leg * 1.05, leg * 0.12), (leg * 0.68, leg * 0.48), (leg * 0.4, leg * 0.78), (leg * 0.1, leg * 1.1), (-leg * 0.3, leg * 1.1), (-leg * 0.3, -leg * 0.3)]
    return sweep(pts, "weld", s, True, frames, "fillet", m)


def flat_fillet(r, z, leg=0.008, seg=64, m=None, up=1):
    """Fillet weld between a pipe (axis local Z, radius r) and a flat plate at z."""
    pts = [Vector((r * math.cos(TAU * i / seg), r * math.sin(TAU * i / seg), z)) for i in range(seg)]
    frames = [(Vector((p.x, p.y, 0)).normalized(), Z * up) for p in pts]
    s = [(leg, -leg * 0.2), (leg * 1.05, leg * 0.1), (leg * 0.62, leg * 0.5), (leg * 0.1, leg * 1.05), (-leg * 0.2, leg), (-leg * 0.2, -leg * 0.2)]
    return sweep(pts, "weld", s, True, frames, "fillet", m)


def wrapped(R, thk, outer, inner, material, m=None, seg=64, rings=5, weld=0.0, cx=0.0):
    """Plate rolled onto a cylinder of radius R: outer(t) and inner(t) give the unrolled outline radius."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("uv")
    ch = min(thk * 0.35, 0.002)
    top, bot = [], []
    for j in range(rings + 1):
        f = j / rings
        rt, rb = [], []
        for i in range(seg):
            t = TAU * i / seg
            a, b = inner(t), outer(t)
            r = a + (b - a) * f
            rt.append((r * math.cos(t), r * math.sin(t)))
            rb.append((r * math.cos(t), r * math.sin(t)))
        top.append(rt), bot.append(rb)
    def loops(row, h, shrink=0.0):
        out = []
        for u, v in row:
            l = math.hypot(u, v) or 1
            out.append(bm.verts.new(on_cylinder(R, u * (1 - shrink / l) + cx, v * (1 - shrink / l), h)))
        return out
    grid = [loops(bot[-1], -0.0005), loops(top[-1], thk - ch), loops(top[-1], thk, ch)]
    grid += [loops(top[j], thk) for j in range(rings - 1, -1, -1)]
    grid += [loops(bot[0], -0.0005)] + [loops(bot[j], -0.0005) for j in range(1, rings)]
    flat = [bot[-1], top[-1], top[-1]] + [top[j] for j in range(rings - 1, -1, -1)] + [bot[0]] + [bot[j] for j in range(1, rings)]
    n = len(grid)
    for j in range(n):
        q = (j + 1) % n
        for i in range(seg):
            w = (i + 1) % seg
            f = bm.faces.new((grid[j][i], grid[j][w], grid[q][w], grid[q][i]))
            for loop, val in zip(f.loops, (flat[j][i], flat[j][w], flat[q][w], flat[q][i])):
                loop[uv].uv = val
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("pad")
    bm.to_mesh(me), bm.free()
    obs = [finish(_object(me, "pad", material))]
    if weld:
        pts, frames = [], []
        for i in range(seg):
            t = TAU * i / seg
            r = outer(t)
            p = on_cylinder(R, r * math.cos(t) + cx, r * math.sin(t), 0)
            q = on_cylinder(R, r * 1.01 * math.cos(t) + cx, r * 1.01 * math.sin(t), 0)
            pts.append(p), frames.append(((q - p).normalized(), Vector((p.x, p.y, 0)).normalized()))
        s = [(weld, -weld * 0.2), (weld * 1.03, weld * 0.1), (weld * 0.6, weld * 0.55), (weld * 0.05, weld), (-weld * 0.3, weld * 0.9), (-weld * 0.3, -weld * 0.2)]
        obs.append(sweep(pts, "weld", s, True, frames, "padweld"))
    if m:
        for o in obs:
            bake(o, m)
    return obs


def rounded_rect(w, h, r):
    """Polar radius of a rounded rectangle, for wrapped()."""
    def f(t):
        c, s = abs(math.cos(t)), abs(math.sin(t))
        lo, hi = 0.0, w + h
        for _ in range(40):
            mid = (lo + hi) / 2
            x, y = mid * c, mid * s
            dx, dy = x - (w / 2 - r), y - (h / 2 - r)
            inside = (x <= w / 2 and y <= h / 2) and not (dx > 0 and dy > 0 and math.hypot(dx, dy) > r)
            lo, hi = (mid, hi) if inside else (lo, mid)
        return lo
    return f


# ------------------------------------------------------------------ fasteners
def nut(d, m=None, material="fastener"):
    """Heavy hex nut, bore along Z, from z = 0 to 0.95 d, chamfered like a real one."""
    af, h = 1.6 * d, 0.95 * d
    ob = plate(circle(af / math.sqrt(3), 6), h, material, [circle(d / 2, 20)], bevel=0.0)
    c = af / 2
    cone = revolve([(-0.01, 0), (h + 0.01, 0), (h + 0.01, c * 0.93), (h, c * 0.97), (h - 0.13 * d, c * 1.2), (0.13 * d, c * 1.2), (0, c * 0.97), (-0.01, c * 0.93)], material, 48)
    mod = ob.modifiers.new("i", "BOOLEAN")
    mod.operation, mod.solver, mod.object = "INTERSECT", "EXACT", cone
    apply(ob)
    bpy.data.objects.remove(cone, do_unlink=True)
    box_uv(ob.data)
    finish(ob)
    return bake(ob, m) if m else ob


def stud(d, z0, z1, threads=0.05, m=None, material="fastener"):
    """Threaded rod: real thread relief at both ends, plain in the middle where it is never seen."""
    p, r = max(0.003, d * 0.13), d / 2
    prof = [(z0, 0), (z1, 0), (z1, r * 0.82)]
    z = z1 - 0.12 * d
    while z > z1 - threads:
        prof += [(z, r), (z - p / 2, r * 0.87)]
        z -= p
    z = z0 + threads
    while z > z0 + 0.12 * d:
        prof += [(z, r), (z - p / 2, r * 0.87)]
        z -= p
    prof.append((z0, r * 0.82))
    return revolve(prof, material, 16, m)


# ------------------------------------------------------------------ nozzles
# nominal size: pipe OD, flange OD, thickness, PCD, bolts, hole, raised face OD (class 150 envelope proportions, metres)
FLANGES = {
    25: (0.0334, 0.108, 0.0143, 0.0794, 4, 0.0159, 0.0508),
    50: (0.0603, 0.152, 0.0191, 0.1207, 4, 0.0191, 0.0921),
    80: (0.0889, 0.190, 0.0239, 0.1524, 4, 0.0191, 0.127),
    100: (0.1143, 0.229, 0.0239, 0.1905, 8, 0.0191, 0.1572),
    150: (0.1683, 0.279, 0.0254, 0.2413, 8, 0.0222, 0.2159),
    200: (0.2191, 0.343, 0.0286, 0.2985, 8, 0.0222, 0.2699),
    250: (0.273, 0.406, 0.0302, 0.362, 12, 0.0254, 0.3238),
    500: (0.508, 0.698, 0.0429, 0.635, 20, 0.0318, 0.5842),
    600: (0.6096, 0.813, 0.0477, 0.7493, 20, 0.0349, 0.6922),
}


def nozzle(nb, start, face, material="ss_pipe", wall=None, flange_material="ss_machined"):
    """Weld-neck nozzle along local Z: neck from `start` (inside the wall) to the flange face at `face`."""
    od, fod, ft, pcd, n, hole, rf = FLANGES[nb]
    ro = od / 2
    ri = ro - (wall or max(0.0045, od * 0.035))
    hub = min(ft * 1.9, (face - start) * 0.45)
    back = face - 0.0016 - ft
    obs = [
        tube(ri, ro, start, back - hub, material, 48),
        # hub taper, then the raised face; the bolted ring is a separate drilled plate
        revolve([(back - hub, ri), (face, ri), (face, rf / 2), (face - 0.0016, rf / 2 + 0.0004), (back + ft * 0.4, rf / 2), (back, ro + ft * 0.55), (back - hub * 0.25, ro + ft * 0.42), (back - hub, ro)], flange_material, 64, edge=0.0012),
        ring(fod / 2, ro + 0.001, ft, flange_material, (n, pcd, hole), Matrix.Translation((0, 0, back))),
        ring_weld(ro, back - hub, 0.009, 0.0018, 64),
    ]
    return obs


def blind(nb, material="ss_machined"):
    """Blind cover standing on z = 0 (the gasket face), growing along +Z."""
    _, fod, ft, pcd, n, hole, rf = FLANGES[nb]
    return [ring(fod / 2, 0, ft, material, (n, pcd, hole), Matrix.Translation((0, 0, 0.0016)), 0.002), rod(rf / 2, 0, 0.004, material, 64)]


def gasket(nb, thk=0.0035):
    od, _, _, _, _, _, rf = FLANGES[nb]
    return ring(rf / 2 - 0.002, od / 2 + 0.004, thk, "gasket", bevel=0.0006)


# ------------------------------------------------------------------ assembly manifest
class Assembly:
    """Collects components, their place in the tree and how they move apart."""

    def __init__(self, key, title, summary):
        self.key, self.title, self.summary = key, title, summary
        self.groups, self.parts, self.stages, self.moves, self.presets = [], [], [], {}, {}

    def group(self, gid, label):
        self.groups.append({"id": gid, "label": label})

    def stage(self, at, label, text):
        self.stages.append({"at": at, "label": label, "text": text})

    def part(self, pid, label, group, objects, text, move=None, follows=None, joint="fixed", instances=None, unit=None, inside=False):
        """move=(direction, distance, start, end) on the 0..1 slider; follows adds another part's movement."""
        obs = objects if isinstance(objects, list) else [objects]
        flat = []
        for o in obs:
            flat += o if isinstance(o, list) else [o]
        ob = join(flat, pid)
        moves = list(self.moves.get(follows, []))
        for mv in ([] if not move else move if isinstance(move, list) else [move]):
            d = (TO_GLTF.to_3x3() @ Vector(mv[0]).normalized())
            moves.append({"dir": [round(c, 5) for c in d], "dist": round(mv[1], 4), "from": mv[2], "to": mv[3]})
        self.moves[pid] = moves
        entry = {"id": pid, "label": label, "group": group, "text": text, "joint": joint, "moves": moves}
        if inside:
            entry["inside"] = True
        if instances:
            entry["unit"] = unit or label
            entry["instances"] = []
            for mtx in instances:
                g = TO_GLTF @ mtx @ TO_GLTF.inverted()
                loc, rot, _ = g.decompose()
                entry["instances"].append([round(v, 5) for v in (*loc, rot.x, rot.y, rot.z, rot.w)])
        self.parts.append(entry)
        return ob

    def export(self, out, manifest_dir):
        os.makedirs(out, exist_ok=True), os.makedirs(manifest_dir, exist_ok=True)
        keep = {p["id"] for p in self.parts}
        for ob in list(bpy.data.objects):
            if ob.name not in keep:
                raise SystemExit(f"stray object {ob.name}")
            if [l.name for l in ob.data.uv_layers] != ["uv"]:
                raise SystemExit(f"stray object uv layers on {ob.name}: {[l.name for l in ob.data.uv_layers]}")
        tris = {}
        for ob in bpy.data.objects:
            ob.data.calc_loop_triangles()
            tris[ob.name] = len(ob.data.loop_triangles)
        bpy.ops.export_scene.gltf(filepath=os.path.join(out, f"{self.key}.glb"), export_format="GLB", export_yup=True, export_apply=False,
                                  export_materials="EXPORT", export_animations=False, export_extras=False, export_normals=True, export_texcoords=True)
        data = {"key": self.key, "title": self.title, "summary": self.summary, "groups": self.groups, "stages": self.stages, "parts": self.parts}
        with open(os.path.join(manifest_dir, f"{self.key}.json"), "w", encoding="utf-8", newline="\n") as f:
            json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
            f.write("\n")
        drawn = sum(tris[p["id"]] * len(p.get("instances", [1])) for p in self.parts)
        print(f"EXPORT {self.key}: {len(self.parts)} parts, {sum(tris.values())} unique tris, {drawn} drawn")
        for k, v in sorted(tris.items(), key=lambda kv: -kv[1])[:8]:
            print("  ", k, v)


def join(obs, name):
    """One mesh per component, one primitive per material, custom normals kept."""
    if len(obs) == 1:
        obs[0].name = name
        return obs[0]
    for o in obs:
        if o.matrix_basis != Matrix():
            if o.data.users > 1:
                o.data = o.data.copy()
            bake(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    obs[0].name = name
    return obs[0]


def linked(ob, m):
    """Second object on the same mesh (exported once)."""
    o = bpy.data.objects.new(ob.name, ob.data)
    bpy.context.scene.collection.objects.link(o)
    o.matrix_basis = m
    return o


def text_plate(lines, width, height, m, plate_material="nameplate", ink="nameplate_ink", thk=0.002):
    """Etched plate with rivets. Text is descriptive only: no ratings, no serial numbers."""
    obs = [plate(rect(width, height, 0.006), thk, plate_material, bevel=0.0005, m=m)]
    border = rect(width - 0.012, height - 0.012, 0.004)
    inner = rect(width - 0.015, height - 0.015, 0.003)
    obs.append(plate(border, 0.0004, ink, [inner], 0, m @ Matrix.Translation((0, 0, thk))))
    for text, size, y in lines:
        cu = bpy.data.curves.new("t", "FONT")
        cu.body, cu.size, cu.align_x, cu.align_y, cu.extrude, cu.resolution_u = text, size, "CENTER", "CENTER", 0.0002, 2
        t = bpy.data.objects.new("t", cu)
        bpy.context.scene.collection.objects.link(t)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(t.evaluated_get(dg), depsgraph=dg)
        bpy.data.objects.remove(t, do_unlink=True)
        me.transform(m @ Matrix.Translation((0, y, thk + 0.0002)))
        box_uv(me)
        obs.append(_object(me, "t", ink))
    for sx in (-1, 1):
        for sy in (-1, 1):
            obs.append(revolve([(0, 0), (0.0022, 0), (0.0015, 0.002), (0, 0.003)], "fastener", 12, m @ Matrix.Translation((sx * (width / 2 - 0.009), sy * (height / 2 - 0.009), thk))))
    return obs
