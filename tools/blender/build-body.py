# The sculpted body of a person (2026-11-04; the user: "a more AAA graphical feel to the NPCs/characters/beasts and their animations",
# "you have blender available to refine the models").
#
# Run headless:  blender --background --python tools/blender/build-body.py -- <out-dir> [--lo]
# It builds the parts models.tsx `buildHumanoid` draws a person from and writes <out-dir>/body.glb (body.lo.glb with --lo, fewer faces):
#   torso (hips, waist, chest, shoulders, neck), arm (shoulder to elbow), fore (elbow to wrist, then the hand), thigh, shin (knee to
#   ankle, then the boot) and head (skull, brow, nose, lips, chin, ears; the eyes stay the code's).
# Every part is in the units and axes of the code (y up, +z the way the figure faces, +x its left) with its origin at its own joint,
# the limbs hanging along -y; client/src/components/Map/interiors/body.ts fits them to each pose.
# Per vertex: `_AO` (ambient occlusion from the whole figure standing, multiplied into the colour the part is dressed in) and
# `_REGION` (which dressed colour: see REGIONS in body.ts). Original shapes, built from lofted sections and displaced spheres: CC0.
import bpy, bmesh, math, sys, os, random
from mathutils import Vector, Matrix, bvhtree
sys.dont_write_bytecode = True  # (no __pycache__ beside the script)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shape import *  # noqa: F401,F403 (the helpers shared with build-creature.py)
from shape import OUT, HI

# ---- The pieces -----------------------------------------------------------------------------------------------------------------------

# A woman's trunk (2026-12-03, the user: "Do we have different facial textures/body meshes for female and male characters? If not we need these"):
# the hips wider and fuller, the waist narrower, the ribs and shoulders narrower, the neck slimmer, and a bust in place of the pectorals
TORSO_F = [
    (-0.105, 0.118, 0.080, -0.006, 2.4, 1),
    (-0.070, 0.158, 0.098, -0.012, 2.3, 1),
    (-0.020, 0.160, 0.094, -0.012, 2.3, 1),
    (0.040, 0.136, 0.082, -0.004, 2.3, 0),
    (0.110, 0.112, 0.074, 0.000, 2.2, 0),
    (0.170, 0.126, 0.084, 0.002, 2.2, 0),
    (0.230, 0.152, 0.096, 0.006, 2.3, 0),
    (0.290, 0.166, 0.098, 0.004, 2.4, 0),
    (0.335, 0.168, 0.093, 0.000, 2.6, 0),
    (0.375, 0.128, 0.080, -0.004, 2.5, 0),
    (0.405, 0.076, 0.059, -0.004, 2.2, 2),
    (0.425, 0.049, 0.047, 0.004, 2.0, 2),
    (0.470, 0.041, 0.044, 0.006, 2.0, 2),
]

def torso(fem=False):
    p = Part("torso_f" if fem else "torso")
    # (y, rx, rz, centre z, n): hips and seat, waist, ribs, chest and shoulders, the slope of the trapezius, the neck. Kept inside the
    # lathe the garments wrap (models.tsx `upper`), by a few per cent. Region: 1 the hips, 0 the trunk, 2 the neck
    spec = TORSO_F if fem else [
        (-0.105, 0.112, 0.078, -0.004, 2.4, 1),
        (-0.070, 0.148, 0.094, -0.010, 2.3, 1),
        (-0.020, 0.152, 0.092, -0.010, 2.3, 1),
        (0.040, 0.138, 0.084, -0.004, 2.3, 0),
        (0.110, 0.122, 0.078, 0.000, 2.2, 0),
        (0.170, 0.138, 0.090, 0.002, 2.2, 0),
        (0.230, 0.168, 0.104, 0.004, 2.3, 0),
        (0.290, 0.182, 0.109, 0.004, 2.4, 0),
        (0.335, 0.178, 0.100, 0.000, 2.6, 0),
        (0.375, 0.135, 0.083, -0.004, 2.5, 0),
        (0.405, 0.080, 0.062, -0.004, 2.2, 2),
        (0.425, 0.052, 0.050, 0.004, 2.0, 2),
        (0.470, 0.043, 0.046, 0.006, 2.0, 2),
    ]
    sec = [(P(0, y, cz), X, Z, rx, rz, n) for (y, rx, rz, cz, n, _) in spec]
    sec, reg = dense(sec, [s[5] for s in spec], 2)
    p.loft(sec, 16 if HI else 10, reg)
    ob = p.object()
    # the pectorals and the blades of the shoulders, the glutes and the groove of the spine: small displacements along the normal
    for v in ob.data.vertices:
        x, y, z = v.co.x, v.co.z, -v.co.y
        d = 0.0
        if fem and z > 0.0:
            # (the bust: two soft rounds on the front of the chest, a little apart and a little out to the sides)
            d += 0.024 * math.exp(-((abs(x) - 0.058) ** 2 / (2 * 0.031 ** 2) + (y - 0.245) ** 2 / (2 * 0.033 ** 2))) * smooth(0.0, 0.05, z)
        elif z > 0.02 and 0.22 < y < 0.34:
            d += 0.0045 * math.exp(-((abs(x) - 0.075) ** 2 / 0.00045 + (y - 0.285) ** 2 / 0.0006))
        if z < -0.02:
            d += 0.004 * math.exp(-((abs(x) - 0.08) ** 2 / 0.0008 + (y - 0.30) ** 2 / 0.0012))
            d -= 0.0035 * math.exp(-(x * x / 0.00006)) * smooth(0.0, 0.1, y) * (1 - smooth(0.3, 0.38, y))
            d += (0.009 if fem else 0.006) * math.exp(-((abs(x) - 0.065) ** 2 / 0.0007 + (y + 0.04) ** 2 / 0.0005))
        if d:
            n = v.normal
            v.co += Vector((n.x * d, n.y * d, 0.0)) * 1.0 + Vector((0, 0, n.z * d)) * 0.0
    return ob

def arm_up():
    p = Part("arm")
    L = 0.225  # shoulder to elbow
    spec = [(0.0, 0.050, 0.048), (0.12, 0.054, 0.053), (0.35, 0.049, 0.051), (0.55, 0.046, 0.053), (0.80, 0.039, 0.042), (0.95, 0.036, 0.038)]
    sec = [(P(0.0, -t * L, 0.0), X, Z, rx, rz, 2.1) for (t, rx, rz) in spec]
    sec, reg = dense(sec, [0] * len(sec), 2)
    sec, reg = rounded(sec, reg, 0.038, 3)
    p.loft(sec, AROUND, reg)
    return p.object()

def fore():
    p = Part("fore")
    # elbow to the hand's centre (0.19 below the elbow): the forearm, the wrist at 0.15, the palm (thin across, wide front to back) to the
    # knuckles at 0.21; then four fingers of three joints each and the thumb (2026-12-03, the user: "Maybe we need to overhaul character hand
    # with fingers too?": the hand was a paddle, the fingers one lump)
    spec = [
        (0.000, 0.037, 0.039, 2.1, 0.0, 0.0, 0),
        (0.030, 0.041, 0.043, 2.1, 0.0, 0.0, 0),
        (0.080, 0.037, 0.040, 2.1, 0.0, 0.0, 0),
        (0.125, 0.029, 0.031, 2.1, 0.0, 0.0, 0),
        (0.150, 0.023, 0.026, 2.2, 0.0, 0.0, 0),
        (0.165, 0.020, 0.027, 2.4, 0.0, 0.002, 1),
        (0.180, 0.018, 0.031, 2.8, 0.0, 0.003, 1),
        (0.196, 0.016, 0.031, 2.8, -0.002, 0.004, 1),
        (0.204, 0.013, 0.029, 2.6, -0.003, 0.005, 1),
    ]
    sec = [(P(du, -t, dv), X, Z, ru, rv, n) for (t, ru, rv, n, du, dv, _) in spec]
    sec, reg = dense(sec, [s[6] for s in spec], 2)
    sec, reg = rounded(sec, reg, 0.012, 3)
    p.loft(sec, AROUND, reg)
    ob = p.object()
    # the thumb: a tapered tube from the base of the palm, forward and down
    t = Part("thumb")
    pts = [(-0.012, -0.172, 0.027, 0.0105), (-0.016, -0.192, 0.042, 0.0095), (-0.016, -0.212, 0.052, 0.0085), (-0.014, -0.226, 0.056, 0.007)]
    ts = [(P(x, y, z), X, Z, r, r, 2.0) for (x, y, z, r) in pts]
    ts, treg = rounded(ts, [1] * len(ts), 0.007, 2)
    t.loft(ts, 8, treg)
    return join([ob, t.object()] + fingers(), "fore")

# The fingers of a hand (the left: its palm toward -x, the body; the thumb forward): from the knuckles, side by side front to back, each of three
# joints curled toward the palm, loosely, as a hand at rest or round a grip is. Lengths and widths as a hand's: the middle the longest, the little
# the shortest and thinnest. Each a lofted tube whose sections turn with the curl; region 1, the hand
FINGERS = [
    # (front-back place at the knuckle, length against the middle finger's, width against it, how far it spreads from the middle, curl)
    (0.0245, 0.92, 1.0, 0.08, 1.00),
    (0.0115, 1.00, 1.0, 0.02, 1.05),
    (-0.0012, 0.95, 0.94, -0.04, 1.12),
    (-0.0130, 0.78, 0.84, -0.11, 1.2),
]
FINGER_BONES = [0.0245, 0.0160, 0.0130]   # the middle finger's three bones (a hand of this figure: 5.4 cm of finger to a 6 cm palm)
FINGER_CURL = [0.32, 0.5, 0.36]            # each joint's bend toward the palm (radians), at rest round a grip
def fingers():
    out = []
    for (fz, long, wide, spread, curl) in FINGERS:
        p = Part("finger")
        at = [-0.004, -0.199, fz]
        bend = 0.0
        sections = []
        radius = [0.0073 * wide, 0.0067 * wide, 0.0060 * wide, 0.0051 * wide]
        for i, (bone, turn) in enumerate(zip(FINGER_BONES, FINGER_CURL)):
            bend += turn * curl
            d = [-math.sin(bend) * math.cos(spread), -math.cos(bend) * math.cos(spread), math.sin(spread)]
            # (each section square to the finger: across it front to back, and toward the palm)
            u = P(-d[1], d[0], 0)
            u = u.normalized()
            # (on a phone a section at each joint only, and fewer sides)
            for s in ((0.0, 0.5) if HI else (0.0,)):
                c = [at[k] + d[k] * bone * long * s for k in range(3)]
                r = radius[i] + (radius[i + 1] - radius[i]) * s
                sections.append((P(*c), u, Z, r * 0.92, r, 2.2))
            at = [at[k] + d[k] * bone * long for k in range(3)]
        sections.append((P(*at), u, Z, radius[3] * 0.92, radius[3], 2.2))
        sections, reg = rounded(sections, [1] * len(sections), 0.0045, 3 if HI else 1)
        p.loft(sections, 8 if HI else 5, reg)
        out.append(p.object())
    return out

def thigh():
    p = Part("thigh")
    L = 0.25  # hip to knee
    spec = [(0.0, 0.066, 0.068, 0.0), (0.18, 0.068, 0.072, 0.003), (0.45, 0.062, 0.067, 0.004), (0.75, 0.052, 0.056, 0.003), (0.95, 0.047, 0.050, 0.002)]
    sec = [(P(0.0, -t * L, dz), X, Z, rx, rz, 2.1) for (t, rx, rz, dz) in spec]
    sec, reg = dense(sec, [0] * len(sec), 2)
    sec, reg = rounded(sec, reg, 0.046, 3)
    p.loft(sec, AROUND, reg)
    return p.object()

def shin():
    p = Part("shin")
    # the knee down to the ankle (0.23), the calf bulging behind
    spec = [(0.000, 0.047, 0.050, 0.0), (0.040, 0.050, 0.055, -0.004), (0.095, 0.048, 0.055, -0.009), (0.160, 0.037, 0.041, -0.004), (0.205, 0.029, 0.032, 0.0), (0.230, 0.028, 0.030, 0.0)]
    sec = [(P(0.0, -t, dz), X, Z, rx, rz, 2.1) for (t, rx, rz, dz) in spec]
    sec, reg = dense(sec, [0] * len(sec), 2)
    p.loft(sec, AROUND, reg, cap_start=True, cap_end=False)
    ob = p.object()
    # the boot: along +z, ankle-high, the heel behind the shin, the toe box low and round; its sole 0.08 below the ankle
    f = Part("foot")
    fy = -0.230
    fs = [(-0.058, 0.036, 0.044, -0.045, 2.2), (-0.030, 0.038, 0.052, -0.040, 2.3), (0.020, 0.041, 0.040, -0.043, 2.5), (0.075, 0.044, 0.032, -0.050, 2.6), (0.120, 0.040, 0.026, -0.057, 2.5), (0.152, 0.030, 0.018, -0.063, 2.3)]
    sec = [(P(0, fy + cy, z), X, Y, rx, ry, n) for (z, rx, ry, cy, n) in fs]
    sec, reg = dense(sec, [1] * len(sec), 2)
    sec, reg = rounded(sec, reg, 0.016, 3)
    f.loft(sec, AROUND, reg)
    return join([ob, f.object()], "shin")

# ---- The head -------------------------------------------------------------------------------------------------------------------------

# What a species with a muzzle has in place of a nose and lips: how far the front of the face is pushed out, and its width, height and centre
SNOUTS = {"muzzle": (0.045, 0.036, 0.034, -0.040), "long": (0.075, 0.030, 0.030, -0.040), "short": (0.022, 0.030, 0.028, -0.030), "pig": (0.034, 0.050, 0.032, -0.036), "flat": None}

def head(variant="human", name="head"):
    # a dense sphere pushed into a skull: the ellipsoid, the jaw, then the features each as a small bump or hollow along the surface. The
    # variants are for species that are not shaped like a human's face: a snout, a muzzle, a pig's disc (the code draws the nose of the human
    # one, a trunk or a beak onto the flat one)
    segs, rings = (72, 56) if HI else (32, 24)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    layer = bm.verts.layers.float.new("_REGION")
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    mark = me.attributes.new("_MARK", "FLOAT", "POINT")
    snout = SNOUTS.get(variant)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    FEATURE = 1.45
    BX, BY, BZ = 0.100, 0.118, 0.112
    for v in me.vertices:
        dx, dy, dz = v.co.x, v.co.z, -v.co.y  # the unit direction in three's axes
        x, y, z = dx * BX, dy * BY, dz * BZ
        front = smooth(0.0, 0.8, dz)
        low = smooth(-0.05, -0.95, dy)  # the jaw tapers, the chin comes forward and down
        x *= 1.0 - 0.24 * low
        z += 0.012 * low * smooth(0.2, 0.9, dz)
        y -= 0.012 * low
        z -= 0.006 * smooth(0.0, 0.9, dy) * (1 - front)
        if snout:
            push, srx, sry, scy = snout
            z += push * math.exp(-0.5 * ((x / srx) ** 2 + ((y - scy) / sry) ** 2)) * smooth(0.25, 0.9, dz)
        nx, ny, nz = dx / BX, dy / BY, dz / BZ
        nl = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
        nx, ny, nz = nx / nl, ny / nl, nz / nl
        if dz > 0.05:
            def bump(cx, cy, cz, rx, ry, rz, h):
                nonlocal x, y, z
                d2 = ((abs(x) - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2
                g = math.exp(-0.5 * d2) * h * FEATURE
                x += g * nx
                y += g * ny
                z += g * nz
            bump(0.040, 0.016, 0.098, 0.024, 0.016, 0.03, -0.009)   # the eye sockets
            bump(0.042, 0.040, 0.100, 0.034, 0.011, 0.03, 0.0065)   # the brow ridge
            bump(0.0, 0.032, 0.106, 0.018, 0.014, 0.03, 0.002)      # between the brows
            if variant == "human":
                bump(0.0, 0.0, 0.108, 0.010, 0.026, 0.03, 0.009)        # the bridge of the nose
                bump(0.0, -0.018, 0.112, 0.014, 0.013, 0.03, 0.0125)    # its tip
                bump(0.016, -0.023, 0.106, 0.009, 0.008, 0.03, 0.004)   # the wings
            bump(0.070, -0.012, 0.075, 0.024, 0.024, 0.04, 0.005)   # the cheekbones
            bump(0.062, -0.052, 0.07, 0.022, 0.022, 0.04, -0.004)   # the hollow below
            if variant == "human":
                bump(0.0, -0.046, 0.108, 0.022, 0.0055, 0.03, 0.005)    # the upper lip
                bump(0.0, -0.058, 0.106, 0.021, 0.0065, 0.03, 0.0055)   # the lower lip
                bump(0.0, -0.0515, 0.11, 0.026, 0.004, 0.03, -0.0022)  # the line of the mouth
                bump(0.0, -0.072, 0.104, 0.011, 0.007, 0.03, -0.0035)   # under the lip
            bump(0.0, -0.088, 0.100, 0.020, 0.016, 0.04, 0.007 if variant == "human" else 0.004)     # the chin
        if snout:
            # darkness painted where a muzzle has a nose and a mouth: the pad at the tip, the nostrils in it, the line of the lips
            tipz = 0.112 + snout[0]
            ty = snout[3]
            m = 0.0
            m += 0.9 * math.exp(-0.5 * ((x / 0.022) ** 2 + ((y - ty) / 0.016) ** 2 + ((z - tipz + 0.002) / 0.014) ** 2))
            m += 0.9 * math.exp(-0.5 * (((abs(x) - 0.011) / 0.005) ** 2 + ((y - ty + 0.006) / 0.005) ** 2 + ((z - tipz) / 0.008) ** 2))
            if variant != "flat":
                m += 0.7 * math.exp(-0.5 * ((x / 0.06) ** 2 + ((y + 0.052) / 0.0035) ** 2 + ((z - 0.07 - snout[0] * 0.5) / 0.05) ** 2))
            mark.data[v.index].value = min(1.0, m)
        v.co = Vector((x, -z, y))
    # the ears: a flattened oval on each side, a hollow in its outer face
    ears = []
    for s in (1, -1):
        e_bm = bmesh.new()
        bmesh.ops.create_uvsphere(e_bm, u_segments=16 if HI else 8, v_segments=12 if HI else 6, radius=1.0)
        e_me = bpy.data.meshes.new("ear")
        e_bm.to_mesh(e_me)
        e_bm.free()
        for v in e_me.vertices:
            dx, dy, dz = v.co.x, v.co.z, -v.co.y
            out = dx * 0.010
            if dx > 0.1:
                out -= 0.006 * math.exp(-((dy * 1.3) ** 2 + (dz * 1.4) ** 2))
            v.co = Vector((s * (0.101 + out), -(dz * 0.020 * (1.0 + 0.2 * dy) - 0.012 + 0.004 * dy), dy * 0.030 - 0.003))
        e_ob = bpy.data.objects.new("ear", e_me)
        bpy.context.collection.objects.link(e_ob)
        e_ob.data.attributes.new("_REGION", "FLOAT", "POINT")
        e_ob.data.attributes.new("_MARK", "FLOAT", "POINT")
        for v in e_ob.data.vertices:
            e_ob.data.attributes["_REGION"].data[v.index].value = 3.0
        ears.append(e_ob)
    for o in [ob] + ears:
        for poly in o.data.polygons:
            poly.use_smooth = True
    joined = join([ob] + ears, name)
    # (the dense sphere carries the features; collapse it to a budget, the vertex colours and their regions kept)
    bpy.context.view_layer.objects.active = joined
    joined.select_set(True)
    mod = joined.modifiers.new("budget", "DECIMATE")
    mod.ratio = 0.2 if HI else 0.1
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="budget")
    for poly in joined.data.polygons:
        poly.use_smooth = True
    return joined

def beak():
    """a bird-like species' beak, from the middle of the face forward: one region, coloured by the code"""
    p = Part("beak")
    sec = [(P(0, -0.010, 0.085), X, Y, 0.030, 0.022, 2.4), (P(0, -0.014, 0.130), X, Y, 0.024, 0.020, 2.4), (P(0, -0.022, 0.170), X, Y, 0.012, 0.014, 2.3), (P(0, -0.034, 0.195), X, Y, 0.004, 0.008, 2.2)]
    sec, reg = dense(sec, [0] * 4, 3)
    p.loft(sec, AROUND, reg)
    ob = p.object()
    ob.data.attributes.new("_MARK", "FLOAT", "POINT")
    return ob

# ---- Ambient occlusion from the whole figure standing ------------------------------------------------------------------------------------

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = {"torso": torso(), "arm": arm_up(), "fore": fore(), "thigh": thigh(), "shin": shin(), "head": head()}
    variants = {"head_" + v: head(v, "head_" + v) for v in ("muzzle", "long", "short", "pig", "flat")}
    variants["beak"] = beak()
    variants["torso_f"] = torso(True)
    # a figure standing in the code's frame (hips at y 0.56), the arms by the sides and the legs straight: for the occlusion only. Both
    # sides are placed so each shades the trunk and the other
    def at(x, y, z):
        return Matrix.Translation(P(x, y, z))
    flip = Matrix.Scale(-1, 4, Vector((1, 0, 0)))
    one = [
        (parts["arm"], at(0.19, 0.56 + 0.34, 0)),
        (parts["fore"], at(0.215, 0.56 + 0.12, -0.01)),
        (parts["thigh"], at(0.085, 0.56, 0)),
        (parts["shin"], at(0.0892, 0.31, 0.025)),
    ]
    placed = [(parts["torso"], at(0, 0.56, 0)), (parts["head"], at(0, 0.56 + 0.525, 0.005))] + one + [(ob, flip @ m) for ob, m in one]
    ao = occlusion(placed, 40 if HI else 20)
    for name, ob in parts.items():
        a = ob.data.attributes.new("_AO", "FLOAT", "POINT")
        # (the limbs are placed twice: the left one's values stand for both)
        key = [k for k in ao if k[0] == ob.name][0]
        for i, val in enumerate(ao[key]):
            a.data[i].value = val
    # (the species' heads, with the neck under them; the beak on its own)
    for name, ob in variants.items():
        placed_v = [(parts["torso"], at(0, 0.56, 0)), (ob, at(0, 0.56 + 0.525, 0.005))] if name not in ("beak", "torso_f") else [(ob, at(0, 0.56, 0))] + [(o, m) for (o, m) in placed[1:]] if name == "torso_f" else [(ob, Matrix.Identity(4))]
        ao_v = occlusion(placed_v, 40 if HI else 20)
        a = ob.data.attributes.new("_AO", "FLOAT", "POINT")
        key = [k for k in ao_v if k[0] == ob.name][0]
        for i, val in enumerate(ao_v[key]):
            a.data[i].value = val
    parts.update(variants)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for ob in parts.values():
        ob.select_set(True)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "body.glb" if HI else "body.lo.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_attributes=True, export_normals=True, export_materials="NONE", export_yup=True, export_apply=False)
    print("BODY", path, {n: len(ob.data.polygons) for n, ob in parts.items()})

# (imported by build-armour.py for the parts, without building the file)
if __name__ == "__main__":
    main()
