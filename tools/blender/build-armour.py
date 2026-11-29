# Armour and clothes as costume (2026-11-29; the user: "We also need to improve Armour/clothing to match REAL star wars aesthetics", and then "Continue converting
# the full costume ... set"). Kits in the films' manner, original designs, not copies of any one costume:
#   trooper    white plastoid plates over a black bodyglove, a helmet with a brow over two dark lenses that sweep down and out and a down-turned grille
#   mando      Mandalorian-style armour: two chest plates and an abdomen plate, a back plate, rounded pauldrons, vambraces with their gadgets, thigh and shin plates,
#              knee pads, a belt of pouches and a kama behind; a helmet with a T of a visor, cheek lines, ear caps and a rangefinder
#   merc       the same plates under a bounty hunter's helmet: a wrap-around visor slit, a respirator, an antenna
#   pilot      a Rebel pilot's flight suit: a ribbed flak vest, the chest box of the life support, harness straps, boots; an open-faced helmet with a crest, a visor
#              pushed up, ear cups and a microphone
#   tiepilot   an Imperial pilot's: the chest box and its ribbed hoses, harness, boots; a helmet with large wedge lenses, a crest and a breather
#   imperial   an officer's uniform: the tunic's flap and high collar, the rank plaque and code cylinders, a black belt, breeches flaring at the thigh, tall boots;
#              the cap
#   jedi       robes: the wrapped front of the tunic, tabards over the shoulders, the obi and a belt of pouches over it, wide sleeves, boots
#   rebel      a Rebel trooper's: a padded vest of pouches, a belt, boots; an open helmet whose rim flares at the sides and back
#   smuggler   an open vest over a shirt with a collar, a gun belt slung low on the right hip with a holster tied to the thigh, stripes down the trousers, boots
#   spacer     a jacket: a standing collar, a zip, patches on the shoulders and pockets, cuffs, knee pads, a belt of pouches, boots
#
# Run headless:  blender --background --python tools/blender/build-armour.py -- <out-dir> [--lo]
# It writes <out-dir>/armour.glb (armour.lo.glb with --lo, fewer faces): for each kit and each sculpted part of a person (tools/blender/build-body.py,
# imported for its parts) the kit's pieces in that part's own frame, so that models.tsx `buildHumanoid` fits them to a pose exactly as it fits the part
# (interiors/body.ts): `kit_<kit>_<part>`, the parts torso, arm, fore, thigh, shin (and thighR, a piece for the right leg only), and the helmet (or cap) in the
# head's frame (the skull 0.100 by 0.118 by 0.112 about its middle).
# A plate is laid on the part itself: its inner face is found by rays cast in at the part's surface, a few millimetres off it, then given a thickness and a
# skirt down to the surface. Per vertex: `_REGION` (REGIONS below) and `_AO` (occlusion against the part it lies on). Original shapes: CC0.
import bpy, bmesh, math, sys, os, importlib.util
from mathutils import Vector, Matrix, bvhtree
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from shape import P, OUT, HI, occlusion, smooth  # noqa: E402

_spec = importlib.util.spec_from_file_location("bodyparts", os.path.join(HERE, "build-body.py"))
body = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(body)

D = math.radians
ROWS = 1.0 if HI else 0.5
# What a region is drawn in (models.tsx `costumeDress`): 0 the kit's own colour (the plate; a garment's colour, the top's on the trunk and arms, the bottom's
# on the legs), 1 the dark of lenses, gaps, gloves and boots, 2 the grey metal of fittings, 3 the second colour (a vest, a tabard, a helmet's paint), 4 leather
# (belts, pouches, straps, holsters), 5 a trim (the stripe down a smuggler's trousers), 6 7 8 small lights, red, blue and yellow
REGIONS = {"plate": 0, "dark": 1, "metal": 2, "second": 3, "leather": 4, "trim": 5, "red": 6, "blue": 7, "yellow": 8}


def tree_of(ob):
    me = ob.data
    return bvhtree.BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])


def surface(tree, y, a, cz=0.0, fallback=0.05):
    """the radius of the part's surface at height y (the code's axes) and angle a about its axis (0 its +x side, 90 degrees its front)"""
    d = Vector((math.cos(a), 0.0, math.sin(a)))
    origin = P(d.x * 0.6, y, d.z * 0.6 + cz)
    loc, nor, idx, dist = tree.ray_cast(origin, P(-d.x, 0, -d.z), 1.2)
    return 0.6 - dist if loc is not None else fallback


def at_surface(tree, y, a, out, cz=0.0):
    """the point `out` beyond the part's surface at height y and angle a"""
    r = surface(tree, y, a, cz) + out
    return (math.cos(a) * r, y, math.sin(a) * r + cz)


def plate(name, tree, ylo, yhi, a0, a1, offset, rows=10, cols=14, region=0, cz=0.0, thick=0.0045, bevel=0.0013, flare=None, wrap=False):
    """a plate over the part: rows from its lower edge (ylo(a), radians) to its upper (yhi(a)), columns from a0(s) to a1(s) (s 0 at the lower edge, 1 at the
    upper); its outer face `offset` + `thick` off the surface (more by `flare(s)`), and round its edge a skirt down to `offset` (the inner face is never seen
    against the body, and was half the triangles; `bevel` is unused)"""
    rows = max(2, int(rows * ROWS + 0.5))
    cols = max(3, int(cols * ROWS + 0.5))
    bm = bmesh.new()
    grid = []
    last = 0.05
    for i in range(rows + 1):
        s = i / rows
        ring = []
        aa0 = a0(s) if callable(a0) else a0
        aa1 = a1(s) if callable(a1) else a1
        for j in range(cols + (0 if wrap else 1)):
            t = j / cols
            a = aa0 + (aa1 - aa0) * t
            y = (ylo(a) if callable(ylo) else ylo) + ((yhi(a) if callable(yhi) else yhi) - (ylo(a) if callable(ylo) else ylo)) * s
            r = surface(tree, y, a, cz, last)
            last = r
            rr = r + offset + (flare(s) if flare else 0.0)
            ring.append((bm.verts.new(P(math.cos(a) * (rr + thick), y, math.sin(a) * (rr + thick) + cz)), P(math.cos(a) * rr, y, math.sin(a) * rr + cz)))
        grid.append(ring)
    n = len(grid[0])
    for i in range(rows):
        for j in range(n if wrap else n - 1):
            jj = (j + 1) % n
            bm.faces.new((grid[i][j][0], grid[i][jj][0], grid[i + 1][jj][0], grid[i + 1][j][0]))
    # the skirt: round the edge (the bottom row, the far column, the top row back, the near column back; a band only its two rings), down to the inner face
    if wrap:
        loops = [[grid[0][j] for j in range(n)] + [grid[0][0]], [grid[rows][j] for j in range(n - 1, -1, -1)] + [grid[rows][n - 1]]]
    else:
        loop = [grid[0][j] for j in range(n)] + [grid[i][n - 1] for i in range(1, rows + 1)] + [grid[rows][j] for j in range(n - 2, -1, -1)] + [grid[i][0] for i in range(rows - 1, -1, -1)]
        loops = [loop]
    for loop in loops:
        inner = [bm.verts.new(q) for (_, q) in loop]
        for k in range(len(loop) - 1):
            bm.faces.new((loop[k][0], inner[k], inner[k + 1], loop[k + 1][0]))
    # (the faces' normals out from the axis)
    bm.normal_update()
    out_ = 0.0
    for f in bm.faces:
        c = f.calc_center_median()
        radial = Vector((c.x, c.y - (-cz), 0.0))
        out_ += f.normal.dot(radial)
    if out_ < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return _object(name, bm, region)


def band(name, tree, ylo, yhi, offset, region=0, thick=0.004, cols=24, rows=2, cz=0.0, flare=None):
    """all round the part: a belt, a collar, a boot's shaft"""
    return plate(name, tree, ylo, yhi, 0.0, D(360), offset, rows=rows, cols=cols, region=region, wrap=True, thick=thick, cz=cz, flare=flare)


def strip(name, tree, a_lo, a_hi, ylo, yhi, width, offset, region=4, rows=8, thick=0.003, cz=0.0):
    """a strap over the part from angle a_lo at its lower end (ylo) to a_hi at its upper (yhi), `width` (radians) across"""
    return plate(name, tree, ylo, yhi, lambda s: a_lo + (a_hi - a_lo) * s - width / 2, lambda s: a_lo + (a_hi - a_lo) * s + width / 2, offset, rows=rows, cols=2, region=region, thick=thick, cz=cz)


def _object(name, bm, region):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    tag(ob, region)
    return ob


def tag(ob, region):
    a = ob.data.attributes.get("_REGION") or ob.data.attributes.new("_REGION", "FLOAT", "POINT")
    for i in range(len(ob.data.vertices)):
        a.data[i].value = float(region)


def box(name, c, size, region=0, rot=(0, 0, 0), bevel=0.0):
    """a small box in the code's axes (a belt's box, a buckle, a vent), its edges rounded"""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    rx, ry, rz = rot
    m = Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rz, 4, "Z")
    for v in bm.verts:
        p = m @ v.co
        v.co = P(p.x + c[0], p.y + c[1], p.z + c[2])
    ob = _object(name, bm, region)
    if bevel > 0:
        _select(ob)
        b = ob.modifiers.new("round", "BEVEL")
        b.width = bevel
        b.segments = 1
        bpy.ops.object.modifier_apply(modifier="round")
        tag(ob, region)
    return ob


def ellipsoid(name, c, r, region=0, rot=(0, 0, 0), seg=(8, 6), keep=None):
    """an ellipsoid in the code's axes (a lens, an ear's disc), the vertices `keep` says no to taken away"""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg[0] if HI else max(6, seg[0] // 2), v_segments=seg[1] if HI else max(4, seg[1] // 2), radius=1.0)
    rx, ry, rz = rot
    m = Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(ry, 4, "Y") @ Matrix.Rotation(rz, 4, "Z")
    for v in bm.verts:
        p = Vector((v.co.x * r[0], v.co.z * r[1], -v.co.y * r[2]))
        p = m @ p
        v.co = P(p.x + c[0], p.y + c[1], p.z + c[2])
    if keep:
        gone = [v for v in bm.verts if not keep(v.co.x, v.co.z, -v.co.y)]
        bmesh.ops.delete(bm, geom=gone, context="VERTS")
    return _object(name, bm, region)


def tube(name, pts, r, region=1, seg=None, ribs=0.0, rings=0):
    """a tube along the points (the code's axes; Catmull-Rom between them), `r` or r(t), ribbed `ribs` deep `rings` times along it; its ends closed"""
    seg = seg or (8 if HI else 5)
    dense = []
    n = len(pts)
    for i in range(n - 1):
        a, b, c, d = pts[max(0, i - 1)], pts[i], pts[i + 1], pts[min(n - 1, i + 2)]
        k = 6 if rings else 3
        for j in range(k):
            t = j / k
            dense.append(Vector(tuple(0.5 * ((2 * b[m]) + (-a[m] + c[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (-a[m] + 3 * b[m] - 3 * c[m] + d[m]) * t ** 3) for m in range(3))))
    dense.append(Vector(pts[-1]))
    bm = bmesh.new()
    rings_ = []
    m_ = len(dense)
    for i, p in enumerate(dense):
        T = (dense[min(i + 1, m_ - 1)] - dense[max(i - 1, 0)]).normalized()
        up = Vector((0, 1, 0)) if abs(T.y) < 0.9 else Vector((1, 0, 0))
        N = T.cross(up).normalized()
        B = T.cross(N).normalized()
        t = i / max(1, m_ - 1)
        rr = (r(t) if callable(r) else r) * (1.0 + ribs * math.cos(t * rings * 2 * math.pi)) if rings else (r(t) if callable(r) else r)
        rings_.append([bm.verts.new(P(*(p + N * (rr * math.cos(2 * math.pi * k / seg)) + B * (rr * math.sin(2 * math.pi * k / seg))))) for k in range(seg)])
    for ra, rb in zip(rings_, rings_[1:]):
        for k in range(seg):
            l = (k + 1) % seg
            bm.faces.new((ra[k], ra[l], rb[l], rb[k]))
    for ring in (rings_[0], rings_[-1]):
        bm.faces.new(ring if ring is rings_[-1] else list(reversed(ring)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _object(name, bm, region)


def lathe(name, profile, region=0, a0=0.0, a1=2 * math.pi, segs=None, sx=1.0, sz=1.0, cy=0.0, cz=0.0, solid=0.0):
    """a surface of revolution about the y axis through the profile [(r, y), ...], scaled sx and sz across, from a0 to a1 (radians, 0 the +x side); given a
    thickness if `solid` (a sleeve seen from within too)"""
    whole = abs(a1 - a0 - 2 * math.pi) < 1e-6
    n = segs or (28 if HI else 16)
    if not whole:
        n = max(4, int(n * (a1 - a0) / (2 * math.pi)) + 2)
    cols = n if whole else n + 1
    bm = bmesh.new()
    rings = []
    for (r, y) in profile:
        rings.append([bm.verts.new(P(math.cos(a0 + (a1 - a0) * j / n) * r * sx, y + cy, math.sin(a0 + (a1 - a0) * j / n) * r * sz + cz)) for j in range(cols)])
    for ra, rb in zip(rings, rings[1:]):
        for j in range(n):
            jj = (j + 1) % cols if whole else j + 1
            bm.faces.new((ra[j], ra[jj], rb[jj], rb[j]))
    # (the faces out from the axis)
    bm.normal_update()
    out_ = sum(f.normal.dot(Vector((f.calc_center_median().x, f.calc_center_median().y - (-cz), 0.0))) for f in bm.faces)
    if out_ < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    ob = _object(name, bm, region)
    if solid:
        _select(ob)
        m = ob.modifiers.new("solid", "SOLIDIFY")
        m.thickness = solid
        m.offset = -1.0
        m.use_rim = True
        bpy.ops.object.modifier_apply(modifier="solid")
        tag(ob, region)
    return ob


def shell(name, fn, keep, segs=(32, 20), rim=0.005, region=0):
    """a helmet's shell: a unit sphere through fn(dx, dy, dz) -> (x, y, z) (the code's axes), the vertices keep(dx, dy, dz) says no to taken away and the open
    edge turned in by `rim` toward the head's upright axis"""
    bm = bmesh.new()
    u, v = segs if HI else (max(16, segs[0] * 2 // 3), max(10, segs[1] * 2 // 3))
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0)
    gone = []
    for vert in bm.verts:
        dx, dy, dz = vert.co.x, vert.co.z, -vert.co.y
        if not keep(dx, dy, dz):
            gone.append(vert)
            continue
        vert.co = P(*fn(dx, dy, dz))
    bmesh.ops.delete(bm, geom=gone, context="VERTS")
    edge = [e for e in bm.edges if e.is_boundary]
    if edge and rim:
        made = bmesh.ops.extrude_edge_only(bm, edges=edge)
        for vv in [g for g in made["geom"] if isinstance(g, bmesh.types.BMVert)]:
            c = Vector((vv.co.x, vv.co.y, 0.0))
            if c.length > 1e-6:
                vv.co -= c.normalized() * rim
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # (outward on the whole: recalc can turn an open shell inside out)
    bm.normal_update()
    if sum(f.normal.dot(f.calc_center_median()) for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    return _object(name, bm, region)


def _select(ob):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)


def join_all(obs, name):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = obs[0]
    ob.name = name
    ob.data.name = name
    return ob


def mirrored(make):
    """make(s) for s = 1 (the figure's left, +x) and -1 (its right)"""
    return [p for s in (1, -1) for p in make(s)]


def lr(a, s):
    """an angle on the figure's left (a < 90 degrees, +x) mirrored to its right for s = -1"""
    return a if s > 0 else D(180) - a


# ---- Shared pieces ----------------------------------------------------------------------------------------------------------------------------------
def belt(t, y0, y1, offset, region=4, buckle=2, pouches=(D(48), D(132), D(228), D(312)), pouch=(0.032, 0.036, 0.02), thick=0.005):
    """a belt all round the hips, a buckle in front, pouches along it"""
    out = [band("belt", t, y0, y1, offset, region, thick=thick)]
    ym = (y0 + y1) / 2
    rb = surface(t, ym, D(90)) + offset + thick
    out.append(box("buckle", (0.0, ym, rb + 0.004), (0.042, (y1 - y0) * 1.25, 0.008), buckle))
    for a in pouches:
        rr = surface(t, ym, a) + offset + thick + pouch[2] / 2
        out.append(box("pouch", (math.cos(a) * rr, ym - 0.004, math.sin(a) * rr), pouch, region, rot=(0, -(a - D(90)), 0)))
    return out


def boots(t, top=-0.075, region=1, offset=0.005, cuff=True):
    """a boot's shaft from the ankle to `top`, a cuff round its top"""
    out = [band("boot", t, -0.214, top, offset, region, thick=0.003, rows=4)]
    if cuff:
        out.append(band("cuff", t, top - 0.012, top + 0.004, offset + 0.003, region, thick=0.003))
    return out


# ---- The trooper ----------------------------------------------------------------------------------------------------------------------------------
def trooper_torso(torso):
    t = tree_of(torso)
    side = lambda a: abs(a - D(90)) / D(70)
    pieces = [
        # the chest: its lower edge rising to a point in the middle, its upper following the slope of the shoulders
        plate("chest", t, lambda a: 0.203 + 0.014 * max(0.0, 1 - side(a)), lambda a: 0.372 - 0.03 * side(a) ** 2, D(22), D(158), 0.011, rows=7, cols=12),
        # three plates over the belly, the bodyglove showing between them
        plate("ab1", t, 0.150, 0.186, D(42), D(138), 0.009, rows=2, cols=8, thick=0.004),
        plate("ab2", t, 0.108, 0.143, D(44), D(136), 0.009, rows=2, cols=8, thick=0.004),
        plate("ab3", t, 0.066, 0.101, D(48), D(132), 0.009, rows=2, cols=8, thick=0.004),
        # the back and the kidneys
        plate("back", t, lambda a: 0.182 + 0.01 * abs(a - D(270)) / D(70), lambda a: 0.368 - 0.035 * (abs(a - D(270)) / D(70)) ** 2, D(200), D(340), 0.012, rows=6, cols=10),
        plate("kidney", t, 0.045, 0.152, D(218), D(322), 0.01, rows=3, cols=7),
        # the belt, all round, over the hips
        plate("belt", t, -0.030, 0.021, 0.0, D(360), 0.017, rows=2, cols=22, wrap=True, thick=0.005),
        # the codpiece, narrowing to the crotch
        plate("cod", t, -0.112, -0.034, lambda s: D(62) + D(14) * (1 - s), lambda s: D(118) - D(14) * (1 - s), 0.012, rows=4, cols=6),
    ]
    # the buckle, and the boxes along the belt (grey), a small box on the upper back
    r_belt = surface(t, -0.005, D(90)) + 0.017
    pieces.append(box("buckle", (0.0, -0.004, r_belt + 0.009), (0.056, 0.036, 0.012), 0))
    for a in (D(52), D(128), D(232), D(308)):
        rr = surface(t, -0.005, a) + 0.026
        pieces.append(box("pouch", (math.cos(a) * rr, -0.006, math.sin(a) * rr), (0.034, 0.034, 0.018), 2, rot=(0, -(a - D(90)), 0)))
    rb = surface(t, 0.29, D(270)) + 0.017
    pieces.append(box("pack", (0.0, 0.29, -rb - 0.012), (0.09, 0.06, 0.024), 2))
    # the dark slot of the chest plate's breathing control
    rc = surface(t, 0.3, D(90)) + 0.011
    pieces.append(box("slot", (0.045, 0.325, rc + 0.006), (0.028, 0.014, 0.006), 1))
    return pieces


def trooper_arm(arm):
    t = tree_of(arm)
    return [
        # the bell over the shoulder, flaring as it falls
        plate("bell", t, -0.08, 0.008, D(-115), D(115), 0.011, rows=5, cols=10, flare=lambda s: 0.012 * (1 - s) ** 2),
        # the upper arm's plate, open on the inner side
        plate("bicep", t, -0.188, -0.092, D(-138), D(138), 0.009, rows=4, cols=10),
    ]


def trooper_fore(fore):
    return [plate("forearm", tree_of(fore), -0.128, -0.022, D(-150), D(150), 0.008, rows=4, cols=10, flare=lambda s: 0.004 * s)]


def trooper_thigh(thigh):
    t = tree_of(thigh)
    return [plate("thighF", t, -0.212, -0.045, D(18), D(162), 0.01, rows=5, cols=9), plate("thighB", t, -0.2, -0.06, D(202), D(338), 0.009, rows=4, cols=7)]


def trooper_shin(shin):
    t = tree_of(shin)
    return [
        plate("shinF", t, -0.198, -0.04, D(12), D(168), 0.009, rows=5, cols=9),
        plate("calf", t, -0.172, -0.058, D(205), D(335), 0.008, rows=4, cols=7),
        # the knee: a cap standing out in front, over the top of the shin plate
        plate("knee", t, -0.052, 0.012, D(48), D(132), 0.019, rows=4, cols=6, flare=lambda s: 0.005 * math.sin(math.pi * s)),
    ]


def trooper_helmet():
    """(2026-11-29, second pass: the first was a ball with two round holes and a grille that smiled) a dome a little narrower over the temples; the face plate
    flatter below a brow; the mouth's housing standing forward; the neck guard flaring out behind; two dark lenses, each a tear falling down and out; a grille
    turned DOWN at its corners, grey slats across it; grey vents on the cheeks; discs over the ears"""
    def f(dx, dy, dz):
        x, y, z = dx * 0.124, dy * 0.134 + 0.016, dz * 0.130 - 0.004
        front = max(0.0, dz)
        x *= 1.0 - 0.05 * smooth(0.2, 0.8, dy)
        z -= 0.016 * front * smooth(0.25, -0.9, dy)
        flare = smooth(-0.35, -0.9, dy) * smooth(0.25, -0.75, dz)
        x *= 1.0 + 0.07 * flare
        z -= 0.016 * flare
        z += 0.007 * math.exp(-(((dy - 0.30) / 0.07) ** 2)) * smooth(0.35, 0.8, dz)       # the brow
        snout = math.exp(-((dx / 0.34) ** 2)) * smooth(-0.10, -0.50, dy) * smooth(0.45, 0.9, dz)
        z += 0.020 * snout
        y -= 0.004 * snout
        return x, y, z
    sh = shell("shell", f, lambda dx, dy, dz: dy > -0.80 + 0.12 * smooth(0.3, -0.8, dz))
    t = tree_of(sh)
    pieces = [sh]
    for s in (1, -1):
        inner, outer = lr(D(86), s), lr(D(58), s)
        u = lambda a, inner=inner: abs(a - inner) / D(28)
        pieces.append(plate("lens", t, lambda a, u=u: 0.006 - 0.022 * u(a) ** 1.5, lambda a, u=u: 0.036 - 0.012 * u(a) ** 1.3, min(inner, outer), max(inner, outer), 0.0012, rows=4, cols=8, region=1, thick=0.0022))
        # the cheek vents: a grey bar falling down and out, three dark slits in it
        lo_, hi_ = lr(D(74), s), lr(D(64), s)
        pieces.append(plate("vent", t, lambda a, lo_=lo_: -0.040 - 0.012 * abs(a - lo_) / D(10), lambda a, lo_=lo_: -0.030 - 0.012 * abs(a - lo_) / D(10), min(lo_, hi_), max(lo_, hi_), 0.0018, rows=2, cols=4, region=2, thick=0.003))
        pieces.append(ellipsoid("ear", (s * 0.124, -0.006, -0.010), (0.010, 0.026, 0.026), 2, seg=(12, 6)))
        pieces.append(ellipsoid("bolt", (s * 0.133, -0.006, -0.010), (0.004, 0.008, 0.008), 0, seg=(6, 4)))
    # the grille: its top edge level in the middle and falling at the corners, a frown
    u = lambda a: (a - D(90)) / D(26)
    top = lambda a: -0.046 - 0.020 * u(a) ** 2
    pieces.append(plate("grille", t, lambda a: top(a) - 0.015 - 0.004 * (1 - u(a) ** 2), top, D(64), D(116), 0.0015, rows=3, cols=10, region=1, thick=0.0025))
    for i in range(6):
        a = D(90) + (i - 2.5) * D(4.2)
        pieces.append(plate("slat", t, lambda _, a=a: top(a) - 0.016, lambda _, a=a: top(a) - 0.001, a - D(0.7), a + D(0.7), 0.0036, rows=2, cols=2, region=2, thick=0.0012))
    # a dark vent low on the back
    pieces.append(plate("backvent", t, -0.058, -0.048, D(250), D(290), 0.0015, rows=2, cols=5, region=1, thick=0.002))
    return pieces


# ---- Mandalorian-style armour ----------------------------------------------------------------------------------------------------------------------
def mando_torso(torso):
    t = tree_of(torso)
    pieces = []
    for s in (1, -1):
        inner, outer = lr(D(85), s), lr(D(30), s)
        w = lambda a, inner=inner: abs(a - inner) / D(55)
        # a chest plate either side of the middle: its inner edge straight, its lower edge rising outward, its top following the collar down to the shoulder
        pieces.append(plate("pec", t, lambda a, w=w: 0.232 + 0.034 * w(a), lambda a, w=w: 0.350 - 0.024 * w(a) ** 2, min(inner, outer), max(inner, outer), 0.012, rows=6, cols=8, thick=0.005))
    pieces += [
        # the abdomen plate, a smaller one under it
        plate("ab", t, 0.128, 0.212, D(63), D(117), 0.010, rows=3, cols=7, thick=0.005),
        plate("ab2", t, 0.078, 0.118, D(68), D(112), 0.009, rows=2, cols=6, thick=0.004),
        # a gorget at the throat, the back plate, the kidney plate
        plate("gorget", t, 0.352, 0.386, D(62), D(118), 0.008, rows=2, cols=6, thick=0.004),
        plate("back", t, lambda a: 0.170 + 0.012 * abs(a - D(270)) / D(65), lambda a: 0.362 - 0.03 * (abs(a - D(270)) / D(65)) ** 2, D(205), D(335), 0.012, rows=6, cols=10, thick=0.005),
        plate("kidney", t, 0.052, 0.140, D(225), D(315), 0.010, rows=3, cols=7),
    ]
    for s in (1, -1):
        # the kama: two flaps of leather hanging from the belt behind, to the back of the knees, a gap between them
        a0, a1 = (D(276), D(336)) if s > 0 else (D(204), D(264))
        pieces.append(plate("kama", t, -0.270, -0.020, a0, a1, 0.020, rows=6, cols=6, region=4, thick=0.003, flare=lambda q: 0.034 * (1 - q) ** 1.5))
    pieces += belt(t, -0.030, 0.020, 0.016)
    # (a strip of the second colour across the abdomen plate: the clan's mark)
    pieces.append(plate("sigil", t, 0.180, 0.196, D(76), D(104), 0.0152, rows=2, cols=4, region=3, thick=0.0012))
    return pieces


def mando_arm(arm):
    t = tree_of(arm)
    return [
        # a broad, rounded pauldron flaring as it falls, a smaller plate on the upper arm
        plate("pauldron", t, -0.092, 0.014, D(-112), D(112), 0.013, rows=6, cols=12, flare=lambda s: 0.020 * (1 - s) ** 1.6, thick=0.005),
        plate("rere", t, -0.176, -0.112, D(-68), D(68), 0.008, rows=3, cols=6),
    ]


def mando_fore(fore):
    t = tree_of(fore)
    r = surface(t, -0.085, 0.0)
    return [
        # the vambrace, most of the way round, a box of gadgets on its back (the forearm's outer side) and a pair of dark studs
        plate("vambrace", t, -0.150, -0.028, D(-155), D(155), 0.009, rows=5, cols=12, flare=lambda s: 0.004 * s, thick=0.005),
        box("gadget", (r + 0.020, -0.082, 0.0), (0.012, 0.062, 0.030), 2, bevel=0.002),
        box("stud", (r + 0.027, -0.066, 0.008), (0.004, 0.008, 0.008), 1),
        box("stud", (r + 0.027, -0.098, 0.008), (0.004, 0.008, 0.008), 6),
    ]


def mando_thigh(thigh):
    t = tree_of(thigh)
    return [plate("thigh", t, -0.196, -0.050, D(32), D(148), 0.011, rows=5, cols=8, thick=0.005)]


def mando_shin(shin):
    t = tree_of(shin)
    return [
        plate("greave", t, -0.196, -0.060, D(18), D(162), 0.009, rows=5, cols=9, thick=0.005),
        plate("knee", t, -0.060, 0.016, D(46), D(134), 0.019, rows=4, cols=6, flare=lambda s: 0.006 * math.sin(math.pi * s), thick=0.005),
    ]


def mando_helmet():
    """a dome whose sides fall straight below the brow, the face a flatter plane, the cheeks angled in toward the chin; a T of a dark visor; cheek lines; grey
    ear caps, and a rangefinder rising from the left"""
    def f(dx, dy, dz):
        x, y, z = dx * 0.120, dy * 0.136 + 0.016, dz * 0.125 - 0.002
        k = smooth(0.40, -0.45, dy)
        h = math.sqrt(max(1e-6, dx * dx + dz * dz))
        g = 1.0 + (min(1.0 / h, 1.28) - 1.0) * k
        x *= g
        z = (z + 0.002) * g - 0.002
        front = smooth(0.55, 0.95, dz) * smooth(0.55, -0.1, dy)
        z -= (z - 0.112) * 0.6 * front if z > 0.112 else 0.0
        cheek = smooth(-0.10, -0.75, dy) * smooth(0.15, 0.75, dz)
        x *= 1.0 - 0.12 * cheek
        z -= 0.006 * cheek * abs(dx)
        return x, y, z
    sh = shell("shell", f, lambda dx, dy, dz: dy > -0.80, segs=(36, 22))
    t = tree_of(sh)
    u = lambda a: (a - D(90)) / D(42)
    pieces = [sh,
              # the T: the bar across the eyes, its ends falling a little; the stem down the middle, narrowing to the chin
              plate("visor", t, lambda a: 0.004 - 0.008 * u(a) ** 2, lambda a: 0.027 - 0.004 * u(a) ** 2, D(48), D(132), 0.0012, rows=3, cols=14, region=1, thick=0.0022),
              plate("stem", t, -0.078, 0.006, lambda s: D(90) - D(3.5) - D(2.5) * s, lambda s: D(90) + D(3.5) + D(2.5) * s, 0.0012, rows=4, cols=2, region=1, thick=0.0022)]
    for s in (1, -1):
        # the cheek lines, from under the visor's end down to the jaw
        pieces.append(strip("cheek", t, lr(D(70), s), lr(D(57), s), -0.084, -0.004, D(2.2), 0.0016, region=0, rows=5, thick=0.0016))
        pieces.append(ellipsoid("ear", (s * 0.122, -0.012, -0.006), (0.008, 0.030, 0.030), 2, seg=(14, 6)))
    # the rangefinder: a stalk up from the left ear cap, a small head on it turned forward
    pieces.append(tube("range", [(0.128, 0.004, -0.010), (0.130, 0.060, -0.010), (0.128, 0.105, -0.004)], 0.0035, region=2, seg=6))
    pieces.append(box("rangehead", (0.128, 0.110, 0.008), (0.008, 0.012, 0.034), 2))
    pieces.append(box("rangeeye", (0.128, 0.110, 0.026), (0.006, 0.008, 0.004), 6))
    return pieces


# ---- A bounty hunter's helmet over the same plates -----------------------------------------------------------------------------------------------
def merc_helmet():
    """a rounded helmet, a visor slit wrapping round the front, a respirator under it with dark slits, discs over the ears, an antenna on the right"""
    def f(dx, dy, dz):
        x, y, z = dx * 0.122, dy * 0.134 + 0.016, dz * 0.128 - 0.002
        z -= 0.010 * max(0.0, dz) * smooth(0.3, -0.6, dy)
        return x, y, z
    sh = shell("shell", f, lambda dx, dy, dz: dy > -0.78, segs=(32, 20))
    t = tree_of(sh)
    pieces = [sh, plate("visor", t, 0.006, 0.030, D(28), D(152), 0.0014, rows=3, cols=16, region=1, thick=0.0024),
              box("resp", (0.0, -0.058, 0.120), (0.060, 0.046, 0.026), 2, bevel=0.004)]
    for i in range(3):
        pieces.append(box("slit", (0.0, -0.046 - i * 0.011, 0.134), (0.040, 0.004, 0.003), 1))
    for s in (1, -1):
        pieces.append(ellipsoid("ear", (s * 0.123, -0.010, -0.006), (0.009, 0.030, 0.030), 2, seg=(12, 6)))
    pieces.append(tube("antenna", [(-0.126, 0.0, -0.016), (-0.130, 0.09, -0.030), (-0.128, 0.17, -0.040)], 0.0022, region=2, seg=5))
    return pieces


# ---- A Rebel pilot -------------------------------------------------------------------------------------------------------------------------------
def chest_box(t, y, size, lights=(6, 7, 8)):
    """the chest box of a pilot's life support: a box on the chest (grey), a dark panel on its face, three small lights"""
    r = surface(t, y, D(90))
    w, h, d = size
    out = [box("chestbox", (0.0, y, r + d / 2 + 0.006), size, 2, bevel=0.004),
           box("panel", (0.0, y + 0.004, r + d + 0.006), (w * 0.72, h * 0.5, 0.004), 1)]
    for i, reg in enumerate(lights):
        out.append(box("light", (-w * 0.25 + i * w * 0.25, y - h * 0.3, r + d + 0.006), (0.010, 0.008, 0.004), reg))
    return out


def pilot_torso(torso):
    t = tree_of(torso)
    pieces = [
        # the flak vest: ribbed, over the front and the back, open at the sides under the arms
        plate("vestF", t, 0.120, 0.356, D(22), D(158), 0.010, rows=6, cols=14, region=3, thick=0.006),
        plate("vestB", t, 0.120, 0.360, D(204), D(336), 0.010, rows=6, cols=12, region=3, thick=0.006),
    ]
    for i in range(11):
        a = D(30) + i * D(12)
        if abs(a - D(90)) < D(20):
            continue
        pieces.append(plate("rib", t, 0.126, 0.346, a - D(1.2), a + D(1.2), 0.0158, rows=4, cols=2, region=3, thick=0.0025))
    pieces += chest_box(t, 0.262, (0.104, 0.078, 0.042))
    for s in (1, -1):
        # the harness: straps from over the shoulders down past the box to the belt
        pieces.append(strip("strapU", t, lr(D(70), s), lr(D(64), s), 0.300, 0.392, D(9), 0.0175, rows=4))
        pieces.append(strip("strapD", t, lr(D(76), s), lr(D(72), s), 0.020, 0.226, D(8), 0.0175, rows=5))
    pieces += belt(t, -0.028, 0.018, 0.012, pouches=(D(40), D(140)))
    return pieces


def pilot_thigh(thigh):
    t = tree_of(thigh)
    return [plate("pocket", t, -0.160, -0.090, D(-32), D(32), 0.009, rows=3, cols=5, thick=0.006), band("strap", t, -0.062, -0.050, 0.008, 4, thick=0.003)]


def pilot_shin(shin):
    return boots(tree_of(shin), top=-0.090)


def pilot_fore(fore):
    return [band("cuff", tree_of(fore), -0.168, -0.140, 0.006, 1, thick=0.003)]


def pilot_helmet():
    """an open-faced helmet: a dome with a raised crest from front to back, painted bands, a dark visor pushed up over the brow, ear cups and a microphone"""
    def f(dx, dy, dz):
        x, y, z = dx * 0.126, dy * 0.134 + 0.016, dz * 0.130 - 0.004
        y += 0.010 * math.exp(-((dx / 0.11) ** 2)) * smooth(0.30, 0.85, dy) * smooth(-0.7, 0.4, dz)
        x *= 1.0 + 0.05 * smooth(-0.1, -0.6, dy)
        return x, y, z
    keep = lambda dx, dy, dz: (dy > -0.66) and not (dz > 0.40 and dy < 0.33)
    sh = shell("shell", f, keep, segs=(32, 20))
    t = tree_of(sh)
    pieces = [sh, plate("visor", t, 0.064, 0.096, D(40), D(140), 0.0025, rows=3, cols=12, region=1, thick=0.003),
              plate("band", t, 0.040, 0.056, D(150), D(390), 0.0016, rows=2, cols=14, region=3, thick=0.0016),
              plate("crest", t, 0.12, 0.155, D(80), D(100), 0.0016, rows=2, cols=3, region=3, thick=0.0016)]
    for s in (1, -1):
        pieces.append(ellipsoid("cup", (s * 0.128, -0.024, -0.004), (0.013, 0.036, 0.036), 2, seg=(14, 6)))
    pieces.append(tube("mic", [(0.132, -0.040, 0.016), (0.110, -0.070, 0.070), (0.050, -0.074, 0.110), (0.022, -0.068, 0.114)], 0.0035, region=1, seg=5))
    return pieces


# ---- An Imperial pilot ---------------------------------------------------------------------------------------------------------------------------
def tiepilot_torso(torso):
    t = tree_of(torso)
    pieces = chest_box(t, 0.256, (0.118, 0.090, 0.048), lights=(6, 7, 8, 6))
    r = surface(t, 0.30, D(90))
    for s in (1, -1):
        # the ribbed hoses from the box's top corners up over the chest to the throat
        pieces.append(tube("hose", [(s * 0.042, 0.296, r + 0.040), (s * 0.052, 0.340, r + 0.028), (s * 0.040, 0.385, 0.080), (s * 0.028, 0.410, 0.060)], 0.0105, region=1, seg=8, ribs=0.16, rings=14))
        pieces.append(strip("strapU", t, lr(D(70), s), lr(D(64), s), 0.300, 0.392, D(9), 0.0120, region=1, rows=4))
        pieces.append(strip("strapD", t, lr(D(70), s), lr(D(66), s), 0.020, 0.212, D(8), 0.0120, region=1, rows=5))
    pieces += belt(t, -0.026, 0.022, 0.012, region=1, pouches=())
    return pieces


def tiepilot_helmet():
    """a big round helmet with a crest from the brow over the top, two large dark lenses widening down and out, a breather under them with two hoses, a grey
    disc on each side"""
    def f(dx, dy, dz):
        x, y, z = dx * 0.132, dy * 0.142 + 0.018, dz * 0.136 - 0.004
        y += 0.012 * math.exp(-((dx / 0.10) ** 2)) * smooth(0.20, 0.85, dy) * smooth(-0.6, 0.5, dz)
        z -= 0.010 * max(0.0, dz) * smooth(0.2, -0.6, dy)
        return x, y, z
    sh = shell("shell", f, lambda dx, dy, dz: dy > -0.76, segs=(32, 20))
    t = tree_of(sh)
    pieces = [sh]
    for s in (1, -1):
        inner, outer = lr(D(84), s), lr(D(50), s)
        u = lambda a, inner=inner: abs(a - inner) / D(34)
        pieces.append(plate("lens", t, lambda a, u=u: 0.004 - 0.030 * u(a) ** 1.2, lambda a, u=u: 0.046 - 0.006 * u(a), min(inner, outer), max(inner, outer), 0.0014, rows=5, cols=10, region=1, thick=0.0026))
        pieces.append(ellipsoid("insignia", (s * 0.132, 0.030, -0.010), (0.006, 0.026, 0.026), 3, seg=(14, 6)))
        pieces.append(tube("hose", [(s * 0.020, -0.084, 0.124), (s * 0.030, -0.106, 0.118), (s * 0.034, -0.128, 0.100)], 0.0100, region=1, seg=7, ribs=0.15, rings=5))
    pieces.append(box("breather", (0.0, -0.060, 0.128), (0.060, 0.050, 0.034), 2, bevel=0.006))
    for i in range(4):
        pieces.append(box("grille", (0.0, -0.046 - i * 0.009, 0.146), (0.036, 0.0035, 0.003), 1))
    return pieces


# ---- An Imperial officer -----------------------------------------------------------------------------------------------------------------------
def imperial_torso(torso):
    t = tree_of(torso)
    r = lambda y, a: surface(t, y, a)
    pieces = [
        # the tunic's flap closing on the left of the chest, the high collar
        plate("flap", t, 0.080, 0.372, D(56), D(100), 0.006, rows=6, cols=6, thick=0.003),
        band("collar", t, 0.382, 0.424, 0.006, 0, thick=0.004, cols=20),
        # the black belt and its buckle
        band("belt", t, 0.030, 0.066, 0.009, 1, thick=0.004),
        box("buckle", (0.0, 0.048, r(0.048, D(90)) + 0.016), (0.036, 0.030, 0.006), 2),
    ]
    # the rank plaque on the left breast: a grey frame, two rows of small lit squares; the code cylinders by it
    ya, aa = 0.300, D(66)
    rr = r(ya, aa) + 0.010
    cx, cz = math.cos(aa) * rr, math.sin(aa) * rr
    rot = (0, -(aa - D(90)), 0)
    pieces.append(box("plaque", (cx, ya, cz), (0.056, 0.030, 0.004), 2, rot=rot))
    for row in range(2):
        for col in range(3):
            off = (col - 1) * 0.016
            pieces.append(box("tab", (cx + off * math.sin(aa), ya + 0.007 - row * 0.014, cz - off * math.cos(aa) + 0.0), (0.011, 0.009, 0.005), (6, 7, 8)[(row + col) % 3], rot=rot))
    ab = D(112)
    rc = r(0.31, ab) + 0.008
    for i in range(2):
        pieces.append(box("cylinder", (math.cos(ab) * rc - 0.008 * i, 0.312, math.sin(ab) * rc), (0.006, 0.034, 0.006), 2, rot=(0, -(ab - D(90)), 0)))
    return pieces


def imperial_thigh(thigh):
    # (breeches: full at the side of the thigh, close at the knee)
    return [plate("breeches", tree_of(thigh), -0.180, -0.030, D(-82), D(82), 0.004, rows=6, cols=10, thick=0.003, flare=lambda s: 0.016 * math.sin(math.pi * min(1.0, s * 1.15)) ** 1.3)]


def imperial_shin(shin):
    return boots(tree_of(shin), top=-0.030, region=1, offset=0.006)


def imperial_helmet():
    """the officer's cap: a crown a little wider at its flat top, a black band round its foot, a short black peak, a grey badge"""
    crown = lathe("crown", [(0.000, 0.142), (0.090, 0.142), (0.106, 0.139), (0.110, 0.128), (0.104, 0.074), (0.101, 0.052)], 0, sz=1.08, cz=-0.006)
    return [crown,
            lathe("band", [(0.1045, 0.050), (0.1065, 0.072)], 1, sz=1.08, cz=-0.006),
            lathe("peak", [(0.104, 0.054), (0.120, 0.050), (0.138, 0.040)], 1, a0=D(42), a1=D(138), sz=1.08, cz=-0.006, solid=0.002),
            box("badge", (0.0, 0.096, 0.112), (0.020, 0.012, 0.004), 2)]


# ---- Jedi-style robes ---------------------------------------------------------------------------------------------------------------------------
def jedi_torso(torso):
    t = tree_of(torso)
    pieces = [
        # the wrapped front of the tunic: the left side crossing over to the right, its edge a diagonal from the left shoulder to the right of the waist
        plate("wrap", t, 0.090, 0.384, lambda s: D(118) - D(46) * s, D(156), 0.005, rows=7, cols=8, thick=0.003),
        # the obi, wide round the waist, and a belt of pouches over it
        band("obi", t, 0.030, 0.118, 0.012, 3, thick=0.004, rows=3),
    ]
    for s in (1, -1):
        # the tabards: from the waist up over the shoulders and down the back
        pieces.append(plate("tabardF", t, 0.100, 0.392, lr(D(66), s) - D(7), lr(D(66), s) + D(7), 0.009, rows=7, cols=3, region=3, thick=0.003))
        pieces.append(plate("tabardB", t, 0.100, 0.388, D(270) + s * D(22) - D(7), D(270) + s * D(22) + D(7), 0.009, rows=7, cols=3, region=3, thick=0.003))
    pieces += belt(t, 0.058, 0.082, 0.019, pouches=(D(36), D(144), D(214), D(326)), pouch=(0.026, 0.030, 0.018))
    return pieces


def jedi_fore(fore):
    # (the sleeve wide at the wrist, open: seen from below too)
    return [lathe("sleeve", [(0.043, -0.040), (0.047, -0.080), (0.055, -0.120), (0.064, -0.150), (0.068, -0.162)], 0, solid=0.0025)]


def jedi_shin(shin):
    return boots(tree_of(shin), top=-0.060, region=4)


# ---- A Rebel trooper ---------------------------------------------------------------------------------------------------------------------------
def rebel_torso(torso):
    t = tree_of(torso)
    pieces = []
    for s in (1, -1):
        inner, outer = lr(D(84), s), lr(D(24), s)
        pieces.append(plate("vestF", t, 0.110, 0.370, min(inner, outer), max(inner, outer), 0.010, rows=6, cols=7, region=3, thick=0.007))
        for y in (0.170, 0.250):
            a = lr(D(58), s)
            rr = surface(t, y, a) + 0.026
            pieces.append(box("pocket", (math.cos(a) * rr, y, math.sin(a) * rr), (0.036, 0.046, 0.016), 4, rot=(0, -(a - D(90)), 0), bevel=0.002))
    pieces.append(plate("vestB", t, 0.110, 0.372, D(202), D(338), 0.010, rows=6, cols=10, region=3, thick=0.007))
    pieces += belt(t, -0.028, 0.018, 0.012)
    return pieces


def rebel_thigh(thigh):
    return [plate("pocket", tree_of(thigh), -0.150, -0.085, D(-30), D(30), 0.009, rows=3, cols=5, thick=0.006)]


def rebel_shin(shin):
    return boots(tree_of(shin), top=-0.100)


def rebel_helmet():
    """an open helmet: a dome whose rim flares out at the sides and the back, the face open, a dark band of a visor-strap across the front of the dome"""
    def f(dx, dy, dz):
        x, y, z = dx * 0.124, dy * 0.130 + 0.020, dz * 0.128 - 0.004
        flare = smooth(-0.05, -0.55, dy)
        x *= 1.0 + 0.16 * flare
        z = (z + 0.004) * (1.0 + 0.16 * flare * smooth(0.3, -0.5, dz)) - 0.004
        y -= 0.010 * flare
        return x, y, z
    keep = lambda dx, dy, dz: (dy > -0.52) and not (dz > 0.55 and dy < 0.40)
    sh = shell("shell", f, keep, segs=(32, 18))
    t = tree_of(sh)
    return [sh, plate("strap", t, 0.058, 0.074, D(30), D(150), 0.0016, rows=2, cols=12, region=1, thick=0.0018)]


# ---- A smuggler --------------------------------------------------------------------------------------------------------------------------------
def smuggler_torso(torso):
    t = tree_of(torso)
    pieces = []
    for s in (1, -1):
        inner, outer = lr(D(78), s), lr(D(16), s)
        # the vest, open wide in front; the shirt's collar, open at the throat
        pieces.append(plate("vestF", t, 0.090, 0.370, min(inner, outer), max(inner, outer), 0.008, rows=6, cols=7, region=3, thick=0.004))
        ci, co = lr(D(86), s), lr(D(54), s)
        pieces.append(plate("collar", t, 0.368, 0.404, min(ci, co), max(ci, co), 0.006, rows=2, cols=4, thick=0.003))
    pieces.append(plate("vestB", t, 0.090, 0.372, D(198), D(342), 0.008, rows=6, cols=10, region=3, thick=0.004))
    # the gun belt: slung low on the right hip (the figure's right, -x), a buckle in front
    low = lambda a: -0.050 - 0.026 * max(0.0, -math.cos(a))
    pieces.append(plate("gunbelt", t, low, lambda a: low(a) + 0.028, 0.0, D(360), 0.014, rows=2, cols=24, region=4, wrap=True, thick=0.005))
    rb = surface(t, low(D(90)) + 0.014, D(90)) + 0.019
    pieces.append(box("buckle", (0.0, low(D(90)) + 0.014, rb + 0.004), (0.034, 0.030, 0.006), 2))
    return pieces


def smuggler_thigh(thigh):
    # (a stripe down the outer side of the trousers)
    return [plate("stripe", tree_of(thigh), -0.236, 0.0, D(-5), D(5), 0.003, rows=6, cols=2, region=5, thick=0.0012)]


def smuggler_thighR(thigh):
    """the holster, on the right leg's outer side: a pouch of leather tied round the thigh, the blaster's grip standing out of it"""
    t = tree_of(thigh)
    r = surface(t, -0.070, 0.0)
    return [box("holster", (r + 0.020, -0.075, 0.010), (0.026, 0.110, 0.048), 4, bevel=0.003),
            box("grip", (r + 0.024, -0.006, -0.004), (0.020, 0.044, 0.026), 1, rot=(0.25, 0, 0), bevel=0.002),
            band("tie", t, -0.128, -0.118, 0.006, 4, thick=0.003)]


def smuggler_shin(shin):
    return [plate("stripe", tree_of(shin), -0.090, 0.0, D(-5), D(5), 0.003, rows=4, cols=2, region=5, thick=0.0012)] + boots(tree_of(shin), top=-0.092, region=4)


# ---- A spacer ---------------------------------------------------------------------------------------------------------------------------------
def spacer_torso(torso):
    t = tree_of(torso)
    pieces = [
        # the jacket's standing collar, open in front; its zip; the band at its hem
        plate("collar", t, 0.372, 0.428, D(104), D(436), 0.007, rows=2, cols=16, thick=0.004),
        plate("zip", t, 0.040, 0.372, D(88), D(92), 0.004, rows=5, cols=2, region=2, thick=0.002),
        band("hem", t, 0.026, 0.052, 0.006, 3, thick=0.004),
    ]
    for s in (1, -1):
        a = lr(D(62), s)
        rr = surface(t, 0.288, a) + 0.010
        pieces.append(box("pocket", (math.cos(a) * rr, 0.288, math.sin(a) * rr), (0.050, 0.040, 0.008), 3, rot=(0, -(a - D(90)), 0), bevel=0.0015))
    pieces += belt(t, -0.030, 0.014, 0.010, pouches=(D(36), D(144), D(250)))
    return pieces


def spacer_arm(arm):
    return [plate("patch", tree_of(arm), -0.070, -0.010, D(-55), D(55), 0.006, rows=3, cols=6, region=3, thick=0.003)]


def spacer_fore(fore):
    return [band("cuff", tree_of(fore), -0.160, -0.132, 0.007, 3, thick=0.004)]


def spacer_shin(shin):
    t = tree_of(shin)
    return [plate("kneepad", t, -0.055, 0.012, D(54), D(126), 0.012, rows=3, cols=5, region=3, thick=0.006)] + boots(t, top=-0.095)


# The kits: for each, what goes on each part (the part's own builder from build-body.py is passed in; a helmet is in the head's frame and is passed nothing)
KITS = {
    "trooper": {"torso": trooper_torso, "arm": trooper_arm, "fore": trooper_fore, "thigh": trooper_thigh, "shin": trooper_shin, "helmet": trooper_helmet},
    "mando": {"torso": mando_torso, "arm": mando_arm, "fore": mando_fore, "thigh": mando_thigh, "shin": mando_shin, "helmet": mando_helmet},
    "merc": {"helmet": merc_helmet},
    "pilot": {"torso": pilot_torso, "fore": pilot_fore, "thigh": pilot_thigh, "shin": pilot_shin, "helmet": pilot_helmet},
    "tiepilot": {"torso": tiepilot_torso, "fore": pilot_fore, "shin": pilot_shin, "helmet": tiepilot_helmet},
    "imperial": {"torso": imperial_torso, "thigh": imperial_thigh, "shin": imperial_shin, "helmet": imperial_helmet},
    "jedi": {"torso": jedi_torso, "fore": jedi_fore, "shin": jedi_shin},
    "rebel": {"torso": rebel_torso, "thigh": rebel_thigh, "shin": rebel_shin, "helmet": rebel_helmet},
    "smuggler": {"torso": smuggler_torso, "thigh": smuggler_thigh, "thighR": smuggler_thighR, "shin": smuggler_shin},
    "spacer": {"torso": spacer_torso, "arm": spacer_arm, "fore": spacer_fore, "shin": spacer_shin},
}
# (the part each kit piece lies on: a right-leg piece on the thigh)
ON = {"thighR": "thigh"}


def body_parts():
    return {"torso": body.torso(), "arm": body.arm_up(), "fore": body.fore(), "thigh": body.thigh(), "shin": body.shin()}


def build(parts, only=None):
    """every kit's pieces, joined a part at a time, with their occlusion: {name: object}"""
    made = {}
    for kit, pieces in KITS.items():
        if only and kit not in only:
            continue
        for part, fn in pieces.items():
            on = ON.get(part, part)
            obs = fn(parts[on]) if on in parts else fn()
            ob = join_all(obs, f"kit_{kit}_{part}")
            placed = [(ob, Matrix.Identity(4))] + ([(parts[on], Matrix.Identity(4))] if on in parts else [])
            ao = occlusion(placed, 32 if HI else 16)
            a = ob.data.attributes.get("_AO") or ob.data.attributes.new("_AO", "FLOAT", "POINT")
            key = [k for k in ao if k[0] == ob.name][0]
            for i, val in enumerate(ao[key]):
                a.data[i].value = val
            made[ob.name] = ob
    return made


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = body_parts()
    made = build(parts)
    for ob in parts.values():
        bpy.data.objects.remove(ob, do_unlink=True)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for ob in made.values():
        ob.select_set(True)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "armour.glb" if HI else "armour.lo.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_attributes=True, export_normals=True, export_materials="NONE", export_yup=True, export_apply=False)
    print("ARMOUR", path, sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in made.values()), "triangles", {n: sum(len(p.vertices) - 2 for p in ob.data.polygons) for n, ob in made.items()})


if __name__ == "__main__":
    main()
