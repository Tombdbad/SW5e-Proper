# Armour as costume (2026-11-29; the user: "We also need to improve Armour/clothing to match REAL star wars aesthetics"). The first kit: a trooper's white plastoid
# plates over a black bodyglove, and its helmet, an original design in the films' manner (a dome, a brow, two dark lenses that sweep down, a down-turned grille
# for a mouth, vents on the cheeks, discs over the ears), not a copy of any one helmet.
#
# Run headless:  blender --background --python tools/blender/build-armour.py -- <out-dir> [--lo]
# It writes <out-dir>/armour.glb (armour.lo.glb with --lo, fewer faces): for each sculpted part of a person (tools/blender/build-body.py, imported for its parts)
# the kit's plates in that part's own frame, so that models.tsx `buildHumanoid` fits them to a pose exactly as it fits the part (interiors/body.ts):
#   kit_trooper_torso   chest plate, three abdomen plates, back and kidney plates, the belt with its buckle and boxes, the codpiece
#   kit_trooper_arm     the shoulder bell and the plate over the upper arm        kit_trooper_fore   the forearm's plate
#   kit_trooper_thigh   front and back plates                                      kit_trooper_shin   the shin plate, the knee cap, the calf plate
#   kit_trooper_helmet  in the head's frame (the skull 0.100 by 0.118 by 0.112 about its middle)
# A plate is laid on the part itself: its inner face is found by rays cast in at the part's surface, a few millimetres off it, then given a thickness and its
# edges rounded (Solidify, Bevel). Per vertex: `_REGION` (0 the plate, 1 the dark of the lenses, grilles and gaps, 2 the grey of the fittings) and `_AO`
# (occlusion against the part it lies on). Original shapes: CC0.
import bpy, bmesh, math, sys, os, importlib.util
from mathutils import Vector, Matrix, bvhtree
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from shape import P, OUT, HI, occlusion  # noqa: E402

_spec = importlib.util.spec_from_file_location("bodyparts", os.path.join(HERE, "build-body.py"))
body = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(body)

D = math.radians
ROWS = 1.0 if HI else 0.5


def tree_of(ob):
    me = ob.data
    return bvhtree.BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])


def surface(tree, y, a, cz=0.0, fallback=0.05):
    """the point of the part's surface at height y (the code's axes) and angle a about its axis (0 its +x side, 90 degrees its front), and its radius"""
    d = Vector((math.cos(a), 0.0, math.sin(a)))
    origin = P(d.x * 0.6, y, d.z * 0.6 + cz)
    loc, nor, idx, dist = tree.ray_cast(origin, P(-d.x, 0, -d.z), 1.2)
    r = 0.6 - dist if loc is not None else fallback
    return r


def plate(name, tree, ylo, yhi, a0, a1, offset, rows=10, cols=14, region=0, cz=0.0, thick=0.0045, bevel=0.0013, flare=None, wrap=False):
    """a plate over the part: rows from its lower edge (ylo(a), radians) to its upper (yhi(a)), columns from a0(s) to a1(s) (s 0 at the lower edge, 1 at the
    upper); its outer face `offset` + `thick` off the surface (more by `flare(s)`), and round its edge a skirt down to `offset` (the inner face is never seen
    against the body, and was half the triangles; `bevel` is unused)"""
    rows = max(3, int(rows * ROWS + 0.5))
    cols = max(4, int(cols * ROWS + 0.5))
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
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    tag(ob, region)
    return ob


def finish_solid(ob, thick, bevel):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    m = ob.modifiers.new("solid", "SOLIDIFY")
    m.thickness = thick
    m.offset = 1.0
    m.use_rim = True
    m.use_even_offset = True
    bpy.ops.object.modifier_apply(modifier="solid")
    if bevel > 0:
        b = ob.modifiers.new("round", "BEVEL")
        b.width = bevel
        b.segments = 1
        b.limit_method = "ANGLE"
        b.angle_limit = D(35)
        bpy.ops.object.modifier_apply(modifier="round")
    for p in ob.data.polygons:
        p.use_smooth = True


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
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if bevel > 0:
        for o in bpy.context.selected_objects:
            o.select_set(False)
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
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
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    tag(ob, region)
    return ob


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


# ---- The trooper's plates, part by part (the code's axes: y up, +z the front, +x the figure's left; a limb hangs along -y from its joint) -------------------

def torso_kit(torso):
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
    # a ridge down the middle of the chest plate, and the dark slot of its breathing control
    rc = surface(t, 0.3, D(90)) + 0.011
    pieces.append(box("slot", (0.045, 0.325, rc + 0.006), (0.028, 0.014, 0.006), 1))
    return join_all(pieces, "kit_trooper_torso")


def arm_kit(arm):
    t = tree_of(arm)
    pieces = [
        # the bell over the shoulder, flaring as it falls
        plate("bell", t, -0.08, 0.008, D(-115), D(115), 0.011, rows=5, cols=10, flare=lambda s: 0.012 * (1 - s) ** 2),
        # the upper arm's plate, open on the inner side
        plate("bicep", t, -0.188, -0.092, D(-138), D(138), 0.009, rows=4, cols=10),
    ]
    return join_all(pieces, "kit_trooper_arm")


def fore_kit(fore):
    t = tree_of(fore)
    return join_all([plate("forearm", t, -0.128, -0.022, D(-150), D(150), 0.008, rows=4, cols=10, flare=lambda s: 0.004 * s)], "kit_trooper_fore")


def thigh_kit(thigh):
    t = tree_of(thigh)
    pieces = [
        plate("thighF", t, -0.212, -0.045, D(18), D(162), 0.01, rows=5, cols=9),
        plate("thighB", t, -0.2, -0.06, D(202), D(338), 0.009, rows=4, cols=7),
    ]
    return join_all(pieces, "kit_trooper_thigh")


def shin_kit(shin):
    t = tree_of(shin)
    pieces = [
        plate("shinF", t, -0.198, -0.04, D(12), D(168), 0.009, rows=5, cols=9),
        plate("calf", t, -0.172, -0.058, D(205), D(335), 0.008, rows=4, cols=7),
        # the knee: a cap standing out in front, over the top of the shin plate
        plate("knee", t, -0.052, 0.012, D(48), D(132), 0.019, rows=4, cols=6, flare=lambda s: 0.005 * math.sin(math.pi * s)),
    ]
    return join_all(pieces, "kit_trooper_shin")


def helmet_kit():
    """the helmet in the head's frame: a shell over the skull, the front lower and flatter as a face plate, a brow over two lenses that sweep down and out, a
    ridge down the middle to a down-turned grille, vents on the cheeks, discs over the ears"""
    bm = bmesh.new()
    segs, rings = (24, 16) if HI else (16, 10)
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    for v in bm.verts:
        dx, dy, dz = v.co.x, v.co.z, -v.co.y
        x, y, z = dx * 0.127, dy * 0.136 + 0.014, dz * 0.133 - 0.004
        front = max(0.0, dz)
        # the face plate: the lower front pulled flatter and down to the chin; the back cut higher
        if dy < 0.25:
            low = min(1.0, (0.25 - dy) / 1.1)
            z = z - 0.016 * front * low
            y = y - 0.03 * front * low * (0.5 + 0.5 * front)
            x = x * (1 - 0.1 * low * front)
        # the brow: a ridge over the lenses
        brow = math.exp(-(((y - 0.034) / 0.008) ** 2)) * front ** 2
        z += 0.004 * brow
        v.co = P(x, y, z)
    # (open underneath: the rim lower at the front than behind)
    gone = [v for v in bm.verts if -v.co.y > -0.02 and v.co.z < -0.112 or v.co.z < -0.075 + 0.0 * v.co.x and -v.co.y <= -0.02]
    bmesh.ops.delete(bm, geom=gone, context="VERTS")
    me = bpy.data.meshes.new("shell")
    bm.to_mesh(me)
    bm.free()
    shell = bpy.data.objects.new("shell", me)
    bpy.context.collection.objects.link(shell)
    # (the normals out: the sphere's own; a rim turned in at the open edge)
    for p in shell.data.polygons:
        p.use_smooth = True
    sbm = bmesh.new()
    sbm.from_mesh(shell.data)
    edge = [e for e in sbm.edges if e.is_boundary]
    made = bmesh.ops.extrude_edge_only(sbm, edges=edge)
    for v in [g for g in made["geom"] if isinstance(g, bmesh.types.BMVert)]:
        c = Vector((v.co.x, v.co.y, 0.0))
        v.co -= c.normalized() * 0.005 if c.length > 1e-6 else Vector((0, 0, 0))
    bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)
    sbm.to_mesh(shell.data)
    sbm.free()
    tag(shell, 0)
    pieces = [shell]
    # the lenses: dark, glossy, sweeping down and out at their outer corners
    for s in (1, -1):
        pieces.append(ellipsoid("lens", (s * 0.043, 0.012, 0.118), (0.029, 0.017, 0.009), 1, rot=(0.12, 0, s * -0.32)))
        # vents on the cheeks: a grey bar with three slits
        pieces.append(box("vent", (s * 0.06, -0.05, 0.096), (0.03, 0.012, 0.01), 2, rot=(0, s * 0.55, s * 0.25)))
        # the discs over the ears, and a bolt in each
        pieces.append(ellipsoid("ear", (s * 0.128, -0.006, -0.012), (0.012, 0.032, 0.032), 2, seg=(12, 6)))
        pieces.append(ellipsoid("bolt", (s * 0.14, -0.006, -0.012), (0.006, 0.01, 0.01), 0, seg=(6, 4)))
        # a grey stripe along each side of the dome
        pieces.append(box("stripe", (s * 0.112, 0.06, 0.02), (0.006, 0.012, 0.08), 2, rot=(0.0, s * 0.18, 0.0), bevel=0.001))
    # the ridge down the middle, from the brow to the grille
    pieces.append(box("ridge", (0.0, -0.012, 0.13), (0.014, 0.05, 0.012), 0, rot=(0.35, 0, 0)))
    # the grille: a dark plate turning down at its corners, and the grey slats across it
    pieces.append(box("mouth", (0.0, -0.066, 0.112), (0.05, 0.022, 0.012), 1, rot=(0.25, 0, 0)))
    for s in (1, -1):
        pieces.append(box("mouthc", (s * 0.03, -0.078, 0.104), (0.022, 0.016, 0.011), 1, rot=(0.25, s * 0.4, s * 0.5)))
    for i in range(5):
        pieces.append(box("slat", (-0.02 + i * 0.01, -0.066, 0.12), (0.003, 0.018, 0.005), 2, rot=(0.25, 0, 0), bevel=0.0005))
    return join_all(pieces, "kit_trooper_helmet")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = {"torso": body.torso(), "arm": body.arm_up(), "fore": body.fore(), "thigh": body.thigh(), "shin": body.shin()}
    kit = {
        "torso": torso_kit(parts["torso"]),
        "arm": arm_kit(parts["arm"]),
        "fore": fore_kit(parts["fore"]),
        "thigh": thigh_kit(parts["thigh"]),
        "shin": shin_kit(parts["shin"]),
    }
    kit["helmet"] = helmet_kit()
    # occlusion: each kit piece against itself and the part it lies on
    for name, ob in kit.items():
        placed = [(ob, Matrix.Identity(4))] + ([(parts[name], Matrix.Identity(4))] if name in parts else [])
        ao = occlusion(placed, 32 if HI else 16)
        a = ob.data.attributes.new("_AO", "FLOAT", "POINT")
        key = [k for k in ao if k[0] == ob.name][0]
        for i, val in enumerate(ao[key]):
            a.data[i].value = val
    for ob in parts.values():
        bpy.data.objects.remove(ob, do_unlink=True)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for ob in kit.values():
        ob.select_set(True)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "armour.glb" if HI else "armour.lo.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_attributes=True, export_normals=True, export_materials="NONE", export_yup=True, export_apply=False)
    print("ARMOUR", path, {n: sum(len(p.vertices) - 2 for p in ob.data.polygons) for n, ob in kit.items()})


main()
