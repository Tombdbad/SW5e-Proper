# The heads of the species that are not a person's face with something added (2026-11-05; the user: "use these images as inspiration to update the
# head meshes and textures, normal maps etc. using the full scope of Mixar tools"; the references are tools/refs/species/<slug>/, fetched by
# tools/refs/species.py). Until now these species were drawn on a person's head (a Mon Calamari had a human face with goggle eyes stuck on its
# sides, a Trandoshan and a Besalisk a human face), or out of the code's primitives (a Zabrak's crown of five cones, a Nautolan's six tubes).
#
# Run headless:  blender --background --python tools/blender/build-species.py -- <out-dir> [--lo] [--maps <dir>] [--only moncal,rodian]
# Or live, from the open Mixar session's Python console (builds them into a `claude_species` collection beside their reference stills, bakes their
# maps into tools/refs/cache/species/, and renders tools/refs/cache/species-*.png; never resets the scene, never exports):
#   p=r"C:\Users\Admin\Desktop\SW5E\SW5e-Proper\tools\blender\build-species.py"; exec(compile(open(p).read(),p,"exec"),{"__file__":p,"__name__":"__main__"})
#
# It writes
#   <out-dir>/species.glb   a LOW head for each species of HEADS (`sphead_<key>`, _REGION 0 skin, 1 horn and bone, 2 lips and the inside of the mouth,
#                           3 fur (2026-11-30: the code draws it in the fur finish, with its shells); _AO per vertex; texture coordinates already in its
#                           cell of the species atlas), and the parts that grow out of a head (PARTS: `horns_crown`, `horns_curl`, `horns_sweep`,
#                           `head_tentacles`, and the ones made for one species' head and drawn with it, HEAD_PARTS)
#   <maps>/species_{normal,ao,color}.png   the atlas, 2048 x 2048, a cell a head (CELLS, 6 by 6 since 2026-11-30): the tangent-space normal map and the
#                           occlusion baked from the HIGH head (about 60k quads) onto the LOW one (about 3k triangles), and a colour map that the skin's
#                           colour multiplies (mottling, the grooves between scales, the paler throat, the darker lips)
#   <out-dir>/species.json  for each head: its cell, where its eyes are and how big (the code draws the eyes), which of the code's own additions
#                           (ears, snout, crest, horns) the head already has, and the parts drawn with it
# The method is build-head.py's: a sphere pushed into a skull and then into features (humps, hollows and creases along lines), the coarse ones on
# both heads, the fine ones (wrinkles, scales, lumps) on the high one only, so that they reach the low head through its normal map.
# Axes and units are the code's (y up, +z the way the face looks, metres; the middle of the skull the origin). Original shapes: CC0.
import bpy, bmesh, math, os, sys, json, importlib.util, random
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import shape
from shape import P, smooth, HI, join, occlusion

def _load(name, file):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, file))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod

H = _load("build_head_for_species", "build-head.py")
G = _load("build_gear_for_species", "build-gear.py")
gauss, g2, line, l2 = H.gauss, H.g2, H.line, H.l2

LIVE = "bpy" in sys.modules and not bpy.app.background
def arg(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
MAPS = arg("--maps") or (os.path.join(REPO, "tools", "refs", "cache", "species") if LIVE else None)
ONLY = arg("--only") or (getattr(__import__("builtins"), "SPECIES_ONLY", None) if LIVE else None)
CELL = 512
ATLAS = 2048
FAST = "--fast" in sys.argv or bool(getattr(__import__("builtins"), "SPECIES_FAST", False))

# ---- Fine detail: lumps and scales ------------------------------------------------------------------------------------------------------
def _hash(i, j, k, s):
    h = ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791) ^ (s * 2654435761)) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 0x45D9F3B) & 0xFFFFFFFF
    h = ((h ^ (h >> 16)) * 0x45D9F3B) & 0xFFFFFFFF
    h ^= h >> 16
    return (h & 1023) / 1023.0, ((h >> 10) & 1023) / 1023.0, ((h >> 20) & 1023) / 1023.0

def cells(x, y, z, size, seed=1):
    """the distances to the nearest and the next nearest of a jittered lattice of points (Worley): F2 - F1 is small on the line between two
    cells, which is the groove between two scales; F1 small is the middle of a lump"""
    px, py, pz = x / size, y / size, z / size
    ix, iy, iz = math.floor(px), math.floor(py), math.floor(pz)
    f1 = f2 = 9.0
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                hx, hy, hz = _hash(ix + a, iy + b, iz + c, seed)
                dx, dy, dz = ix + a + hx - px, iy + b + hy - py, iz + c + hz - pz
                d = math.sqrt(dx * dx + dy * dy + dz * dz)
                if d < f1:
                    f1, f2 = d, f1
                elif d < f2:
                    f2 = d
    return f1, f2

def scales(x, y, z, size, depth, seed=1):
    """scales: each cell domed, the borders sunk; (displacement, groove 0..1)"""
    f1, f2 = cells(x, y, z, size, seed)
    groove = math.exp(-(((f2 - f1) / 0.12) ** 2))
    return depth * (0.55 * (1 - f1) - groove), groove

def lumps(x, y, z, size, depth, seed=2):
    f1, _ = cells(x, y, z, size, seed)
    return depth * math.exp(-((f1 / 0.55) ** 2))

def folds(y, x, y0, y1, n, depth, w, half):
    """n horizontal creases between y0 and y1, each bowed a little, fading out beyond |x| > half"""
    d = 0.0
    for i in range(n):
        yy = y0 + (y1 - y0) * (i + 0.5) / n + 0.004 * (x / max(half, 1e-3)) ** 2
        d -= depth * math.exp(-0.5 * ((y - yy) / w) ** 2)
    return d * math.exp(-((x / half) ** 4))

# ---- The heads ---------------------------------------------------------------------------------------------------------------------------
# Each is a function of a unit direction (dx, dy, dz) and the level (0 the low head, 1 the high one) giving the point and, on the high head, a colour
# multiplier (the skin's colour multiplies it in the game: 1 is the skin itself). `front` is how much the direction faces forward.
def skull(dx, dy, dz, bx, by, bz, jaw=0.24, chin=0.012):
    x, y, z = dx * bx, dy * by, dz * bz
    low = smooth(-0.05, -0.95, dy)
    x *= 1.0 - jaw * low
    z += chin * low * smooth(0.2, 0.9, dz)
    y -= 0.012 * low
    return x, y, z

def along_normal(x, y, z, bx, by, bz, d):
    nx, ny, nz = x / bx ** 2, y / by ** 2, z / bz ** 2
    l = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    return x + d * nx / l, y + d * ny / l, z + d * nz / l

def socket(x, y, z, e, rim=0.010, hollow=0.024):
    """a raised lid round an eye the code draws (centre e[0..2], radius e[3]), and the hollow it sits in"""
    d = 0.0
    for s in (1, -1):
        ex, ey, ez, r = s * e[0], e[1], e[2], e[3]
        dist = math.sqrt((x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2)
        d += rim * math.exp(-(((dist - r * 1.08) / (r * 0.28)) ** 2)) - hollow * math.exp(-((dist / (r * 0.85)) ** 2))
    return d

EYES = {
    # where the code draws the eyes (models.tsx: "side", "big", the person's) and how big; the head's sockets are made for them
    "side": (0.088, 0.030, 0.050, 0.042),
    "big": (0.052, 0.018, 0.085, 0.036),
    "small": (0.040, 0.015, 0.092, 0.017),
}

def moncal(dx, dy, dz, lv):
    """Mon Calamari (Ackbar): a tall dome leaning back, goggle eyes far out at the sides, no chin, a wide fish mouth with a heavy lower lip, lumpy,
    mottled skin"""
    bx, by, bz = 0.097, 0.150, 0.104
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.08, chin=0.0)
    up = smooth(0.0, 1.0, dy)
    z -= 0.050 * up * up
    x *= 1.0 - 0.16 * up
    low = smooth(-0.2, -1.0, dy)
    z += 0.032 * low * smooth(0.1, 0.9, dz)   # (the mouth stands out; the chin does not)
    front = smooth(0.05, 0.35, dz)
    d = socket(x, y, z, EYES["side"], 0.012, 0.03)
    d += front * (0.009 * gauss(x, y, 0.0, -0.010, 0.018, 0.040)                       # a low ridge where a nose would be
                  - 0.005 * g2(x, y, 0.011, -0.050, 0.003, 0.007)                     # two slits for nostrils
                  + 0.026 * gauss(x, y, 0.0, -0.066, 0.058, 0.016)                     # the upper lip's mass
                  + 0.036 * gauss(x, y, 0.0, -0.100, 0.052, 0.018)                     # the heavy lower lip
                  - 0.020 * line(x, y, [(-0.072, -0.100), (-0.040, -0.086), (0.0, -0.082), (0.040, -0.086), (0.072, -0.100)], 0.0034)
                  - 0.006 * l2(x, y, [(0.030, 0.012), (0.048, -0.030), (0.066, -0.080)], 0.006)    # the fold from eye to mouth
                  - 0.004 * l2(x, y, [(0.020, 0.060), (0.045, 0.075), (0.070, 0.070)], 0.006))     # and over the eye
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.010, 0.0018) + lumps(x, y, z, 0.004, 0.0006, 5)
        d += front * folds(y, x, 0.045, 0.110, 5, 0.0009, 0.0028, 0.05)
        mott = cells(x, y, z, 0.018, 9)[0]
        col = 0.80 + 0.22 * smooth(0.25, 0.75, mott)
        col *= 1.0 - 0.18 * front * line(x, y, [(-0.06, -0.093), (0.0, -0.087), (0.06, -0.093)], 0.006)
        col *= 1.0 + 0.10 * smooth(-0.6, -1.0, dy)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def rodian(dx, dy, dz, lv):
    """Rodian (Greedo): a narrow skull falling away to a long, down-turned tube of a snout with a small round mouth at its tip; big round eyes;
    a ridge of spines over the crown; fine scales"""
    bx, by, bz = 0.090, 0.120, 0.104
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.46, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    # the snout: pushed forward and down from under the eyes, round in section
    sn = math.exp(-0.5 * ((x / 0.019) ** 2 + ((y + 0.046) / 0.030) ** 2)) * smooth(0.25, 0.9, dz)
    z += 0.105 * sn
    y -= 0.034 * sn
    d = socket(x, y, z, EYES["big"], 0.010, 0.026)
    tip = math.exp(-0.5 * ((x / 0.010) ** 2 + ((y + 0.082) / 0.008) ** 2)) * front
    d += -0.010 * tip + 0.004 * math.exp(-0.5 * ((x / 0.018) ** 2 + ((y + 0.076) / 0.012) ** 2)) * front   # the mouth at the tip, and its lips
    d += 0.0080 * sum(math.exp(-(((x - c) / 0.0045) ** 2)) for c in (-0.018, 0.0, 0.018)) * smooth(0.35, 0.75, dy) * smooth(-0.5, 0.2, dz)
    col = 1.0
    if lv:
        s, groove = scales(x, y, z, 0.0042, 0.0007)
        d += s
        col = 0.86 + 0.12 * (1 - groove) - 0.10 * smooth(0.3, 0.9, dy)
        col *= 1.0 + 0.10 * sn
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def trandoshan(dx, dy, dz, lv):
    """Trandoshan (Bossk): a wide reptile's head, a heavy ridge over small sunk eyes, a broad snout with the nostrils on top, a lipless mouth wide
    to the cheeks, ridges down the cheeks; big plates on the crown, smaller scales on the face"""
    bx, by, bz = 0.102, 0.112, 0.112
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.12, chin=0.004)
    front = smooth(0.05, 0.35, dz)
    sn = math.exp(-0.5 * ((x / 0.040) ** 2 + ((y + 0.045) / 0.034) ** 2)) * smooth(0.2, 0.9, dz)
    z += 0.085 * sn
    d = socket(x, y, z, EYES["small"], 0.004, 0.012)
    d += front * (0.030 * l2(x, y, [(0.012, 0.036), (0.030, 0.046), (0.050, 0.044), (0.072, 0.030)], 0.009)   # the brow
                  - 0.006 * g2(x, y, 0.040, 0.012, 0.022, 0.012)
                  + 0.010 * l2(x, y, [(0.055, 0.000), (0.070, -0.030), (0.078, -0.060)], 0.006)           # cheek ridges
                  - 0.0045 * g2(x, y, 0.013, -0.010, 0.0035, 0.0028)                                       # nostrils
                  - 0.016 * line(x, y, [(-0.080, -0.050), (-0.045, -0.066), (0.0, -0.070), (0.045, -0.066), (0.080, -0.050)], 0.0030)
                  + 0.004 * gauss(x, y, 0.0, -0.088, 0.03, 0.012))
    col = 1.0
    if lv:
        top = smooth(0.0, 0.6, dy) + (1 - front) * 0.5
        size = 0.0055 + 0.0075 * min(1.0, top)
        s, groove = scales(x, y, z, size, 0.0014 + 0.0012 * min(1.0, top), 3)
        d += s
        col = 0.82 + 0.16 * (1 - groove)
        col *= 1.0 + 0.12 * smooth(-0.55, -1.0, dy) * front
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def besalisk(dx, dy, dz, lv):
    """Besalisk (Dexter Jettster): a broad head with a tall bony crest from the brow over the crown, a wide down-turned mouth under a flat nose,
    small eyes, and the wattle (a throat sack) hanging under the jaw, wrinkled when it is empty"""
    bx, by, bz = 0.112, 0.108, 0.108
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.06, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    # the crest: a blade along the middle line, highest over the crown, from the brow to the back of the head
    crest = math.exp(-((x / 0.013) ** 2)) * smooth(0.15, 0.6, dy) * (0.6 + 0.4 * smooth(-0.6, 0.4, dz))
    y += 0.060 * crest * smooth(0.3, 0.9, dy)
    z += 0.020 * crest * smooth(0.5, 1.0, dz)
    # the wattle: a sack under the chin
    w = math.exp(-(((x / 0.060) ** 2) + ((dz - 0.55) / 0.55) ** 2)) * smooth(-0.55, -0.95, dy)
    y -= 0.080 * w
    z += 0.040 * w
    x *= 1.0 + 0.40 * w
    d = socket(x, y, z, EYES["small"], 0.005, 0.012)
    d += front * (0.008 * l2(x, y, [(0.015, 0.034), (0.035, 0.040), (0.060, 0.034)], 0.007)
                  + 0.016 * gauss(x, y, 0.0, -0.022, 0.026, 0.015)                       # the flat nose
                  - 0.004 * g2(x, y, 0.012, -0.030, 0.004, 0.003)
                  + 0.010 * gauss(x, y, 0.0, -0.052, 0.058, 0.014)
                  - 0.011 * line(x, y, [(-0.075, -0.080), (-0.04, -0.064), (0.0, -0.060), (0.04, -0.064), (0.075, -0.080)], 0.0030)
                  + 0.006 * gauss(x, y, 0.0, -0.078, 0.05, 0.010))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.008, 0.0012)
        # the crest's flutes, and the folds of the wattle
        d += 0.0016 * crest * math.sin(y * 900.0) * smooth(0.3, 0.7, dy)
        d += -0.0012 * w * (0.5 + 0.5 * math.sin(y * 420.0))
        d += front * folds(y, x, 0.050, 0.095, 4, 0.0008, 0.0026, 0.06)
        col = 0.84 + 0.14 * smooth(0.0, 1.0, crest) + 0.06 * w
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def sullustan(dx, dy, dz, lv):
    """Sullustan (Nien Nunb): a round head, big dark eyes, a forehead of soft folds, and the jowls: two flaps from the cheeks curving down and in
    round a small mouth"""
    bx, by, bz = 0.104, 0.114, 0.106
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.18, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    d = socket(x, y, z, EYES["big"], 0.008, 0.022)
    jowl = g2(x, y, 0.040, -0.058, 0.020, 0.030)
    d += front * (0.042 * jowl
                  - 0.018 * l2(x, y, [(0.016, -0.018), (0.020, -0.050), (0.028, -0.085)], 0.0040)    # their inner edges
                  - 0.008 * l2(x, y, [(0.062, -0.030), (0.064, -0.070), (0.050, -0.098)], 0.0050)    # and outer
                  - 0.006 * l2(x, y, [(0.022, 0.050), (0.042, 0.062), (0.066, 0.052)], 0.005)         # a fold over each eye
                  + 0.005 * gauss(x, y, 0.0, -0.015, 0.012, 0.010)                                   # a button of a nose
                  - 0.004 * line(x, y, [(-0.012, -0.066), (0.0, -0.068), (0.012, -0.066)], 0.0022))
    if front > 0:
        z -= 0.016 * gauss(x, y, 0.0, -0.075, 0.016, 0.02) * front   # (the mouth sits back between the jowls)
    col = 1.0
    if lv:
        d += front * folds(y, x, 0.045, 0.100, 4, 0.0011, 0.003, 0.055)
        d += lumps(x, y, z, 0.006, 0.0004)
        col = 0.92 - 0.12 * front * l2(x, y, [(0.016, -0.018), (0.020, -0.050), (0.028, -0.085)], 0.006)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def toydarian(dx, dy, dz, lv):
    """Toydarian (Watto): a small, round, jowly head, a short trunk hanging from between the eyes over the mouth, wrinkled hide"""
    bx, by, bz = 0.100, 0.106, 0.106
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.10, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    tr = math.exp(-0.5 * ((x / 0.017) ** 2 + ((y + 0.035) / 0.045) ** 2)) * smooth(0.25, 0.9, dz)
    z += 0.080 * tr
    y -= 0.045 * tr * smooth(-0.01, -0.07, y)
    d = socket(x, y, z, EYES["small"], 0.006, 0.012)
    d += front * (0.020 * g2(x, y, 0.052, -0.045, 0.026, 0.030)                       # the jowls
                  - 0.005 * gauss(x, y, 0.0, -0.068, 0.006, 0.004)                      # the trunk's tip
                  - 0.004 * line(x, y, [(-0.04, -0.075), (0.0, -0.082), (0.04, -0.075)], 0.0024))
    col = 1.0
    if lv:
        d += front * folds(y, x, -0.065, 0.000, 6, 0.0009 * (1 + tr), 0.0022, 0.03) * tr
        d += lumps(x, y, z, 0.006, 0.0007) + front * folds(y, x, 0.04, 0.09, 4, 0.0008, 0.0026, 0.05)
        col = 0.90 + 0.08 * tr
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

# ---- More heads (2026-11-29; the user: "we also have other species that have not had real facial textures/meshes made yet please address this too"). Until now
# a Duros or a Bith was a person's face with big eyes stuck on, an Ithorian a capsule on a tube, a Quarren a face with four tubes hung from it. -------------------
EYES.update({
    "duros": (0.047, 0.014, 0.082, 0.029),
    "bith": (0.044, 0.004, 0.088, 0.025),
    "ithorian": (0.152, 0.034, 0.040, 0.021),
    "quarren": (0.056, 0.020, 0.074, 0.021),
    "kaminoan": (0.036, 0.012, 0.073, 0.024),
    "neimoidian": (0.042, 0.012, 0.087, 0.022),
    "geonosian": (0.054, 0.020, 0.070, 0.030),
    "gungan": (0.036, 0.150, 0.040, 0.022),
    "aqualish": (0.049, 0.032, 0.080, 0.030),
    "nautolan": (0.046, 0.016, 0.085, 0.025),
})

def duros(dx, dy, dz, lv):
    """Duros (the films' bounty hunters and pilots): a smooth, hairless head, tall and full toward the back, narrowing to a small chin; large eyes set wide;
    no nose, two slits; a thin, lipless mouth; a ridge down each cheek"""
    bx, by, bz = 0.094, 0.124, 0.104
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.34, chin=0.004)
    up = smooth(0.0, 1.0, dy)
    back = smooth(0.1, -0.8, dz)
    y += 0.016 * up * (0.4 + 0.6 * back)
    z -= 0.012 * up * up
    front = smooth(0.05, 0.35, dz)
    cheek = [(0.050, -0.004), (0.054, -0.034), (0.040, -0.066)]
    mouth = [(-0.034, -0.054), (-0.016, -0.0570), (0.0, -0.0575), (0.016, -0.0570), (0.034, -0.054)]
    d = socket(x, y, z, EYES["duros"], 0.006, 0.020)
    d += front * (0.004 * l2(x, y, [(0.016, 0.040), (0.040, 0.046), (0.066, 0.040)], 0.008)   # a soft brow
                  + 0.0035 * gauss(x, y, 0.0, -0.012, 0.012, 0.016)                         # the flat place where a nose would be
                  - 0.0045 * g2(x, y, 0.0065, -0.020, 0.0018, 0.0055)                       # and its two slits
                  - 0.010 * line(x, y, mouth, 0.0022)
                  + 0.003 * gauss(x, y, 0.0, -0.064, 0.026, 0.006)
                  + 0.0035 * l2(x, y, cheek, 0.005)
                  - 0.003 * g2(x, y, 0.030, -0.040, 0.012, 0.014))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.007, 0.0003) + lumps(x, y, z, 0.0025, 0.00012, 7)
        d += front * folds(y, x, 0.050, 0.092, 3, 0.0005, 0.003, 0.05)
        col = 0.93 - 0.10 * front * l2(x, y, cheek, 0.007)
        col *= 1.0 - 0.12 * front * line(x, y, mouth, 0.004)
        col *= 1.0 + 0.06 * smooth(-0.6, -1.0, dy)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def bith(dx, dy, dz, lv):
    """Bith (the cantina's band): a huge, high cranium swelling over a small face; big dark eyes; under them the face falls in heavy folds, a fleshy ridge
    down the middle with deep creases either side, to a small puckered mouth over a receding chin"""
    bx, by, bz = 0.100, 0.118, 0.106
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.44, chin=0.0)
    s = smooth(-0.15, 1.0, dy) ** 1.3
    y += 0.064 * s
    x *= 1.0 + 0.22 * s
    z *= 1.0 + 0.16 * s
    z += 0.010 * s * smooth(0.0, 0.8, dz)
    front = smooth(0.05, 0.35, dz)
    inner = [(0.014, -0.004), (0.020, -0.040), (0.016, -0.076)]
    outer = [(0.046, -0.010), (0.054, -0.046), (0.040, -0.082)]
    d = socket(x, y, z, EYES["bith"], 0.007, 0.022)
    d += front * (0.016 * gauss(x, y, 0.0, -0.040, 0.015, 0.034)          # the fleshy ridge down the middle
                  - 0.012 * l2(x, y, inner, 0.0038)                        # the deep creases either side of it
                  + 0.010 * g2(x, y, 0.035, -0.046, 0.013, 0.026)          # the flesh of the cheeks
                  - 0.007 * l2(x, y, outer, 0.004)                         # and their outer creases
                  - 0.010 * gauss(x, y, 0.0, -0.085, 0.007, 0.0045)        # the small mouth
                  + 0.005 * gauss(x, y, 0.0, -0.082, 0.013, 0.008))        # its pucker
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.00035)
        d += front * folds(y, x, -0.075, 0.000, 7, 0.0007, 0.0022, 0.05) * smooth(0.0, -0.02, y)
        d -= 0.0012 * front * l2(x, y, [(0.030, 0.040), (0.052, 0.048), (0.074, 0.038)], 0.003)
        d += 0.0006 * s * math.sin(dx * 40.0) * smooth(0.5, 0.9, dy)      # faint veins over the dome
        col = 0.93 - 0.15 * front * l2(x, y, inner, 0.005) - 0.08 * front * l2(x, y, outer, 0.005)
        col *= 1.0 - 0.10 * front * gauss(x, y, 0.0, -0.085, 0.009, 0.006)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def ithorian(dx, dy, dz, lv):
    """Ithorian: a broad hammer of a head carried forward on a neck that curves up into it; an eye at either end of the hammer, a heavy brow across, the
    front falling to a blunt face; folds of hide; the mouths low on the neck's sides"""
    bx, by, bz = 0.166, 0.070, 0.086
    x, y, z = dx * bx, dy * by, dz * bz
    ends = smooth(0.55, 0.95, abs(dx))
    y += 0.014 * ends
    z += 0.004 * ends
    # (what faces down becomes the neck: a column about as wide as a neck, falling a little back toward the shoulders; the throat swelling in front of it)
    low = smooth(-0.12, -0.70, dy)
    fall = smooth(-0.12, -1.0, dy)
    h = math.hypot(dx, dz) or 1e-6
    cx, cz = dx / h * 0.050, dz / h * 0.056 - 0.010 - 0.020 * fall
    x += (cx - x) * low
    z += (cz - z) * low
    y += (-0.020 - 0.100 * fall - y) * low
    throat = smooth(-0.25, -0.75, dy) * max(0.0, dz / h) ** 2
    z += 0.024 * throat
    y += 0.022 * smooth(0.2, 1.0, dy) * math.exp(-((dx / 0.5) ** 2))      # (the crown rises between the eyes)
    z += 0.030 * smooth(0.1, 0.9, dz) * math.exp(-((dx / 0.45) ** 2)) * (1.0 - low)   # (the blunt face stands forward)
    front = smooth(0.05, 0.45, dz) * (1.0 - low)
    brow = [(-0.13, 0.044), (-0.06, 0.052), (0.0, 0.058), (0.06, 0.052), (0.13, 0.044)]
    d = socket(x, y, z, EYES["ithorian"], 0.008, 0.018)
    d += front * (0.010 * line(x, y, brow, 0.010)
                  - 0.004 * l2(x, y, [(0.030, 0.020), (0.050, -0.010), (0.040, -0.040)], 0.006))
    # (the mouths: a slit low on each side of the neck)
    d -= 0.006 * math.exp(-(((y + 0.070) / 0.006) ** 2)) * math.exp(-(((abs(dx) - 0.45) / 0.18) ** 2)) * smooth(-0.4, -0.7, dy)
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.010, 0.0010) + lumps(x, y, z, 0.004, 0.0004, 5)
        d += folds(y, x, -0.100, -0.030, 8, 0.0012, 0.0030, 0.06) * smooth(-0.3, -0.7, dy)        # the rings of the neck
        d += front * folds(y, x, 0.0, 0.040, 4, 0.0008, 0.0030, 0.14)
        col = 0.86 + 0.10 * smooth(0.3, 0.9, cells(x, y, z, 0.016, 13)[0])
        col *= 1.0 + 0.10 * throat
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

QUARREN_ARMS = (-0.036, -0.012, 0.012, 0.036)

def quarren(dx, dy, dz, lv):
    """Quarren: a tall head like a squid's mantle, leaning back, a ridge up the middle; eyes set round at the sides; no nose; from the lower face four thick
    tentacles hang over the mouth, the middle two the longer"""
    bx, by, bz = 0.088, 0.128, 0.098
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.22, chin=0.0)
    up = smooth(0.2, 1.0, dy)
    x *= 1.0 - 0.12 * up
    z -= 0.024 * up * up
    front = smooth(0.05, 0.35, dz)
    # the tentacles: the lower face and the underside of the jaw drawn down into four lobes, each rounded toward its own middle
    hang = smooth(-0.40, -0.75, dy) * smooth(-0.6, 0.2, dz)
    pull = 0.0
    for c in QUARREN_ARMS:
        w = math.exp(-(((x - c) / 0.0105) ** 2))
        length = 0.150 if abs(c) < 0.02 else 0.118
        pull = max(pull, w * length)
    t = hang * pull
    if t > 1e-5:
        k = min(1.0, t / 0.05)
        z = z + (0.048 - z) * 0.70 * k
        y -= t
        z += 0.30 * t
    d = socket(x, y, z, EYES["quarren"], 0.008, 0.016)
    d += front * (0.006 * line(x, y, [(0.0, 0.020), (0.0, 0.110)], 0.006)         # the ridge up the middle
                  + 0.004 * l2(x, y, [(0.026, 0.036), (0.046, 0.044), (0.066, 0.036)], 0.006))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.007, 0.0005)
        d += 0.0009 * math.sin(y * 520.0) * min(1.0, t / 0.02)                    # the rings of the tentacles
        mott = cells(x, y, z, 0.013, 17)[0]
        col = 0.86 + 0.12 * smooth(0.2, 0.8, mott)
        col *= 1.0 + 0.10 * min(1.0, t / 0.04)                                     # (paler toward their tips)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def kaminoan(dx, dy, dz, lv):
    """Kaminoan: a small, smooth head on a long neck, the skull swept back and up behind; the face long and flat, tapering to a small chin; very large
    dark eyes; hardly a nose; a small, lipless mouth"""
    bx, by, bz = 0.074, 0.110, 0.098
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.40, chin=0.006)
    back = smooth(0.2, -0.9, dz)
    up = smooth(-0.2, 1.0, dy)
    z -= 0.058 * back * up
    y += 0.040 * back * up * up
    low = smooth(0.0, -1.0, dy)
    y -= 0.022 * low
    front = smooth(0.05, 0.35, dz)
    z += 0.010 * low * front
    mouth = [(-0.013, -0.074), (0.0, -0.0755), (0.013, -0.074)]
    d = socket(x, y, z, EYES["kaminoan"], 0.004, 0.018)
    d += front * (0.004 * gauss(x, y, 0.0, -0.022, 0.008, 0.024)
                  - 0.0030 * g2(x, y, 0.004, -0.033, 0.0015, 0.004)
                  - 0.007 * line(x, y, mouth, 0.0018)
                  - 0.002 * g2(x, y, 0.030, -0.040, 0.014, 0.016))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.00025)
        col = 0.96 - 0.10 * front * line(x, y, mouth, 0.004)
        col *= 1.0 - 0.05 * front * g2(x, y, 0.030, -0.040, 0.016, 0.018)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def neimoidian(dx, dy, dz, lv):
    """Neimoidian: a long, heavy face under a high skull; a hard ridge over the eyes and heavy lower lids; no nose, two slits; a wide, lipless mouth turned
    down at its corners, a heavy lower lip; mottled hide"""
    bx, by, bz = 0.094, 0.132, 0.104
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.12, chin=0.004)
    front = smooth(0.05, 0.35, dz)
    low = smooth(-0.1, -0.9, dy)
    z += 0.014 * low * front
    mouth = [(-0.052, -0.080), (-0.030, -0.069), (0.0, -0.066), (0.030, -0.069), (0.052, -0.080)]
    fold = [(0.040, -0.026), (0.050, -0.052), (0.056, -0.076)]
    d = socket(x, y, z, EYES["neimoidian"], 0.005, 0.016)
    d += front * (0.008 * l2(x, y, [(0.014, 0.038), (0.034, 0.045), (0.058, 0.041), (0.074, 0.030)], 0.007)
                  + 0.004 * l2(x, y, [(0.028, -0.007), (0.042, -0.014), (0.056, -0.012)], 0.005)
                  + 0.004 * gauss(x, y, 0.0, -0.024, 0.014, 0.020)
                  - 0.0035 * g2(x, y, 0.006, -0.030, 0.0018, 0.005)
                  - 0.009 * line(x, y, mouth, 0.0024)
                  + 0.005 * gauss(x, y, 0.0, -0.079, 0.032, 0.008)
                  + 0.004 * g2(x, y, 0.050, -0.012, 0.016, 0.014)
                  - 0.003 * l2(x, y, fold, 0.005))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.008, 0.0006)
        d += front * folds(y, x, 0.052, 0.100, 4, 0.0007, 0.0028, 0.06)
        col = 0.82 + 0.20 * smooth(0.2, 0.8, cells(x, y, z, 0.014, 11)[0])
        col *= 1.0 - 0.12 * front * line(x, y, mouth, 0.005)
        col *= 1.0 - 0.08 * front * l2(x, y, fold, 0.006)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def geonosian(dx, dy, dz, lv):
    """Geonosian: a long insect's head, the face drawn forward and down into a narrow muzzle split by its mouth; large round compound eyes set out at the
    sides; a knobbed carapace ridged over the crown, a crest down the middle"""
    bx, by, bz = 0.084, 0.112, 0.102
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.45, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    sn = math.exp(-((x / 0.028) ** 4) - 0.5 * ((y + 0.046) / 0.030) ** 2) * smooth(0.2, 0.9, dz)
    z += 0.052 * sn
    y -= 0.022 * sn
    crest = math.exp(-((x / 0.010) ** 2)) * smooth(0.1, 0.7, dy)
    y += 0.010 * crest
    slit = [(0.0, -0.058), (0.0, -0.094)]
    jaw = [(0.022, -0.020), (0.030, -0.060), (0.020, -0.092)]
    d = socket(x, y, z, EYES["geonosian"], 0.010, 0.020)
    d += front * (0.010 * l2(x, y, [(0.010, 0.036), (0.030, 0.050), (0.054, 0.052)], 0.006)
                  - 0.008 * line(x, y, slit, 0.0025)
                  - 0.005 * l2(x, y, jaw, 0.004))
    top = smooth(0.2, 0.9, dy)
    d += 0.006 * top * sum(math.exp(-(((x - c) / 0.006) ** 2)) for c in (-0.042, -0.022, 0.022, 0.042))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.009, 0.0016) + lumps(x, y, z, 0.0035, 0.0005, 6)
        s, groove = scales(x, y, z, 0.007, 0.0006, 4)
        d += s
        col = 0.80 + 0.16 * (1 - groove)
        col *= 1.0 - 0.18 * front * line(x, y, slit, 0.004) - 0.08 * front * l2(x, y, jaw, 0.005)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def gungan(dx, dy, dz, lv):
    """Gungan: a long face drawn out into a broad, flat bill, rounded at its tip, the mouth a line round it; two stalks on top of the head carrying the eyes;
    a low crest from the brow over the crown (the long ears that hang behind are the code's)"""
    bx, by, bz = 0.084, 0.108, 0.098
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.15, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    bill = math.exp(-((x / 0.048) ** 4 + ((y + 0.044) / 0.030) ** 4)) * smooth(0.10, 0.75, dz)
    z += 0.088 * bill
    y -= 0.018 * bill * bill
    stalk = 0.0
    for s in (1, -1):
        stalk += math.exp(-0.5 * (((dx - s * 0.33) / 0.10) ** 2 + ((dz - 0.34) / 0.12) ** 2)) * smooth(0.55, 0.85, dy)
    y += 0.050 * stalk
    z += 0.006 * stalk
    crest = math.exp(-((x / 0.008) ** 2)) * smooth(0.3, 0.8, dy) * smooth(-0.6, 0.3, dz)
    d = 0.010 * crest
    mouth = math.exp(-(((y + 0.056) / 0.0022) ** 2)) * smooth(0.15, 0.45, bill)
    d += front * (-0.008 * mouth
                  - 0.004 * g2(x, y, 0.012, -0.028, 0.004, 0.003) * smooth(0.3, 0.6, bill)
                  - 0.006 * g2(x, y, 0.036, 0.030, 0.014, 0.012))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0004)
        d += 0.0008 * math.sin(y * 600.0) * min(1.0, stalk)
        col = 0.90 + 0.06 * smooth(0.3, 0.8, cells(x, y, z, 0.012, 19)[0])
        col *= 1.0 - 0.18 * front * mouth
        col *= 1.0 + 0.08 * smooth(-0.6, -1.0, dy)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def aqualish(dx, dy, dz, lv):
    """Aqualish: a broad, heavy head; big dark eyes set high and wide over a flat face; a wide, fleshy upper lip (the tusks that hang from it are the
    code's: AQUALISH_TUSKS); a loose, folded hide"""
    bx, by, bz = 0.106, 0.112, 0.106
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.05, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    low = smooth(-0.1, -0.9, dy)
    z += 0.024 * low * front
    x *= 1.0 + 0.06 * low
    mouth = [(-0.070, -0.071), (-0.035, -0.063), (0.0, -0.061), (0.035, -0.063), (0.070, -0.071)]
    fold = [(0.020, 0.000), (0.044, -0.030), (0.074, -0.050)]
    d = socket(x, y, z, EYES["aqualish"], 0.008, 0.024)
    d += front * (0.016 * gauss(x, y, 0.0, -0.040, 0.050, 0.020)
                  - 0.010 * line(x, y, mouth, 0.0035)
                  + 0.008 * gauss(x, y, 0.0, -0.081, 0.040, 0.012)
                  - 0.004 * g2(x, y, 0.010, -0.012, 0.003, 0.004)
                  - 0.006 * l2(x, y, fold, 0.005))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.008, 0.0007) + front * folds(y, x, 0.040, 0.100, 5, 0.0008, 0.003, 0.06)
        col = 0.88 - 0.14 * front * line(x, y, mouth, 0.005) - 0.06 * front * l2(x, y, fold, 0.006)
        col *= 1.0 + 0.08 * smooth(-0.6, -1.0, dy)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def nautolan(dx, dy, dz, lv):
    """Nautolan: a smooth face, big dark eyes set wide under a soft ridge; no nose but a low bridge and two small nostrils; a wide, thin mouth; a narrow chin
    (the head-tails that grow from the skull behind are the code's)"""
    bx, by, bz = 0.098, 0.116, 0.106
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.30, chin=0.006)
    front = smooth(0.05, 0.35, dz)
    mouth = [(-0.036, -0.056), (-0.016, -0.059), (0.0, -0.0595), (0.016, -0.059), (0.036, -0.056)]
    d = socket(x, y, z, EYES["nautolan"], 0.006, 0.020)
    d += front * (0.005 * l2(x, y, [(0.016, 0.038), (0.040, 0.046), (0.066, 0.040)], 0.007)
                  + 0.005 * gauss(x, y, 0.0, -0.006, 0.008, 0.022)
                  - 0.004 * g2(x, y, 0.006, -0.026, 0.0022, 0.003)
                  - 0.009 * line(x, y, mouth, 0.0022)
                  + 0.0025 * gauss(x, y, 0.0, -0.066, 0.024, 0.006)
                  + 0.004 * g2(x, y, 0.056, -0.020, 0.020, 0.020))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0003)
        d += 0.0004 * math.sin(dy * 90.0) * smooth(-0.2, -0.9, dz)          # (faint rings where the head-tails begin)
        col = 0.94 - 0.12 * front * line(x, y, mouth, 0.004)
        col *= 1.0 - 0.06 * front * g2(x, y, 0.046, 0.016, 0.034, 0.030)    # (darker round the eyes)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

# (a person's face, as build-head.py makes it, under a thick, creased hide: a heavy brow, a broad, flat nose, full lips, a long square jaw)
WEEQUAY_FACE = dict(fem=0.0, nose_w=1.45, nose_h=0.85, nose_y=-0.004, lip_u=1.3, lip_l=1.35, mouth_w=1.12, brow=1.7, chin=1.3, cheek=1.25, tint=0.2)

def weequay(dx, dy, dz, lv):
    """Weequay: a person's build of face in a thick, leathery hide creased deep across the brow, under the eyes and down the cheeks; a heavy brow, a broad
    flat nose, full lips, a long square jaw"""
    x, y, z = H.surface(dx, dy, dz, 0.0, lv, None, WEEQUAY_FACE)
    y -= 0.010 * smooth(-0.3, -0.95, dy)              # (the jaw longer)
    x *= 1.0 + 0.05 * smooth(-0.3, -0.9, dy)          # (and squarer)
    front = smooth(0.05, 0.35, dz)
    d = 0.0
    if lv:
        d += front * folds(y, x, 0.045, 0.090, 5, 0.0016, 0.0024, 0.065)               # across the brow
        d -= 0.0022 * front * l2(x, y, [(0.026, 0.004), (0.044, -0.010), (0.064, -0.012)], 0.0022)   # under the eyes
        d -= 0.0026 * front * l2(x, y, [(0.026, -0.022), (0.034, -0.044), (0.036, -0.070)], 0.0026)  # down the cheeks
        d -= 0.0018 * front * l2(x, y, [(0.058, -0.004), (0.066, -0.040), (0.058, -0.074)], 0.0028)
        d -= 0.0014 * front * l2(x, y, [(0.062, 0.020), (0.074, 0.008), (0.084, -0.010)], 0.0020)   # crow's feet
        d += lumps(x, y, z, 0.005, 0.0006) + lumps(x, y, z, 0.002, 0.0002, 9)
    col = 1.0
    if lv:
        crease = front * (l2(x, y, [(0.026, -0.022), (0.034, -0.044), (0.036, -0.070)], 0.003) + 0.6 * l2(x, y, [(0.058, -0.004), (0.066, -0.040), (0.058, -0.074)], 0.003))
        col = 0.90 - 0.12 * min(1.0, crease)
    n = Vector((x / H.BX ** 2, y / H.BY ** 2, z / H.BZ ** 2)).normalized()
    return (x + d * n.x, y + d * n.y, z + d * n.z), col

# (a gaunt face: the cheeks fallen in, the eyes sunk deep; build-head.py's features, a sharper nose, thin lips, a narrow chin)
PAUAN_FACE = dict(fem=0.0, nose_w=0.85, nose_h=1.25, nose_y=0.0, lip_u=0.55, lip_l=0.6, mouth_w=1.18, brow=1.5, chin=0.8, cheek=0.6, tint=0.1)

def pauan(dx, dy, dz, lv):
    """Pau'an: a tall, gaunt, hairless head, the crown high; the eyes sunk deep in dark hollows; the cheeks fallen in under hard cheekbones; long creases
    running down the forehead and the cheeks; a wide, thin mouth"""
    x, y, z = H.surface(dx, dy, dz, 0.0, lv, None, PAUAN_FACE)
    up = smooth(0.1, 1.0, dy)
    y += 0.026 * up ** 1.4
    x *= 1.0 - 0.06 * up
    front = smooth(0.05, 0.35, dz)
    d = front * (-0.007 * g2(x, y, 0.040, 0.014, 0.020, 0.016)            # the eyes sunk deeper
                 - 0.009 * g2(x, y, 0.050, -0.040, 0.016, 0.022)          # the cheeks fallen in
                 + 0.004 * l2(x, y, [(0.040, -0.006), (0.062, -0.012), (0.080, -0.006)], 0.005))   # the hard cheekbones
    if lv:
        for c in (0.008, 0.022, 0.036):     # (the long creases down the forehead)
            d -= 0.0016 * front * math.exp(-(((abs(x) - c) / 0.0018) ** 2)) * smooth(0.040, 0.110, y)
        d -= 0.0024 * front * l2(x, y, [(0.030, -0.010), (0.036, -0.050), (0.032, -0.086)], 0.0022)
        d -= 0.0016 * front * l2(x, y, [(0.060, -0.020), (0.064, -0.060), (0.052, -0.090)], 0.0022)
        d += lumps(x, y, z, 0.005, 0.0003)
    col = 1.0
    if lv:
        col = 0.92 - 0.30 * front * min(1.0, g2(x, y, 0.040, 0.014, 0.018, 0.014))   # (the dark round the eyes)
        col -= 0.08 * front * l2(x, y, [(0.030, -0.010), (0.036, -0.050), (0.032, -0.086)], 0.003)
    n = Vector((x / H.BX ** 2, y / H.BY ** 2, z / H.BZ ** 2)).normalized()
    return (x + d * n.x, y + d * n.y, z + d * n.z), col

# ---- And seven more (2026-11-29, the second batch: the atlas' last cells) ------------------------------------------------------------------------------
EYES.update({
    "nikto": (0.040, 0.016, 0.090, 0.016),
    "dug": (0.056, 0.022, 0.080, 0.019),
    "abyssin": (0.0, 0.026, 0.096, 0.026),
    "karkarodon": (0.068, 0.030, 0.072, 0.014),
    "pyke": (0.034, -0.008, 0.088, 0.016),
    "muun": (0.033, 0.002, 0.086, 0.016),
    # (a pair on stalks and the third between them, higher: the code draws the pair from the first four numbers, the one from the last four)
    "gran": (0.036, 0.118, 0.052, 0.015, 0.0, 0.128, 0.060, 0.015),
})

def nikto(dx, dy, dz, lv):
    """Nikto (the red, horned kind that guards a crime lord's palace): a leathery face with no nose but two slits and a ridge down the middle, small eyes
    sunk under a heavy brow, a lipless mouth; a ring of small horns round the face, from the brow down the cheeks to the jaw"""
    bx, by, bz = 0.098, 0.118, 0.108
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.22, chin=0.004)
    front = smooth(0.05, 0.35, dz)
    mouth = [(-0.034, -0.060), (0.0, -0.063), (0.034, -0.060)]
    d = socket(x, y, z, EYES["nikto"], 0.006, 0.016)
    d += front * (0.012 * l2(x, y, [(0.014, 0.036), (0.034, 0.046), (0.060, 0.042)], 0.0068)
                  + 0.006 * line(x, y, [(0.0, 0.040), (0.0, -0.030)], 0.006)
                  - 0.0045 * g2(x, y, 0.007, -0.026, 0.0018, 0.005)
                  - 0.010 * line(x, y, mouth, 0.0024))
    # the horns: a ring of small cones round the face
    for i in range(12):
        a = 2 * math.pi * i / 12 + 0.26
        hx, hy = 0.066 * math.cos(a), -0.012 + 0.064 * math.sin(a)
        d += front * 0.017 * math.exp(-0.5 * (((x - hx) / 0.0042) ** 2 + ((y - hy) / 0.0042) ** 2)) ** 0.8
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0006) + front * folds(y, x, -0.050, 0.030, 6, 0.0009, 0.0024, 0.06)
        col = 0.88 - 0.12 * front * line(x, y, mouth, 0.004)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def dug(dx, dy, dz, lv):
    """Dug: a broad, round head; small eyes set wide; a pad over the face with the nostrils in it; a wide mouth and under it a heavy lower lip hanging over
    a receding chin; loose, wrinkled hide"""
    bx, by, bz = 0.106, 0.110, 0.104
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.10, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    lip = math.exp(-0.5 * ((x / 0.042) ** 2 + ((y + 0.080) / 0.020) ** 2)) * smooth(0.2, 0.8, dz)
    z += 0.026 * lip
    y -= 0.016 * lip
    mouth = [(-0.058, -0.054), (-0.030, -0.060), (0.0, -0.062), (0.030, -0.060), (0.058, -0.054)]
    d = socket(x, y, z, EYES["dug"], 0.007, 0.016)
    d += front * (0.012 * gauss(x, y, 0.0, -0.012, 0.026, 0.020)
                  - 0.006 * g2(x, y, 0.011, -0.010, 0.0035, 0.004)
                  - 0.012 * line(x, y, mouth, 0.0028)
                  + 0.006 * l2(x, y, [(0.020, 0.040), (0.050, 0.048), (0.078, 0.036)], 0.007))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.007, 0.0006) + front * folds(y, x, 0.040, 0.100, 5, 0.0010, 0.0028, 0.07)
        d += front * folds(y, x, -0.100, -0.068, 3, 0.0008, 0.0024, 0.04) * lip
        col = 0.88 - 0.14 * front * line(x, y, mouth, 0.005)
        col *= 1.0 + 0.06 * lip
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def abyssin(dx, dy, dz, lv):
    """Abyssin: one great eye in the middle of the face under a heavy, ridged brow; a long face, the jaw pushed forward, a wide mouth; a coarse, lumpy hide"""
    bx, by, bz = 0.096, 0.124, 0.106
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.20, chin=0.006)
    front = smooth(0.05, 0.35, dz)
    low = smooth(-0.1, -0.9, dy)
    z += 0.024 * low * front
    mouth = [(-0.050, -0.070), (-0.026, -0.066), (0.0, -0.065), (0.026, -0.066), (0.050, -0.070)]
    ex, ey, ez, er = EYES["abyssin"]
    dist = math.sqrt(x * x + (y - ey) ** 2 + (z - ez) ** 2)
    d = 0.010 * math.exp(-(((dist - er * 1.08) / (er * 0.28)) ** 2)) - 0.024 * math.exp(-((dist / (er * 0.85)) ** 2))
    d += front * (0.016 * line(x, y, [(-0.050, 0.052), (-0.024, 0.062), (0.0, 0.064), (0.024, 0.062), (0.050, 0.052)], 0.007)
                  + 0.006 * gauss(x, y, 0.0, -0.020, 0.012, 0.016)
                  - 0.004 * g2(x, y, 0.008, -0.028, 0.0025, 0.0035)
                  - 0.012 * line(x, y, mouth, 0.0030)
                  + 0.006 * gauss(x, y, 0.0, -0.080, 0.036, 0.012))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.008, 0.0012) + lumps(x, y, z, 0.003, 0.0004, 7)
        d += front * folds(y, x, 0.070, 0.105, 3, 0.0010, 0.003, 0.05)
        col = 0.86 - 0.14 * front * line(x, y, mouth, 0.005)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def karkarodon(dx, dy, dz, lv):
    """Karkarodon: a shark's head, the snout running forward to a blunt point, a wide mouth curving under it with rows of teeth along its edge, small eyes
    set back on the sides, three gill slits low on each side; paler underneath"""
    bx, by, bz = 0.098, 0.110, 0.110
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.12, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    sn = math.exp(-0.5 * ((x / 0.036) ** 2 + ((y - 0.002) / 0.040) ** 2)) * smooth(0.2, 0.9, dz)
    z += 0.060 * sn
    x *= 1.0 - 0.25 * sn
    mouth = [(-0.066, -0.030), (-0.040, -0.044), (0.0, -0.050), (0.040, -0.044), (0.066, -0.030)]
    d = socket(x, y, z, EYES["karkarodon"], 0.004, 0.010)
    d += front * (-0.014 * line(x, y, mouth, 0.0032)
                  - 0.004 * g2(x, y, 0.016, 0.010, 0.003, 0.0025))
    side = smooth(0.55, 0.85, abs(dx)) * smooth(0.1, -0.6, dy)
    d -= 0.004 * side * sum(math.exp(-(((dz - c) / 0.03) ** 2)) for c in (-0.05, -0.18, -0.31))
    col = 1.0
    if lv:
        teeth = 0.5 + 0.5 * math.cos(x * 900.0)
        d += front * 0.0016 * teeth * math.exp(-(((y + 0.047 + 0.004 * (x / 0.066) ** 2) / 0.0028) ** 2)) * smooth(0.068, 0.02, abs(x))
        d += lumps(x, y, z, 0.004, 0.00025)
        col = 0.90 + 0.12 * smooth(-0.1, -0.7, dy)
        col *= 1.0 - 0.25 * front * line(x, y, mouth, 0.0035)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def pyke(dx, dy, dz, lv):
    """Pyke: a long skull rising up and back, ridged, tapering to a rounded point; the face small and low on the front of it: small eyes, no nose to speak
    of, a small mouth"""
    bx, by, bz = 0.090, 0.112, 0.102
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.32, chin=0.0)
    s = smooth(0.0, 1.0, dy) ** 1.2
    y += 0.080 * s
    z -= 0.050 * s * s
    x *= 1.0 - 0.30 * s
    front = smooth(0.05, 0.35, dz)
    mouth = [(-0.016, -0.074), (0.0, -0.076), (0.016, -0.074)]
    d = socket(x, y, z, EYES["pyke"], 0.004, 0.012)
    d += front * (0.006 * l2(x, y, [(0.014, 0.012), (0.034, 0.018), (0.052, 0.012)], 0.005)
                  - 0.0035 * g2(x, y, 0.005, -0.040, 0.0016, 0.004)
                  - 0.008 * line(x, y, mouth, 0.002))
    d += 0.004 * s * sum(math.exp(-(((dx - c) / 0.05) ** 2)) for c in (-0.4, 0.0, 0.4))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0005) + 0.0008 * s * math.sin(dx * 60.0)
        col = 0.88 + 0.08 * s
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def muun(dx, dy, dz, lv):
    """Muun: a very long, narrow, smooth head, the crown high; small, close-set features low on the face: small eyes, no nose but two slits, a thin mouth"""
    bx, by, bz = 0.082, 0.118, 0.098
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.30, chin=0.004)
    s = smooth(-0.1, 1.0, dy) ** 1.3
    y += 0.070 * s
    z -= 0.012 * s
    x *= 1.0 - 0.08 * s
    front = smooth(0.05, 0.35, dz)
    mouth = [(-0.020, -0.066), (0.0, -0.068), (0.020, -0.066)]
    d = socket(x, y, z, EYES["muun"], 0.004, 0.012)
    d += front * (0.004 * gauss(x, y, 0.0, -0.022, 0.006, 0.020)
                  - 0.003 * g2(x, y, 0.004, -0.040, 0.0014, 0.004)
                  - 0.007 * line(x, y, mouth, 0.0018)
                  - 0.003 * g2(x, y, 0.040, -0.030, 0.012, 0.020))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0002)
        col = 0.95 - 0.10 * front * line(x, y, mouth, 0.004)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def gran(dx, dy, dz, lv):
    """Gran: three eyes on short stalks along the top of the head; a long, goat-like snout falling forward from under them, its upper lip split; small ears
    behind"""
    bx, by, bz = 0.090, 0.110, 0.100
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.28, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    sn = math.exp(-((x / 0.032) ** 2) - 0.5 * ((y + 0.036) / 0.034) ** 2) * smooth(0.2, 0.9, dz)
    z += 0.072 * sn
    y -= 0.016 * sn
    stalk = 0.0
    for sx, sz in ((0.30, 0.42), (-0.30, 0.42), (0.0, 0.50)):
        stalk += math.exp(-0.5 * (((dx - sx) / 0.085) ** 2 + ((dz - sz) / 0.10) ** 2)) * smooth(0.55, 0.85, dy)
    y += 0.026 * stalk
    z += 0.010 * stalk
    d = 0.0
    d += front * (-0.010 * line(x, y, [(-0.030, -0.074), (0.0, -0.078), (0.030, -0.074)], 0.0024) * sn
                  - 0.006 * line(x, y, [(0.0, -0.050), (0.0, -0.074)], 0.0018) * sn
                  - 0.004 * g2(x, y, 0.010, -0.040, 0.0035, 0.003) * sn)
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0004) + 0.0006 * math.sin(y * 700.0) * min(1.0, stalk)
        col = 0.90 + 0.06 * sn
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

# ---- The third batch (2026-11-30): the furred heads (Talz, Ortolan, Gotal), and Selkath, Kubaz, Chagrian, Arcona, Sith Pureblood, Rakata, Kaleesh ----------
# Until now a Talz or a Gotal was the muzzled head in fur with eyes and cones stuck on, a Chagrian a person's face under a Zabrak's crown, a Kubaz a ball under
# goggles. A head may now say where its fur grows: `fn` gives a third value, the vertex's region (BARE skin in the species finish, HORN, FUR: drawn in the fur
# finish with its shells over it, in the hair's colour; the atlas holds nothing the game draws there, and the vertex keeps the baked occlusion instead). What grows
# out of these heads and is too thin or too long for the sphere to carry (lethorns, horns, head cones, ears, face tentacles, tusks, lobes, eye stalks) is made as
# a part of its own, on the head it belongs to (PARTS), and listed with the head (HEAD_PARTS) for the code to draw with it.
BARE, HORN, FUR = 0, 1, 3

EYES.update({
    # (a Talz's two pairs, the smaller over the larger: the code draws a second pair from the last four numbers where its x is not 0)
    "talz": (0.030, 0.061, 0.087, 0.0125, 0.042, 0.020, 0.096, 0.019),
    "ortolan": (0.036, 0.034, 0.088, 0.0125),
    "gotal": (0.040, 0.016, 0.087, 0.0160),
    "selkath": (0.058, 0.028, 0.074, 0.023),
    "kubaz": (0.042, 0.020, 0.092, 0.0155),
    "arcona": (0.126, 0.030, 0.043, 0.019),
    "rakata": (0.108, 0.020, 0.062, 0.0170),
    # (the eyes of a person's face (build-head.py's sockets), set as deep as a person's: the "small" pair of a Weequay stands out of its face as a ball)
    "person": (0.040, 0.015, 0.086, 0.0150),
    "keldor": (0.038, 0.014, 0.088, 0.0175),
})

def eye_dist(x, y, z, e):
    """how far a point is from the nearer of a pair of eyes (centre e[0..2]), in its radii"""
    return math.sqrt((abs(x) - e[0]) ** 2 + (y - e[1]) ** 2 + (z - e[2]) ** 2) / e[3]

def talz(dx, dy, dz, lv):
    """Talz: a big, round head under a coat of shaggy fur; four eyes, a small pair over a large one, each a dark dome in a ring of bare skin; under them a snout
    pushing forward and down to a small bare mouth at its tip"""
    bx, by, bz = 0.110, 0.124, 0.112
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.06, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    # (the snout: a tube more than a bump, its end blunt: the hump's profile flattened on top)
    sn = math.exp(-(((x / 0.029) ** 2 + ((y + 0.050) / 0.032) ** 2) ** 2.0)) * smooth(0.2, 0.9, dz)
    z += 0.080 * sn
    y -= 0.036 * sn ** 2.5
    up, lo = EYES["talz"][:4], EYES["talz"][4:]
    d = socket(x, y, z, up, 0.005, 0.008) + socket(x, y, z, lo, 0.007, 0.012)
    # (the rings of bare skin round the eyes stand a little proud of the face, so that the eyes look out of the fur)
    rim = max(math.exp(-(((eye_dist(x, y, z, up) - 1.35) / 0.35) ** 2)), math.exp(-(((eye_dist(x, y, z, lo) - 1.35) / 0.35) ** 2)))
    d += 0.004 * rim * front
    end = smooth(0.80, 0.97, sn)
    tip = math.exp(-0.5 * ((x / 0.012) ** 2 + ((y + 0.090) / 0.012) ** 2)) * end
    d += -0.008 * math.exp(-0.5 * ((x / 0.0050) ** 2 + ((y + 0.090) / 0.0045) ** 2)) * end   # (the mouth, a small round hole at its end)
    d += 0.0025 * tip
    # (where the bare skin meets the fur: a ring round each eye, and the end of the snout; less than 0 on the bare side. cut_along cuts the low head on it)
    edge = min((eye_dist(x, y, z, up) - 1.45) * up[3], (eye_dist(x, y, z, lo) - 1.40) * lo[3], (0.90 - sn) * 0.03)
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0004) + lumps(x, y, z, 0.0025, 0.00015, 7)
        d -= 0.0008 * front * sum(math.sin(eye_dist(x, y, z, e) * 9.0) * smooth(1.1, 1.3, eye_dist(x, y, z, e)) * smooth(1.9, 1.6, eye_dist(x, y, z, e)) for e in (up, lo))
        col = 0.86 + 0.08 * rim - 0.30 * tip
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col, BARE if edge < 0 else FUR, edge

def ortolan(dx, dy, dz, lv):
    """Ortolan: a big, round head in short, soft fur; small dark eyes set high; a thick trunk from between the eyes hanging down over a small mouth (the floppy
    ears are a part of their own: ears_floppy)"""
    bx, by, bz = 0.112, 0.112, 0.108
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.04, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    # (the trunk: a long, flat-topped hump from between the eyes to the mouth, pushed out and its lower half drawn down, so that it hangs)
    y0 = y
    tr = math.exp(-(((x / 0.021) ** 2 + ((y + 0.024) / 0.036) ** 2) ** 1.3)) * smooth(0.25, 0.9, dz)
    z += 0.058 * tr
    y -= 0.075 * tr * smooth(0.0, -0.055, y0)
    z += 0.018 * tr * smooth(-0.02, -0.06, y0)
    e = EYES["ortolan"]
    mouth = [(-0.016, -0.074), (0.0, -0.077), (0.016, -0.074)]
    d = socket(x, y, z, e, 0.004, 0.009)
    d += front * (0.008 * g2(x, y, 0.050, -0.034, 0.028, 0.028)                     # (round, full cheeks)
                  - 0.006 * line(x, y, mouth, 0.0024) * (1 - tr)
                  + 0.003 * gauss(x, y, 0.0, -0.084, 0.016, 0.006) * (1 - tr))
    end = smooth(0.75, 0.97, tr) * smooth(-0.05, -0.08, y0)
    tip = end * math.exp(-((x / 0.012) ** 2))
    d -= 0.005 * end * math.exp(-((x / 0.006) ** 2))                               # (the trunk's end, open)
    # (bare skin round the eyes and at the mouth under the trunk: cut_along)
    edge = min((eye_dist(x, y, z, e) - 1.40) * e[3], max((0.25 - line(x, y, mouth, 0.006)) * 0.02, (tr - 0.3) * 0.02))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0003)
        d += 0.0010 * math.sin(y * 520.0) * smooth(0.25, 0.6, tr)                   # (the trunk's soft rings)
        col = 0.90 - 0.20 * front * line(x, y, mouth, 0.004) - 0.25 * tip
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col, BARE if edge < 0 else FUR, edge

# (a person's build of face under the fur: a heavy brow, a broad, flat nose, a long upper lip)
GOTAL_FACE = dict(fem=0.0, nose_w=1.7, nose_h=0.55, nose_y=-0.004, lip_u=1.2, lip_l=0.85, mouth_w=1.1, brow=2.0, chin=0.9, cheek=1.2, tint=0.1)

def gotal(dx, dy, dz, lv):
    """Gotal: a person's build of face, grey and bare, the brow heavy, the nose broad and flat, the eyes large; the rest of the head in fur: bushy brows, the
    sideburns, and a long beard from the chin (the two head cones are a part of their own: head_cones)"""
    x, y, z = H.surface(dx, dy, dz, 0.0, lv, None, GOTAL_FACE)
    front = smooth(0.05, 0.35, dz)
    beard = smooth(-0.62, -0.97, dy) * smooth(-0.2, 0.6, dz) * math.exp(-((dx / 0.42) ** 2))
    y -= 0.060 * beard
    z += 0.016 * beard
    x *= 1.0 - 0.35 * beard
    side = smooth(0.55, 0.85, abs(dx)) * smooth(0.4, -0.5, dy)
    x *= 1.0 + 0.05 * side                                                          # (the sideburns' fullness)
    # (the bare face: an oval from the brows, where the fur begins over the eyes, to the chin, where the beard does; cut_along cuts the low head on its edge)
    edge = max(((x / 0.066) ** 2 + ((y + 0.016) / 0.058) ** 2 - 1.0) * 0.03, (0.25 - dz) * 0.1, (-0.074 - y) * 0.5)
    n = Vector((x / H.BX ** 2, y / H.BY ** 2, z / H.BZ ** 2)).normalized()
    d = 0.0
    if lv:
        d += lumps(x, y, z, 0.005, 0.0004) + front * folds(y, x, 0.044, 0.088, 4, 0.0010, 0.0026, 0.06)
        d -= 0.0016 * front * l2(x, y, [(0.026, -0.022), (0.034, -0.046), (0.034, -0.070)], 0.0024)
    col = 0.90 if lv else 1.0
    return (x + d * n.x, y + d * n.y, z + d * n.z), col, BARE if edge < 0 else FUR, edge

def selkath(dx, dy, dz, lv):
    """Selkath: a broad, smooth head like a fish's, the face drawn forward into a wide, rounded muzzle with the mouth across its end; big dark eyes at the front
    of the sides; a low ridge from the brow over the crown; spotted (the cephalic lobes that hang from the back of the head are a part of their own)"""
    bx, by, bz = 0.104, 0.108, 0.108
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.06, chin=0.0)
    front = smooth(0.05, 0.35, dz)
    mz = math.exp(-((x / 0.054) ** 4) - 0.5 * ((y + 0.040) / 0.034) ** 2) * smooth(0.1, 0.8, dz)
    z += 0.046 * mz
    y -= 0.006 * mz
    mouth = [(-0.050, -0.058), (-0.030, -0.054), (0.0, -0.053), (0.030, -0.054), (0.050, -0.058)]
    e = EYES["selkath"]
    d = socket(x, y, z, e, 0.008, 0.020)
    d += front * (-0.011 * line(x, y, mouth, 0.0028)
                  + 0.004 * gauss(x, y, 0.0, -0.066, 0.040, 0.008)
                  - 0.004 * g2(x, y, 0.014, -0.016, 0.0032, 0.0026)                  # (two nostrils on the muzzle's top)
                  + 0.005 * l2(x, y, [(0.026, 0.050), (0.050, 0.058), (0.072, 0.050)], 0.006))
    d += 0.007 * math.exp(-((x / 0.010) ** 2)) * smooth(0.25, 0.8, dy) * smooth(-0.7, 0.5, dz)
    gill = smooth(0.65, 0.9, abs(dx)) * smooth(0.1, -0.5, dy) * smooth(-0.4, 0.3, dz)
    d -= 0.0035 * gill * sum(math.exp(-(((dy + c) / 0.035) ** 2)) for c in (0.12, 0.24, 0.36))   # (folds down the sides of the neck)
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0003) + lumps(x, y, z, 0.0022, 0.0001, 8)
        f1 = cells(x, y, z, 0.011, 23)[0]
        col = 0.95 - 0.24 * smooth(0.32, 0.12, f1) * smooth(-0.2, 0.4, dy + 0.4 * (1 - front))   # (darker spots over the crown and the back)
        col *= 1.0 - 0.18 * front * line(x, y, mouth, 0.004)
        col *= 1.0 + 0.10 * smooth(-0.5, -0.9, dy)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

def kubaz(dx, dy, dz, lv):
    """Kubaz: a narrow head; small eyes, a mound round each where the goggles sit (the code puts on mask_goggles); from under them a long trunk of a snout,
    wrinkled in rings, falling forward and down to a small mouth at its tip"""
    bx, by, bz = 0.100, 0.112, 0.104
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.26, chin=0.0)
    z -= 0.012 * smooth(0.0, -1.0, dz)                                              # (the back fuller, under the goggles' strap)
    front = smooth(0.05, 0.35, dz)
    # (a tube more than a bump: the hump's profile flattened on top, so that its sides are steep and its end blunt)
    tr = math.exp(-(((x / 0.022) ** 2 + ((y + 0.034) / 0.031) ** 2) ** 2.0)) * smooth(0.25, 0.9, dz)
    z += 0.118 * tr
    y -= 0.075 * tr ** 2.2
    e = EYES["kubaz"]
    d = socket(x, y, z, e, 0.004, 0.010)
    d += front * 0.007 * g2(x, y, 0.042, 0.020, 0.026, 0.017) * (1 - tr)           # (the mounds the goggles sit on)
    tipm = smooth(0.97, 0.999, tr)
    d -= 0.006 * tipm
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0004)
        d -= 0.0013 * (0.5 + 0.5 * math.sin(tr * 2 * math.pi * 11)) * smooth(0.12, 0.35, tr) * smooth(0.97, 0.85, tr)   # (the rings of the trunk)
        d += front * folds(y, x, 0.040, 0.090, 4, 0.0008, 0.0026, 0.05)
        col = 0.92 - 0.10 * smooth(0.2, 0.9, tr) * (0.5 + 0.5 * math.sin(tr * 2 * math.pi * 11)) - 0.35 * tipm
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

# (a person's face: a heavy brow, a long, strong nose, thin lips, a square chin)
CHAGRIAN_FACE = dict(fem=0.0, nose_w=1.1, nose_h=1.15, nose_y=-0.002, lip_u=0.75, lip_l=0.95, mouth_w=1.05, brow=1.7, chin=1.2, cheek=0.9, tint=0.05)

def chagrian(dx, dy, dz, lv):
    """Chagrian: a person's face (a heavy brow, a long nose, thin lips) under a broad skull flattened on top, a ridge down its middle; smooth (the lethorns that
    hang from the sides of the head to the chest, and a male's two horns, are parts of their own: lethorns, horns_tall)"""
    x, y, z = H.surface(dx, dy, dz, 0.0, lv, None, CHAGRIAN_FACE)
    up = smooth(0.35, 1.0, dy)
    y -= 0.020 * up ** 1.5
    x *= 1.0 + 0.10 * up
    front = smooth(0.05, 0.35, dz)
    n = Vector((x / H.BX ** 2, y / H.BY ** 2, z / H.BZ ** 2)).normalized()
    d = 0.004 * math.exp(-((x / 0.008) ** 2)) * smooth(0.5, 0.9, dy)
    d += 0.006 * front * l2(x, y, [(0.016, 0.040), (0.040, 0.048), (0.068, 0.042)], 0.006)
    d -= 0.004 * front * g2(x, y, 0.056, -0.044, 0.016, 0.022)                     # (the cheeks a little hollow under the cheekbones)
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0002)
        d -= 0.0012 * front * l2(x, y, [(0.024, -0.020), (0.032, -0.046), (0.034, -0.068)], 0.0022)
        d += front * folds(y, x, 0.050, 0.086, 3, 0.0006, 0.0026, 0.05)
        col = 0.94 + 0.05 * up
    return (x + d * n.x, y + d * n.y, z + d * n.z), col

def arcona(dx, dy, dz, lv):
    """Arcona: a flat anvil of a head, broad and level along the top with an eye at each end, narrowing below the eyes to a small muzzle and chin; no nose but a
    pit between the eyes; fine scales"""
    bx, by, bz = 0.100, 0.112, 0.100
    x, y, z = dx * bx, dy * by, dz * bz
    top = smooth(-0.40, 0.25, dy)
    x *= 0.55 + 1.00 * top
    y -= 0.026 * smooth(0.40, 1.0, dy)                                              # (level on top)
    y += 0.014 * smooth(0.55, 0.95, abs(dx)) * top                                  # (its ends a little raised)
    z *= 1.0 - 0.22 * smooth(0.45, 0.95, abs(dx)) * top                             # (and thinner)
    z += 0.010 * smooth(0.6, 0.95, abs(dx)) * top * smooth(-0.2, 0.6, dz)            # (and turned a little forward)
    low = smooth(0.0, -1.0, dy)
    z += 0.026 * low * smooth(0.2, 0.9, dz)                                         # (the muzzle forward)
    y -= 0.016 * low
    front = smooth(0.05, 0.35, dz)
    e = EYES["arcona"]
    mouth = [(-0.026, -0.080), (0.0, -0.083), (0.026, -0.080)]
    d = socket(x, y, z, e, 0.009, 0.020)
    d += front * (0.007 * line(x, y, [(-0.110, 0.050), (-0.050, 0.056), (0.0, 0.057), (0.050, 0.056), (0.110, 0.050)], 0.006)   # (the brow along the top)
                  - 0.006 * gauss(x, y, 0.0, 0.022, 0.006, 0.006)                  # (the heat pit)
                  - 0.009 * line(x, y, mouth, 0.0024)
                  + 0.004 * gauss(x, y, 0.0, -0.090, 0.024, 0.008)
                  - 0.004 * l2(x, y, [(0.040, 0.010), (0.034, -0.030), (0.024, -0.064)], 0.005))   # (where the anvil meets the muzzle)
    col = 1.0
    if lv:
        s, groove = scales(x, y, z, 0.0042, 0.0005, 5)
        d += s
        col = 0.86 + 0.12 * (1 - groove)
        col *= 1.0 - 0.15 * front * line(x, y, mouth, 0.004) - 0.2 * front * gauss(x, y, 0.0, 0.022, 0.006, 0.006)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

# (a person's face, hard and gaunt: a heavy brow, high, sharp cheekbones, a thin nose, thin lips)
SITH_FACE = dict(fem=0.0, nose_w=0.9, nose_h=1.0, nose_y=0.0, lip_u=0.6, lip_l=0.75, mouth_w=1.05, brow=1.9, chin=1.1, cheek=1.45, tint=0.05)
SITH_SPURS = [(0.030, 0.050), (0.052, 0.052), (0.074, 0.044), (0.064, -0.006), (0.078, -0.020), (0.012, -0.098), (0.046, -0.084)]

def sith(dx, dy, dz, lv):
    """Sith Pureblood: a person's face, hairless, the brow, the cheekbones and the jaw ridged with spurs of bone; deep-set eyes; thin lips (the tentacles that hang
    from the cheeks and the chin are a part of their own: face_tentacles)"""
    x, y, z = H.surface(dx, dy, dz, 0.0, lv, None, SITH_FACE)
    front = smooth(0.05, 0.35, dz)
    n = Vector((x / H.BX ** 2, y / H.BY ** 2, z / H.BZ ** 2)).normalized()
    d = front * (0.005 * l2(x, y, [(0.014, 0.044), (0.040, 0.054), (0.070, 0.048), (0.088, 0.034)], 0.0045)
                 + 0.004 * l2(x, y, [(0.044, -0.004), (0.066, -0.010), (0.086, -0.004)], 0.0045)
                 - 0.004 * g2(x, y, 0.040, 0.012, 0.018, 0.012))
    d += front * 0.0045 * sum(g2(x, y, sx, sy, 0.0045, 0.0045) for sx, sy in SITH_SPURS)
    # (two rows of low spurs back over the crown, from the brow)
    crown = smooth(0.3, 0.8, dy)
    d += 0.004 * crown * sum(math.exp(-0.5 * (((abs(dx) - 0.22) / 0.06) ** 2 + ((dz - c) / 0.07) ** 2)) for c in (0.45, 0.15, -0.15, -0.45))
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.005, 0.0003)
        d -= 0.0014 * front * l2(x, y, [(0.026, -0.022), (0.034, -0.048), (0.034, -0.072)], 0.0022)
        d -= 0.0010 * front * l2(x, y, [(0.060, 0.030), (0.070, 0.022), (0.082, 0.010)], 0.0018)
        col = 0.90 - 0.18 * front * min(1.0, g2(x, y, 0.040, 0.012, 0.020, 0.014))
    return (x + d * n.x, y + d * n.y, z + d * n.z), col

def rakata(dx, dy, dz, lv):
    """Rakata: a narrow head drawn up into a tall blade running from the brow back over the crown; a small, heavy-browed face low on its front, a wide mouth with
    a jutting lower jaw; wrinkled (the eye stalks that stand out to the sides are a part of their own: eye_stalks)"""
    bx, by, bz = 0.066, 0.112, 0.106
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.10, chin=0.006)
    up = smooth(-0.1, 1.0, dy)
    back = smooth(0.6, -0.6, dz)
    # (the blade: the upper half drawn up along the middle, from the brow back over the crown (not to a point over it), highest toward the back, narrowed to its edge)
    mid = math.exp(-((dx / 0.42) ** 2))
    y += 0.080 * up ** 1.2 * mid * (0.55 + 0.45 * back)
    z *= 1.0 + 0.20 * up * mid
    z -= 0.012 * up * mid
    x *= 1.0 - 0.62 * up ** 1.1
    low = smooth(-0.1, -0.9, dy)
    z += 0.016 * low * smooth(0.2, 0.9, dz)
    x *= 1.0 + 0.10 * low
    front = smooth(0.05, 0.35, dz)
    mouth = [(-0.040, -0.064), (-0.020, -0.059), (0.0, -0.058), (0.020, -0.059), (0.040, -0.064)]
    d = front * (0.008 * line(x, y, [(-0.050, 0.040), (-0.024, 0.048), (0.0, 0.050), (0.024, 0.048), (0.050, 0.040)], 0.0065)
                 - 0.003 * g2(x, y, 0.006, -0.012, 0.002, 0.004)
                 - 0.011 * line(x, y, mouth, 0.0026)
                 + 0.007 * gauss(x, y, 0.0, -0.076, 0.034, 0.010))
    d += 0.004 * math.exp(-((x / 0.006) ** 2)) * up
    col = 1.0
    if lv:
        d += lumps(x, y, z, 0.006, 0.0005)
        d += front * folds(y, x, -0.040, 0.030, 6, 0.0009, 0.0024, 0.05)
        d += 0.0007 * up * math.sin(dz * 70.0)                                     # (the blade's ridges, front to back)
        col = 0.88 - 0.14 * front * line(x, y, mouth, 0.004)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

# (a reptile's face on a person's build, so that the bone mask fits it: a heavy brow, no nose to speak of, a wide, lipless mouth, a long jaw)
KALEESH_FACE = dict(fem=0.0, nose_w=1.4, nose_h=0.35, nose_y=-0.004, lip_u=0.45, lip_l=0.55, mouth_w=1.25, brow=1.8, chin=1.25, cheek=1.1, tint=0.0)

def kaleesh(dx, dy, dz, lv):
    """Kaleesh: a reptile's face on a person's build (it fits under the bone mask the code puts on: mask_bone): a heavy brow, a flat nose with two slits, a wide,
    lipless mouth, a crest from the brow back over the crown; scaled hide (the tusks from the lower jaw are a part of their own: tusks_jaw)"""
    x, y, z = H.surface(dx, dy, dz, 0.0, lv, None, KALEESH_FACE)
    y -= 0.008 * smooth(-0.3, -0.95, dy)
    front = smooth(0.05, 0.35, dz)
    n = Vector((x / H.BX ** 2, y / H.BY ** 2, z / H.BZ ** 2)).normalized()
    d = 0.007 * math.exp(-((x / 0.009) ** 2)) * smooth(0.45, 0.85, dy) * smooth(-0.8, 0.4, dz)
    d -= front * 0.004 * g2(x, y, 0.007, -0.018, 0.0022, 0.004)
    col = 1.0
    if lv:
        top = smooth(0.0, 0.6, dy) + (1 - front) * 0.5
        s, groove = scales(x, y, z, 0.0045 + 0.004 * min(1.0, top), 0.0006 + 0.0005 * min(1.0, top), 6)
        d += s
        col = 0.84 + 0.14 * (1 - groove)
    return (x + d * n.x, y + d * n.y, z + d * n.z), col

def keldor(dx, dy, dz, lv):
    """Kel Dor: a tall skull rising to a blunt ridge, creased like petals over the forehead; a heavy brow that dips to the middle; broad, ribbed organs on the
    temples that run back round the head; a narrow jaw (the goggles and the breath mask are a part of their own: mask_keldor)"""
    bx, by, bz = 0.086, 0.114, 0.104
    x, y, z = skull(dx, dy, dz, bx, by, bz, jaw=0.34, chin=0.0)
    up = smooth(0.0, 1.0, dy)
    y += 0.030 * smooth(0.0, 0.75, dy)
    x *= 1.0 - 0.08 * up
    z -= 0.010 * up
    front = smooth(0.05, 0.35, dz)
    # (the temple organs: a raised band from beside the crown down to the jaw's hinge, behind the eyes)
    band = math.exp(-(((dz + 0.12) / 0.30) ** 4)) * smooth(0.45, 0.80, abs(dx)) * smooth(-0.72, -0.42, dy) * smooth(0.86, 0.62, dy)
    brow = [(-0.070, 0.044), (-0.040, 0.047), (-0.014, 0.034), (0.0, 0.028), (0.014, 0.034), (0.040, 0.047), (0.070, 0.044)]
    petals = [[(0.0, 0.052), (0.010, 0.084), (0.022, 0.116)], [(0.016, 0.060), (0.036, 0.072), (0.048, 0.098)], [(0.016, 0.060), (0.030, 0.092), (0.048, 0.098)]]
    crease = sum(l2(x, y, p, 0.0022) for p in petals)
    d = 0.020 * band + socket(x, y, z, EYES["keldor"], 0.003, 0.010)
    d += front * (0.010 * line(x, y, brow, 0.0075) - 0.003 * crease - 0.004 * g2(x, y, 0.046, -0.030, 0.014, 0.018))
    d += 0.004 * math.exp(-((dx / 0.16) ** 2)) * smooth(0.2, 0.6, dy) * smooth(-0.9, -0.2, dz)
    col = 1.0
    if lv:
        ribs = math.sin(y * 260.0 + dz * 5.0)
        d += band * 0.0022 * ribs + lumps(x, y, z, 0.007, 0.0008) - front * 0.0014 * crease
        col = 0.90 - 0.16 * front * min(1.0, crease) - 0.10 * band * (0.5 - 0.5 * ribs)
    x, y, z = along_normal(x, y, z, bx, by, bz, d)
    return (x, y, z), col

# key: (builder, eyes, what the code should no longer add itself, reference still[, the low head's rows, its columns, and whether they crowd to the front])
# drops: the code's own additions this head has in itself, or must not have (models.tsx `head`): nose, mouth, snout, ears, crest, tusks, antennae, eyestalks,
# faceTentacles, spines, horns
HEADS = {
    "moncal": (moncal, "side", ["nose", "mouth"], "mon-calamari"),
    "rodian": (rodian, "big", ["nose", "mouth", "snout"], "rodian"),
    "trandoshan": (trandoshan, "small", ["nose", "mouth", "ears"], "trandoshan"),
    "besalisk": (besalisk, "small", ["nose", "mouth", "crest"], "besalisk"),
    "sullustan": (sullustan, "big", ["nose", "mouth"], "sullustan"),
    "toydarian": (toydarian, "small", ["nose", "mouth", "snout"], "toydarian"),
    "duros": (duros, "duros", ["nose", "mouth"], "duros"),
    "bith": (bith, "bith", ["nose", "mouth"], "bith"),
    "ithorian": (ithorian, "ithorian", ["nose", "mouth", "ears"], "ithorian", (30, 52, False)),
    "quarren": (quarren, "quarren", ["nose", "mouth", "faceTentacles"], "quarren", (34, 50, True)),
    "kaminoan": (kaminoan, "kaminoan", ["nose", "mouth"], "kaminoan"),
    "neimoidian": (neimoidian, "neimoidian", ["nose", "mouth"], "neimoidian"),
    "geonosian": (geonosian, "geonosian", ["nose", "mouth", "antennae"], "geonosian"),
    "gungan": (gungan, "gungan", ["nose", "mouth", "eyestalks", "snout"], "gungan", (34, 50, True)),
    "aqualish": (aqualish, "aqualish", ["nose", "mouth", "tusks"], "aqualish"),
    "nautolan": (nautolan, "nautolan", ["nose", "mouth"], "nautolan"),
    "weequay": (weequay, "small", ["nose", "mouth"], "weequay"),
    "pauan": (pauan, "small", ["nose", "mouth"], "pau-an"),
    "nikto": (nikto, "nikto", ["nose", "mouth", "horns"], "nikto"),
    "dug": (dug, "dug", ["nose", "mouth"], "dug"),
    "abyssin": (abyssin, "abyssin", ["nose", "mouth"], "abyssin"),
    "karkarodon": (karkarodon, "karkarodon", ["nose", "mouth", "ears"], "karkarodon"),
    "pyke": (pyke, "pyke", ["nose", "mouth"], "pyke"),
    "muun": (muun, "muun", ["nose", "mouth"], "muun"),
    "gran": (gran, "gran", ["nose", "mouth", "snout", "eyestalks"], "gran"),
    "talz": (talz, "talz", ["nose", "mouth", "snout"], "talz", (34, 48, True)),
    "ortolan": (ortolan, "ortolan", ["nose", "mouth", "snout", "ears"], "ortolan", (34, 48, True)),
    "gotal": (gotal, "gotal", ["nose", "mouth", "snout", "horns"], "gotal"),
    "selkath": (selkath, "selkath", ["nose", "mouth"], "selkath"),
    "kubaz": (kubaz, "kubaz", ["nose", "mouth", "snout"], "kubaz", (34, 50, True)),
    "chagrian": (chagrian, "person", ["nose", "mouth", "ears", "horns"], "chagrian"),
    "arcona": (arcona, "arcona", ["nose", "mouth"], "arcona"),
    "sith": (sith, "person", ["nose", "mouth", "faceTentacles", "spines"], "sith-pureblood"),
    "rakata": (rakata, "rakata", ["nose", "mouth", "eyestalks"], "rakata"),
    "kaleesh": (kaleesh, "person", ["nose", "mouth", "tusks"], "kaleesh"),
    "keldor": (keldor, "keldor", ["nose", "mouth", "mask"], "kel-dor"),
}
# (an Aqualish's tusks, for the code to draw: where each grows from under the lip (the right one; the left is the mirror), and how long, hanging down)
AQUALISH_TUSKS = [0.034, -0.062, 0.100, 0.070]
# The atlas: 6 by 6 cells of a sixth, all 36 taken (2026-12-28; 2026-11-30, 35 heads: 2048 / 6 = 341 pixels a head; 5 by 5, 409 pixels, until the third batch filled it. One map of 2048 still,
# rather than a second atlas and finish: a phone holds one pair of maps for every head. The maps are baked at CELL and fitted to the cell by
# tools/build-species-textures.py)
GRID = 6
CELLS = {k: ((i % GRID) / GRID, 1.0 - (i // GRID + 1) / GRID, 1.0 / GRID, 1.0 / GRID) for i, k in enumerate(HEADS)}

def sp_mesh(name, fn, rows, segs, level, dense):
    """build-head.py's grid (rows crowded to the middle, columns to the front) through `fn`; colour per vertex on the high one; the region `fn` gives (a third
    value, where it gives one) kept on the mesh as `regions` for make_head"""
    verts, uvs, cols, regs, edges = [], [], [], [], []
    def add(i, j, pole=None):
        th = H.warp_theta(math.pi * i / rows, dense)
        ph = H.warp_phi(-math.pi + 2 * math.pi * (j if pole is None else j + 0.5) / segs, dense)
        out = fn(math.sin(th) * math.sin(ph), math.cos(th), math.sin(th) * math.cos(ph), level)
        p, c = out[0], out[1]
        verts.append(P(*p))
        cols.append(c)
        regs.append(out[2] if len(out) > 2 else 0)
        # (a fourth value: how far the point is from where its bare skin meets its fur, in metres, less than 0 on the bare side: cut_along cuts the low head there)
        edges.append(out[3] if len(out) > 3 else None)
        uvs.append(((j if pole is None else j + 0.5) / segs, 1.0 - i / rows))
        return len(verts) - 1
    grid = {}
    faces = []
    for i in range(1, rows):
        for j in range(segs + 1):
            grid[(i, j)] = add(i, j)
    top = [add(0, j, "top") for j in range(segs)]
    bottom = [add(rows, j, "bottom") for j in range(segs)]
    for j in range(segs):
        faces.append((top[j], grid[(1, j + 1)], grid[(1, j)]))
        faces.append((bottom[j], grid[(rows - 1, j)], grid[(rows - 1, j + 1)]))
    for i in range(1, rows - 1):
        for j in range(segs):
            faces.append((grid[(i, j)], grid[(i, j + 1)], grid[(i + 1, j + 1)], grid[(i + 1, j)]))
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    p = me.polygons[len(me.polygons) // 2]
    if p.normal.dot(p.center) < 0:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    layer = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            layer.data[li].uv = uvs[me.loops[li].vertex_index]
    if level:
        ca = me.color_attributes.new("col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(cols):
            v = max(0.0, min(1.0, c))
            ca.data[i].color = (v, v, v, 1.0)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob["regions"] = regs
    if any(e is not None for e in edges):
        ob["edges"] = [0.0 if e is None else float(e) for e in edges]
    return ob

def cut_along(ob):
    """the low head cut along the line where its bare skin meets its fur (where `edges`, a value a vertex from its builder, changes sign) and parted there, so
    that the fur ends on that line and not in the grid's steps, and each vertex is in one region (2026-11-30: the Talz's eyes sat in squares of bare skin)"""
    me = ob.data
    field = list(ob["edges"])
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    fl = bm.verts.layers.float.new("cut_edge")
    uvv = bm.verts.layers.float_vector.new("cut_uv")
    uvl = bm.loops.layers.uv.active
    for v in bm.verts:
        v[fl] = field[v.index]
    for f in bm.faces:
        for l in f.loops:
            l.vert[uvv] = Vector((l[uvl].uv.x, l[uvl].uv.y, 0.0))
    # (a vertex where the line crosses each edge, where the value is 0 between its ends)
    on_line = set()
    for e in [e for e in bm.edges if (e.verts[0][fl] < 0) != (e.verts[1][fl] < 0)]:
        a, b = e.verts
        t = a[fl] / (a[fl] - b[fl])
        ca, cb, ua, ub = a.co.copy(), b.co.copy(), Vector(a[uvv]), Vector(b[uvv])
        _, nv = bmesh.utils.edge_split(e, a, t)
        nv.co = ca.lerp(cb, t)
        nv[fl] = 0.0
        nv[uvv] = ua.lerp(ub, t)
        on_line.add(nv)
    # (each face it crosses split along it)
    for f in list(bm.faces):
        marks = [l.vert for l in f.loops if l.vert in on_line]
        if len(marks) == 2 and not any(e.other_vert(marks[0]) is marks[1] for e in marks[0].link_edges):
            bmesh.utils.face_split(f, marks[0], marks[1])
    # (a face is bare where its corners off the line are; the edges between bare faces and furred ones parted, so that each side has its own vertices)
    def bare(f):
        vals = [l.vert[fl] for l in f.loops if l.vert not in on_line]
        return bool(vals) and sum(vals) / len(vals) < 0
    side = {f: bare(f) for f in bm.faces}
    bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) == 2 and side[e.link_faces[0]] != side[e.link_faces[1]]])
    bm.verts.index_update()
    regions = [FUR] * len(bm.verts)
    for f in bm.faces:
        for l in f.loops:
            l[uvl].uv = (l.vert[uvv][0], l.vert[uvv][1])
            regions[l.vert.index] = BARE if side[f] else FUR
    bm.verts.layers.float.remove(fl)
    bm.verts.layers.float_vector.remove(uvv)
    bm.to_mesh(me)
    bm.free()
    me.update()
    ob["regions"] = regions
    del ob["edges"]

def bake_color(low, high, path, size):
    """the high head's vertex colour onto the low head's coordinates (an emission bake)"""
    scn = bpy.context.scene
    scn.render.engine = "CYCLES"
    scn.cycles.samples = 1
    m = bpy.data.materials.new("sp_vcol")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    a = nt.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "col"
    e = nt.nodes.new("ShaderNodeEmission")
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(a.outputs["Color"], e.inputs["Color"])
    nt.links.new(e.outputs["Emission"], o.inputs["Surface"])
    high.data.materials.clear()
    high.data.materials.append(m)
    img = bpy.data.images.new("bake_col", size, size, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    bm_ = bpy.data.materials.new("bake")
    bm_.use_nodes = True
    node = bm_.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = img
    bm_.node_tree.nodes.active = node
    low.data.materials.clear()
    low.data.materials.append(bm_)
    for o_ in bpy.context.selected_objects:
        o_.select_set(False)
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    b = scn.render.bake
    b.use_selected_to_active = True
    b.cage_extrusion = 0.02
    b.max_ray_distance = 0.05
    b.margin = 12
    b.target = "IMAGE_TEXTURES"
    bpy.ops.object.bake(type="EMIT")
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)

def bake_all(low, high, key):
    """normal, occlusion, colour (build-head.py's bake); the occlusion's reach a head's, so nothing else in the scene darkens it (2026-11-29: a headless run
    makes every head at the origin, so the heads made before this one are hidden from the bake, as build-head.py does: they were walls its rays met, and the
    seventh head on was baked black). A head with long parts (tentacles, a hammer, stalks) is searched further between its low and high surfaces"""
    os.makedirs(MAPS, exist_ok=True)
    scn = bpy.context.scene
    others = [o for o in scn.objects if o not in (low, high) and o.type == "MESH" and not o.hide_render]
    for o in others:
        o.hide_render = True
    w = scn.world
    reach = w.light_settings.distance if w else None
    if w:
        w.light_settings.distance = 0.08
    far = (0.03, 0.07) if key in ("quarren", "ithorian", "gungan", "kubaz") else ()
    H.bake(low, high, "NORMAL", os.path.join(MAPS, f"species_{key}_normal.png"), CELL, *far)
    H.bake(low, high, "AO", os.path.join(MAPS, f"species_{key}_ao.png"), CELL, *far)
    bake_color(low, high, os.path.join(MAPS, f"species_{key}_color.png"), CELL)
    if w:
        w.light_settings.distance = reach
    for o in others:
        o.hide_render = False

def atlas():
    """the cells into one 2048 map of each kind (the empty cells flat: normal (0.5, 0.5, 1), occlusion and colour white), each map fitted to its cell
    (nearest texel: a look at the layout; tools/build-species-textures.py makes the game's)"""
    import numpy as np
    for kind, empty in (("normal", (0.5, 0.5, 1.0)), ("ao", (1.0, 1.0, 1.0)), ("color", (0.93, 0.93, 0.93))):
        px = np.ones((ATLAS, ATLAS, 4), dtype=np.float32)
        px[:, :, :3] = empty
        for key, (u0, v0, du, dv) in CELLS.items():
            path = os.path.join(MAPS, f"species_{key}_{kind}.png")
            if not os.path.exists(path):
                continue
            im = bpy.data.images.load(path, check_existing=False)
            a = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], im.channels)
            x0, y0, n = int(u0 * ATLAS), int(v0 * ATLAS), int(du * ATLAS)
            pick = (np.arange(n) * a.shape[0] / n).astype(int)
            px[y0:y0 + n, x0:x0 + n, :3] = a[pick][:, pick, :3]
            bpy.data.images.remove(im)
        out = bpy.data.images.new(f"species_{kind}", ATLAS, ATLAS, alpha=False)
        out.colorspace_settings.name = "Non-Color"
        out.pixels.foreach_set(px.ravel())
        out.filepath_raw = os.path.join(MAPS, f"species_{kind}.png")
        out.file_format = "PNG"
        out.save()
        bpy.data.images.remove(out)

def make_head(key, at=None, bake=True):
    fn, eyes, drops, ref = HEADS[key][:4]
    # (a head with long parts (tentacles, a hammer, stalks) has more rows and columns, crowded to the front)
    grid = HEADS[key][4] if len(HEADS[key]) > 4 else None
    rows, segs = (grid[:2] if HI else (grid[0] * 3 // 5, grid[1] * 3 // 5)) if grid else ((34, 48) if HI else (20, 28))
    low = sp_mesh(f"sphead_{key}", fn, rows, segs, 0, bool(grid and grid[2]))
    if "edges" in low:
        cut_along(low)
    H.weld_normals(low)
    if at is not None:
        low.location = at
    high = None
    if MAPS and HI and bake:
        high = sp_mesh(f"sphigh_{key}", fn, 110 if FAST else 220, 150 if FAST else 300, 1, True)
        if at is not None:
            high.location = at
        bake_all(low, high, key)
        bpy.data.objects.remove(high)
    # (where the head has fur, its occlusion is the baked one, read at each vertex: the fur finish has no atlas to carry it, and the shells take the vertex's colour)
    regions = list(low.get("regions", []))
    furred = any(r == FUR for r in regions)
    baked_ao = vertex_ao(low, key) if furred else {}
    u0, v0, du, dv = CELLS[key]
    for d in low.data.uv_layers.active.data:
        d.uv = (u0 + d.uv[0] * du, v0 + d.uv[1] * dv)
    reg = low.data.attributes.new("_REGION", "FLOAT", "POINT")
    ao = low.data.attributes.new("_AO", "FLOAT", "POINT")
    for v in low.data.vertices:
        r = regions[v.index] if v.index < len(regions) else 0
        reg.data[v.index].value = float(r)
        ao.data[v.index].value = baked_ao.get(v.index, 1.0) if r == FUR and baked_ao else 1.0 - 0.3 * smooth(-0.06, -0.13, v.co.z)
    if "regions" in low:
        del low["regions"]
    low.data.materials.clear()
    return low

def vertex_ao(low, key):
    """the baked occlusion map read at each vertex of the low head (its coordinates still those of its own map, before they are put in the atlas' cell)"""
    path = os.path.join(MAPS, f"species_{key}_ao.png") if MAPS else None
    if not path or not os.path.exists(path):
        return {}
    import numpy as np
    im = bpy.data.images.load(path, check_existing=False)
    w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, im.channels)
    bpy.data.images.remove(im)
    out = {}
    uv = low.data.uv_layers.active.data
    for loop in low.data.loops:
        u, v = uv[loop.index].uv
        out[loop.vertex_index] = float(px[min(h - 1, max(0, int(v * (h - 1) + 0.5))), min(w - 1, max(0, int(u * (w - 1) + 0.5))), 0])
    return out

# ---- What grows out of a head -------------------------------------------------------------------------------------------------------------
def on_skull(dx, dy, dz, out=0.0):
    """a point on the person's skull (build-head.py's) in direction (dx, dy, dz), `out` beyond it"""
    l = math.sqrt(dx * dx + dy * dy + dz * dz)
    x, y, z = H.surface(dx / l, dy / l, dz / l, 0.0, 0)
    n = Vector((x / H.BX ** 2, y / H.BY ** 2, z / H.BZ ** 2)).normalized()
    return Vector((x, y, z)) + n * out, n

def horn(b, root, n, length, r, bend=Vector((0, 0, -1)), curl=0.4, rings=6, seg=None):
    """a tapering horn from `root` out along `n`, curving toward `bend`, ringed with growth ridges"""
    seg = seg or (7 if HI else 5)
    pts = []
    d = Vector(n).normalized()
    p = Vector(root) - d * 0.004
    k = 6
    for i in range(k + 1):
        pts.append(tuple(p))
        d = (d + Vector(bend).normalized() * (curl / k)).normalized()
        p = p + d * (length / k)
    b.tube(pts, lambda t: r * (1 - 0.92 * t) * (1 + 0.07 * math.sin(t * rings * 2 * math.pi) * (1 - t)), 1, seg)

def horns_crown():
    """a Zabrak's crown: nine short horns in two rings over the brow and crown (Maul), the front ones the shorter"""
    b = G.Build("horns_crown")
    spots = [(0.0, 0.80, 0.55, 0.020), (0.33, 0.76, 0.52, 0.024), (-0.33, 0.76, 0.52, 0.024), (0.62, 0.66, 0.40, 0.026), (-0.62, 0.66, 0.40, 0.026),
             (0.20, 0.95, 0.15, 0.030), (-0.20, 0.95, 0.15, 0.030), (0.55, 0.82, -0.05, 0.028), (-0.55, 0.82, -0.05, 0.028)]
    for dx, dy, dz, ln in spots:
        root, n = on_skull(dx, dy, dz)
        horn(b, root, n * 1.6 + Vector((0, 0.5, 0.0)), ln * 0.8, 0.008 + 0.10 * ln, Vector((0, 0.3, -1)), 0.25, 3)
    return b.finish()

def horns_curl():
    """a Devaronian's pair (the left one; the code mirrors it): thick, ridged, from the top of the forehead out and up, the tip turned back"""
    b = G.Build("horns_curl")
    root, n = on_skull(0.45, 0.80, 0.40)
    horn(b, root, Vector((0.75, 0.9, 0.35)), 0.12, 0.024, Vector((0.35, 0.0, -1.0)), 1.9, 10, 9 if HI else 6)
    return b.finish()

def horns_sweep():
    """an Iktotchi's pair (the left one): from the top of the head out over the temple, down beside the face, and forward under the jaw"""
    b = G.Build("horns_sweep")
    root, n = on_skull(0.40, 0.88, 0.10)
    pts = [tuple(root), (0.090, 0.100, 0.015), (0.128, 0.050, 0.020), (0.135, -0.040, 0.035), (0.118, -0.110, 0.070), (0.090, -0.140, 0.105)]
    b.tube(pts, lambda t: 0.030 * (1 - 0.80 * t) * (1 + 0.04 * math.sin(t * 50)), 1, 9 if HI else 6)
    return b.finish()

def head_tentacles():
    """a Nautolan's head-tails: ten thick tentacles from the back and top of the skull, the upper ones lifting and curling out, the lower ones
    hanging to the shoulders, each banded and tapering"""
    b = G.Build("head_tentacles")
    rnd = random.Random(4)
    roots = [(0.30, 0.90, -0.25), (-0.30, 0.90, -0.25), (0.75, 0.55, -0.35), (-0.75, 0.55, -0.35), (0.0, 0.65, -0.75), (0.50, 0.25, -0.80),
             (-0.50, 0.25, -0.80), (0.92, 0.10, -0.30), (-0.92, 0.10, -0.30), (0.0, 0.10, -1.0)]
    for i, (dx, dy, dz) in enumerate(roots):
        root, n = on_skull(dx, dy, dz, -0.004)
        side = 1 if dx >= 0 else -1
        lift = 0.5 if dy > 0.5 else 0.0
        length = 0.24 + 0.10 * (1 - lift) + rnd.uniform(-0.03, 0.03)
        p = Vector(root)
        d = (n * 0.6 + Vector((0, 0.15 * lift, -0.4))).normalized()
        pts = [tuple(p)]
        for k in range(7):
            # (out from the skull, then falling, the upper ones curling out and down to the sides)
            d = (d + Vector((side * 0.12 * (abs(dx) + 0.25), -0.50 + 0.20 * lift * (k < 2), -0.04))).normalized()
            p = p + d * (length / 7)
            pts.append(tuple(p))
        r0 = 0.027 if i < 9 else 0.022
        b.tube(pts, lambda t, r0=r0: r0 * (1 - 0.8 * t) * (1 + 0.06 * math.sin(t * 38)), 0, 7 if HI else 5)
    return b.finish()

# ---- What grows out of the third batch's heads (2026-11-30): made on the head it belongs to, in that head's frame, and drawn with it (HEAD_PARTS) ----------------
def on_head(fn, dx, dy, dz, out=0.0):
    """a point on a species' own head (`fn`, the low head's shape) in direction (dx, dy, dz), `out` beyond it along the surface's normal there"""
    def at(v):
        v = v.normalized()
        return Vector(fn(v.x, v.y, v.z, 0)[0])
    d = Vector((dx, dy, dz)).normalized()
    p = at(d)
    t1 = d.cross(Vector((0, 1, 0)) if abs(d.y) < 0.9 else Vector((1, 0, 0))).normalized()
    t2 = d.cross(t1).normalized()
    n = (at(d + t1 * 0.01) - at(d - t1 * 0.01)).cross(at(d + t2 * 0.01) - at(d - t2 * 0.01)).normalized()
    if n.dot(p) < 0:
        n = -n
    return p + n * out, n

def sweep(b, points, width, depth=None, side=(1.0, 0.0, 0.0), region=lambda t: 0, seg=None, steps=None):
    """a tube along a curve through `points` (Catmull-Rom, `steps` rings a gap) whose section is an ellipse, `width(t)` across the direction `side` (a vector, or
    a function of t giving one) and `depth(t)` across the other way (round where it is None), t 0 at the first point and 1 at the last; both ends closed; each
    ring in the region `region(t)` gives"""
    seg = seg or (12 if HI else 7)
    steps = steps or (5 if HI else 3)
    n = len(points)
    pts = []
    for i in range(n - 1):
        a, p1, p2, d_ = points[max(0, i - 1)], points[i], points[i + 1], points[min(n - 1, i + 2)]
        for j in range(steps):
            t = j / steps
            pts.append(tuple(0.5 * ((2 * p1[m]) + (-a[m] + p2[m]) * t + (2 * a[m] - 5 * p1[m] + 4 * p2[m] - d_[m]) * t * t + (-a[m] + 3 * p1[m] - 3 * p2[m] + d_[m]) * t ** 3) for m in range(3)))
    pts.append(tuple(points[-1]))
    m = len(pts)
    depth = depth or width
    rings = []
    for i, p in enumerate(pts):
        t = i / (m - 1)
        T = (Vector(pts[min(i + 1, m - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        s = Vector(side(t) if callable(side) else side)
        S = s - T * T.dot(s)
        if S.length < 1e-4:
            S = T.cross(Vector((0, 1, 0)))
        N = S.normalized()
        B = T.cross(N).normalized()
        w, dd = max(1e-4, width(t)), max(1e-4, depth(t))
        rings.append([b._vert(tuple(Vector(p) + N * (w * math.cos(2 * math.pi * k / seg)) + B * (dd * math.sin(2 * math.pi * k / seg))), region(t)) for k in range(seg)])
    for i in range(m - 1):
        for k in range(seg):
            l = (k + 1) % seg
            b._face([rings[i][k], rings[i][l], rings[i + 1][l], rings[i + 1][k]], outward=pts[i])
    for ring, p, q, t in ((rings[0], pts[0], pts[1], 0.0), (rings[-1], pts[-1], pts[-2], 1.0)):
        c = b._vert(p, region(t))
        for k in range(seg):
            b._face([ring[k], ring[(k + 1) % seg], c], outward=q)

def head_cones():
    """a Gotal's head cones (the left one; the code mirrors it): from the top of the head up and a little out, the tip turned in, ringed"""
    b = G.Build("head_cones")
    root, n = on_head(gotal, 0.34, 0.92, 0.10, -0.006)
    pts = [tuple(root + Vector(o)) for o in ((0, 0, 0), (0.011, 0.030, -0.004), (0.016, 0.060, -0.010), (0.009, 0.090, -0.016))]
    sweep(b, pts, lambda t: 0.021 * (1 - 0.84 * t ** 1.15) * (1 + 0.07 * math.sin(t * math.pi * 2 * 6.5) * (1 - t)), region=lambda t: HORN)
    return b.finish()

def lethorns():
    """a Chagrian's lethorn (the left one): a thick lobe from the top of the side of the head, over the temple and down beside the face, past the jaw and on
    down to the chest, where it ends in a horn turned in; flattened, broad from front to back"""
    b = G.Build("lethorns")
    pts = [(0.050, 0.090, -0.006), (0.088, 0.062, -0.002), (0.110, 0.004, 0.008), (0.113, -0.066, 0.026), (0.106, -0.134, 0.062), (0.096, -0.192, 0.112),
           (0.084, -0.240, 0.142), (0.070, -0.274, 0.152)]
    # (thick: nearly round, a little broader from front to back; seen from the front each is about a third of the face's width at its widest)
    width = lambda t: 0.032 * (1 + 0.22 * math.sin(math.pi * min(1.0, t / 0.5))) * (1 - 0.86 * smooth(0.45, 1.0, t))
    depth = lambda t: 0.026 * (1 + 0.18 * math.sin(math.pi * min(1.0, t / 0.5))) * (1 - 0.84 * smooth(0.45, 1.0, t))
    sweep(b, pts, width, depth, side=(0.0, 0.0, 1.0), region=lambda t: HORN if t > 0.72 else BARE, seg=14 if HI else 8, steps=6 if HI else 3)
    return b.finish()

def horns_tall():
    """a male Chagrian's horn (the left one): long and slender, straight up from the crown, leaning a little out and back"""
    b = G.Build("horns_tall")
    root, n = on_head(chagrian, 0.30, 0.95, -0.04, -0.005)
    pts = [tuple(root + Vector(o)) for o in ((0, 0, 0), (0.008, 0.070, -0.006), (0.019, 0.140, -0.016), (0.030, 0.205, -0.028))]
    sweep(b, pts, lambda t: 0.0115 * (1 - 0.86 * t) * (1 + 0.04 * math.sin(t * math.pi * 2 * 9) * (1 - t)), region=lambda t: HORN, seg=10 if HI else 6)
    return b.finish()

def ears_floppy():
    """an Ortolan's ear (the left one): a broad, soft flap from the side of the head, hanging down beside the cheek, furred"""
    b = G.Build("ears_floppy")
    pts = [(0.086, 0.052, -0.014), (0.118, 0.050, -0.016), (0.140, 0.020, -0.012), (0.148, -0.034, -0.004), (0.142, -0.090, 0.004), (0.128, -0.128, 0.008)]
    width = lambda t: 0.024 + 0.030 * math.sin(math.pi * min(1.0, t * 1.1)) - 0.014 * smooth(0.85, 1.0, t)
    depth = lambda t: 0.011 - 0.005 * t
    # (its flat turned a little forward, the front edge in against the cheek)
    sweep(b, pts, width, depth, side=(-0.35, 0.0, 1.0), region=lambda t: FUR, seg=12 if HI else 7)
    return b.finish()

def face_tentacles():
    """a Sith Pureblood's face tentacles (both sides, made whole): a long one hanging from each cheekbone along the jaw, and a short pair from the chin"""
    b = G.Build("face_tentacles")
    for s in (1, -1):
        root, n = on_head(sith, s * 0.64, -0.36, 0.67, -0.003)
        pts = [tuple(root + Vector((s * o[0], o[1], o[2]))) for o in ((0, 0, 0), (0.004, -0.030, 0.010), (0.006, -0.066, 0.012), (0.002, -0.098, 0.004), (-0.004, -0.118, -0.004))]
        sweep(b, pts, lambda t: 0.0085 * (1 - 0.78 * t), region=lambda t: BARE, seg=8 if HI else 5, steps=4 if HI else 2)
        root, n = on_head(sith, s * 0.13, -0.80, 0.58, -0.003)
        pts = [tuple(root + Vector((s * o[0], o[1], o[2]))) for o in ((0, 0, 0), (0.002, -0.022, 0.008), (0.004, -0.046, 0.006), (0.002, -0.062, 0.000))]
        sweep(b, pts, lambda t: 0.0065 * (1 - 0.75 * t), region=lambda t: BARE, seg=8 if HI else 5, steps=4 if HI else 2)
    return b.finish()

def tusks_jaw():
    """a Kaleesh's tusk (the left one): from the side of the lower jaw, curving out, forward and up beside the face"""
    b = G.Build("tusks_jaw")
    root, n = on_head(kaleesh, 0.56, -0.62, 0.54, -0.004)
    pts = [tuple(root + Vector(o)) for o in ((0, 0, 0), (0.012, 0.010, 0.022), (0.019, 0.032, 0.040), (0.015, 0.054, 0.052))]
    sweep(b, pts, lambda t: 0.0085 * (1 - 0.85 * t), region=lambda t: HORN, seg=10 if HI else 6)
    return b.finish()

def cephalic_lobes():
    """a Selkath's cephalic lobe (the left one): from the back of the skull, hanging down behind the neck, broad and flattened"""
    b = G.Build("cephalic_lobes")
    root, n = on_head(selkath, 0.42, 0.10, -0.90, -0.010)
    pts = [tuple(root + Vector(o)) for o in ((0, 0, 0), (0.008, -0.040, -0.018), (0.010, -0.094, -0.020), (0.006, -0.146, -0.008))]
    sweep(b, pts, lambda t: 0.034 * (1 - 0.65 * t ** 1.3), lambda t: 0.019 * (1 - 0.60 * t), side=(1.0, 0.0, 0.0), region=lambda t: BARE)
    return b.finish()

def eye_stalks():
    """a Rakata's eye stalk (the left one): out sideways from the head at the eye's height, its end a cup the code's eye sits in"""
    b = G.Build("eye_stalks")
    root, n = on_head(rakata, 0.92, 0.10, 0.38, -0.006)
    ex, ey, ez, er = EYES["rakata"]
    pts = [tuple(root), (0.078, ey, 0.053), (0.094, ey, 0.059), (ex - 0.005, ey, ez)]
    sweep(b, pts, lambda t: 0.0135 * (1 - 0.15 * t) + 0.0065 * smooth(0.70, 1.0, t), region=lambda t: BARE, seg=12 if HI else 7)
    return b.finish()

METAL, DARK = 4, 5
def mask_keldor():
    """a Kel Dor's goggles and antiox mask (both sides, made whole): a rim round each eye, a plate over the nose and mouth narrowing down past the chin, a breather
    either side of it ending in a tusk, and a hose from each back to the temple"""
    b = G.Build("mask_keldor")
    sweep(b, [(0, 0.004, 0.106), (0, -0.026, 0.116), (0, -0.064, 0.112), (0, -0.100, 0.094), (0, -0.122, 0.080)],
          lambda t: 0.012 + 0.036 * math.sin(math.pi * min(1.0, t * 1.15 + 0.06)) ** 0.8 if t < 0.8 else 0.022 - 0.03 * (t - 0.8), lambda t: 0.017 - 0.006 * t, region=lambda t: METAL)
    sweep(b, [(0, -0.044, 0.127), (0, -0.074, 0.123), (0, -0.098, 0.108)], lambda t: 0.010 - 0.003 * t, lambda t: 0.006, region=lambda t: DARK, seg=8 if HI else 5)
    ex, ey, ez, er = EYES["keldor"]
    for s in (1, -1):
        ring = [(s * ex + (er * 1.05) * math.cos(a), ey + (er * 0.92) * math.sin(a), ez + 0.009 - 0.10 * abs((er * math.cos(a)) * 1.0) * (1 if s * math.cos(a) > 0 else 0.3))
                for a in (2 * math.pi * i / 10 for i in range(11))]
        sweep(b, ring, lambda t: 0.0042, region=lambda t: METAL, side=(0.0, 0.0, 1.0), seg=6 if HI else 4, steps=2 if HI else 1)
        sweep(b, [(s * 0.030, -0.078, 0.104), (s * 0.036, -0.100, 0.100), (s * 0.038, -0.128, 0.094)], lambda t: 0.0155 - 0.002 * t, region=lambda t: METAL)
        sweep(b, [(s * 0.038, -0.126, 0.094), (s * 0.037, -0.152, 0.096), (s * 0.030, -0.182, 0.102)], lambda t: 0.0095 * (1 - 0.82 * t), region=lambda t: DARK, seg=8 if HI else 5)
        sweep(b, [(s * 0.046, -0.112, 0.090), (s * 0.066, -0.110, 0.062), (s * 0.078, -0.082, 0.026), (s * 0.080, -0.052, 0.004)], lambda t: 0.0055, region=lambda t: DARK, seg=8 if HI else 5)
    return b.finish()

PARTS = {"horns_crown": horns_crown, "horns_curl": horns_curl, "horns_sweep": horns_sweep, "head_tentacles": head_tentacles,
         "head_cones": head_cones, "lethorns": lethorns, "horns_tall": horns_tall, "ears_floppy": ears_floppy, "face_tentacles": face_tentacles,
         "tusks_jaw": tusks_jaw, "cephalic_lobes": cephalic_lobes, "eye_stalks": eye_stalks, "mask_keldor": mask_keldor}
# The parts drawn with a head, in its frame (`pair`: this one and its mirror); `horns`: drawn only where the species has horns (the code reads that from the rules
# text: a Chagrian's are a male's). Each part's regions: 0 the skin, 1 horn, 3 fur, 4 metal, 5 dark metal and hose
HEAD_PARTS = {
    "ortolan": [{"name": "ears_floppy", "pair": True}],
    "gotal": [{"name": "head_cones", "pair": True, "horns": True}],
    "selkath": [{"name": "cephalic_lobes", "pair": True}],
    "chagrian": [{"name": "lethorns", "pair": True}, {"name": "horns_tall", "pair": True, "horns": True}],
    "sith": [{"name": "face_tentacles"}],
    "rakata": [{"name": "eye_stalks", "pair": True}],
    "kaleesh": [{"name": "tusks_jaw", "pair": True}],
    "keldor": [{"name": "mask_keldor"}],
}

def manifest():
    out = {k: {"cell": [round(c, 4) for c in CELLS[k]], "eyes": list(EYES[v[1]]), "drops": v[2]} for k, v in HEADS.items()}
    out["aqualish"]["tusks"] = AQUALISH_TUSKS
    for k, parts in HEAD_PARTS.items():
        out[k]["parts"] = parts
    return out

# ---- Headless ------------------------------------------------------------------------------------------------------------------------------
# (2026-11-29: every head is made and exported, so the file is whole; only the heads `--only` names, or whose maps are not in <maps> yet, are baked)
def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    only = ONLY.split(",") if ONLY else []
    have = lambda k: MAPS and all(os.path.exists(os.path.join(MAPS, f"species_{k}_{kind}.png")) for kind in ("normal", "ao", "color"))
    made = [make_head(k, bake=(k in only) if only else not have(k)) for k in HEADS]
    if MAPS and HI:
        atlas()
    made += [PARTS[p]() for p in PARTS]
    os.makedirs(shape.OUT, exist_ok=True)
    with open(os.path.join(shape.OUT, "species.json"), "w") as fh:
        json.dump(manifest(), fh, indent=1)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in made:
        o.select_set(True)
    path = os.path.join(shape.OUT, "species.glb" if HI else "species.lo.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_attributes=True, export_normals=True, export_texcoords=True,
                              export_materials="NONE", export_yup=True, export_apply=False)
    print("SPECIES", path, {o.name: len(o.data.polygons) for o in made})

# ---- Live, in the open Mixar session ---------------------------------------------------------------------------------------------------------
SKIN = {"moncal": (0.62, 0.30, 0.20), "rodian": (0.36, 0.52, 0.30), "trandoshan": (0.42, 0.44, 0.22), "besalisk": (0.52, 0.42, 0.30),
        "sullustan": (0.55, 0.50, 0.47), "toydarian": (0.38, 0.48, 0.52), "duros": (0.22, 0.38, 0.55), "bith": (0.80, 0.68, 0.58),
        "ithorian": (0.40, 0.28, 0.18), "quarren": (0.62, 0.36, 0.30), "kaminoan": (0.85, 0.85, 0.82), "neimoidian": (0.42, 0.48, 0.40),
        "geonosian": (0.50, 0.32, 0.20), "gungan": (0.62, 0.48, 0.32), "aqualish": (0.30, 0.34, 0.30), "nautolan": (0.28, 0.46, 0.34),
        "weequay": (0.50, 0.36, 0.26), "pauan": (0.62, 0.62, 0.62), "nikto": (0.55, 0.22, 0.16), "dug": (0.48, 0.36, 0.30), "abyssin": (0.45, 0.52, 0.30),
        "karkarodon": (0.36, 0.44, 0.52), "pyke": (0.45, 0.52, 0.42), "muun": (0.85, 0.78, 0.76), "gran": (0.62, 0.52, 0.36),
        "talz": (0.16, 0.16, 0.18), "ortolan": (0.45, 0.58, 0.80), "gotal": (0.40, 0.40, 0.38), "selkath": (0.42, 0.55, 0.72), "kubaz": (0.16, 0.20, 0.16),
        "chagrian": (0.22, 0.36, 0.66), "arcona": (0.30, 0.17, 0.11), "sith": (0.58, 0.14, 0.10), "rakata": (0.42, 0.48, 0.40), "kaleesh": (0.70, 0.28, 0.10), "keldor": (0.62, 0.30, 0.18)}
EYECOL = {"moncal": (0.9, 0.55, 0.1), "rodian": (0.05, 0.12, 0.5), "trandoshan": (0.9, 0.55, 0.05), "besalisk": (0.8, 0.7, 0.1),
          "sullustan": (0.01, 0.01, 0.01), "toydarian": (0.02, 0.02, 0.02), "duros": (0.75, 0.08, 0.05), "bith": (0.01, 0.01, 0.01),
          "ithorian": (0.02, 0.02, 0.02), "quarren": (0.2, 0.5, 0.6), "kaminoan": (0.02, 0.02, 0.03), "neimoidian": (0.8, 0.35, 0.1),
          "geonosian": (0.15, 0.08, 0.05), "gungan": (0.9, 0.6, 0.1), "aqualish": (0.01, 0.01, 0.01), "nautolan": (0.01, 0.01, 0.01),
          "weequay": (0.05, 0.03, 0.02), "pauan": (0.6, 0.1, 0.05), "nikto": (0.02, 0.02, 0.02), "dug": (0.05, 0.05, 0.02), "abyssin": (0.8, 0.6, 0.1),
          "karkarodon": (0.02, 0.02, 0.02), "pyke": (0.1, 0.1, 0.1), "muun": (0.2, 0.2, 0.25), "gran": (0.1, 0.05, 0.02),
          "talz": (0.02, 0.02, 0.03), "ortolan": (0.02, 0.02, 0.02), "gotal": (0.8, 0.45, 0.1), "selkath": (0.02, 0.02, 0.03), "kubaz": (0.6, 0.05, 0.03),
          "chagrian": (0.02, 0.02, 0.02), "arcona": (0.2, 0.6, 0.25), "sith": (0.9, 0.5, 0.05), "rakata": (0.7, 0.55, 0.1), "kaleesh": (0.85, 0.7, 0.1), "keldor": (0.05, 0.05, 0.06)}

def preview_material(key, skin):
    m = bpy.data.materials.get(f"sp_prev_{key}") or bpy.data.materials.new(f"sp_prev_{key}")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.55
    nt.links.new(bsdf.outputs[0], out.inputs[0])
    def tex(kind):
        p = os.path.join(MAPS, f"species_{key}_{kind}.png")
        if not os.path.exists(p):
            return None
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = bpy.data.images.load(p, check_existing=True)
        t.image.reload()
        t.image.colorspace_settings.name = "Non-Color"
        return t
    col, ao, nor = tex("color"), tex("ao"), tex("normal")
    rgb = nt.nodes.new("ShaderNodeRGB")
    rgb.outputs[0].default_value = (*skin, 1.0)
    mul = nt.nodes.new("ShaderNodeMix")
    mul.data_type = "RGBA"
    mul.blend_type = "MULTIPLY"
    mul.inputs[0].default_value = 1.0
    nt.links.new(rgb.outputs[0], mul.inputs[6])
    if col:
        nt.links.new(col.outputs[0], mul.inputs[7])
    last = mul.outputs[2]
    if ao:
        mul2 = nt.nodes.new("ShaderNodeMix")
        mul2.data_type = "RGBA"
        mul2.blend_type = "MULTIPLY"
        mul2.inputs[0].default_value = 1.0
        nt.links.new(last, mul2.inputs[6])
        nt.links.new(ao.outputs[0], mul2.inputs[7])
        last = mul2.outputs[2]
    nt.links.new(last, bsdf.inputs["Base Color"])
    if nor:
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(nor.outputs[0], nm.inputs["Color"])
        nt.links.new(nm.outputs[0], bsdf.inputs["Normal"])
    return m

def flat_material(name, rgb, rough=0.4, emit=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return m

def ref_plane(slug, at, coll):
    path = os.path.join(REPO, "tools", "refs", "species", slug, "databank.jpeg")
    if not os.path.exists(path):
        return
    img = bpy.data.images.load(path, check_existing=True)
    w, h = img.size
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=at, rotation=(math.pi / 2, 0, 0))
    pl = bpy.context.active_object
    pl.name = f"sp_ref_{slug}"
    pl.scale = (0.36 * w / h, 0.36, 1)
    for c in pl.users_collection:
        c.objects.unlink(pl)
    coll.objects.link(pl)
    m = bpy.data.materials.new(f"sp_ref_{slug}")
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    t = nt.nodes.new("ShaderNodeTexImage")
    t.image = img
    e = nt.nodes.new("ShaderNodeEmission")
    o = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(t.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], o.inputs[0])
    pl.data.materials.append(m)

HIDDEN = []

def live():
    import builtins
    scn = bpy.context.scene
    keep = (scn.render.engine, scn.camera, scn.render.resolution_x, scn.render.resolution_y, scn.render.filepath)
    coll = bpy.data.collections.get("claude_species")
    if coll:
        for o in list(coll.objects):
            bpy.data.objects.remove(o, do_unlink=True)
    else:
        coll = bpy.data.collections.new("claude_species")
        scn.collection.children.link(coll)
    layer = bpy.context.view_layer.layer_collection.children[coll.name]
    bpy.context.view_layer.active_layer_collection = layer
    keys = [k for k in HEADS if not ONLY or k in ONLY.split(",")]
    base = Vector((0, 30, 0))           # (well away from the architecture row)
    hidden = [o for o in scn.objects if o.name not in coll.objects and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    HIDDEN[:] = hidden
    log = {}
    for i, key in enumerate(keys):
        at = base + Vector((i * 2.0, 0, 0))
        low = make_head(key, at)
        log[key] = sum(len(p.vertices) - 2 for p in low.data.polygons)
        low.data.materials.append(preview_material(key, SKIN[key]))
        spec_eyes = EYES[HEADS[key][1]]
        ex, ey, ez, r = spec_eyes[:4]
        # (a pair, and a third between them where the spec has eight numbers, or a second pair where its x is not 0)
        more = [(1, tuple(spec_eyes[4:8]))] + ([(-1, tuple(spec_eyes[4:8]))] if spec_eyes[4] != 0 else []) if len(spec_eyes) >= 8 else []
        for s, (ex, ey, ez, r) in [(1, (ex, ey, ez, r)), (-1, (ex, ey, ez, r))] + more:
            bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=at + P(s * ex, ey, ez), segments=16, ring_count=10)
            e = bpy.context.active_object
            e.name = f"sp_eye_{key}_{s}"
            e.data.materials.append(flat_material(f"sp_eye_{key}", EYECOL[key], 0.08))
            bpy.ops.object.shade_smooth()
        ref_plane(HEADS[key][3], at + Vector((0.0, 0.3, -0.9)), coll)   # (below the head, out of its shots)
    parts = {}
    for i, (name, fn) in enumerate(PARTS.items()):
        ob = fn()
        parts[name] = len(ob.data.polygons)
        at = base + Vector((i * 2.0, 2.5, 0))
        ob.location = at
        ob.data.materials.append(flat_material({"horns_crown": "sp_horn", "horns_curl": "sp_horn_dark", "horns_sweep": "sp_horn"}.get(name, "sp_tent"),
                                               {"horns_crown": (0.75, 0.68, 0.55), "horns_curl": (0.16, 0.13, 0.11), "horns_sweep": (0.55, 0.42, 0.32)}.get(name, (0.25, 0.45, 0.30)), 0.5))
        # (on a person's head, for scale)
        hd = H.head_mesh(f"sp_base_{name}", 0.0, 30, 40, 0)
        hd.location = at
        hd.data.materials.clear()
        hd.data.materials.append(flat_material("sp_skin_base", (0.55, 0.20, 0.15) if name == "horns_crown" else (0.65, 0.45, 0.40) if name != "head_tentacles" else (0.30, 0.55, 0.35), 0.6))
        if name in ("horns_curl", "horns_sweep"):
            m = bpy.data.objects.new(name + "_r", ob.data)
            coll.objects.link(m)
            m.location = at
            m.scale = (-1, 1, 1)
    # a light and a camera of its own for the look
    span = (len(keys) - 1) * 2.0
    for nm, loc, en in (("sp_key", (span / 2 + 1.2, 28.4, 1.4), 120), ("sp_fill", (-1.2, 28.8, 0.3), 35), ("sp_rim", (span / 2, 31.5, 1.0), 60)):
        l = bpy.data.objects.get(nm) or bpy.data.objects.new(nm, bpy.data.lights.new(nm, "AREA"))
        if nm not in coll.objects:
            coll.objects.link(l)
        l.location = loc
        l.data.energy = en
        l.data.size = 1.5
        l.data.size = 3.0
        l.rotation_euler = (Vector((span / 2, 30, -0.3)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    shots = []
    for i, key in enumerate(keys):
        at = base + Vector((i * 2.0, 0, 0))
        # (a three-quarter view from its right and a profile, each close)
        for tag, yaw in (("34", 0.70), ("side", 1.5708)):
            shots.append((f"species-{key}-{tag}", at + Vector((0, 0, -0.005)), at + Vector((0.78 * math.sin(yaw), -0.78 * math.cos(yaw), 0.08)), 0))
    for i, name in enumerate(PARTS):
        at = base + Vector((i * 2.0, 2.5, 0))
        shots.append((f"species-{name}", at + Vector((0, 0.02, 0.0)), at + Vector((0.72 * math.sin(0.75), -0.72 * math.cos(0.75), 0.16)), 0))
    cam = bpy.data.objects.get("sp_cam") or bpy.data.objects.new("sp_cam", bpy.data.cameras.new("sp_cam"))
    if cam.name not in coll.objects:
        coll.objects.link(cam)
    scn.camera = cam
    cam.data.lens = 85
    scn.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE"
    scn.render.resolution_x, scn.render.resolution_y = 640, 640
    outdir = os.path.join(REPO, "tools", "refs", "cache")
    for name, look_at, from_, ortho in shots:
        cam.location = from_
        cam.rotation_euler = (look_at - from_).to_track_quat("-Z", "Y").to_euler()
        scn.render.filepath = os.path.join(outdir, name + ".png")
        bpy.ops.render.render(write_still=True)
    for o in hidden:
        o.hide_render = False
    scn.render.engine, scn.camera, scn.render.resolution_x, scn.render.resolution_y, scn.render.filepath = keep
    with open(os.path.join(outdir, "species-live.log"), "w") as fh:
        fh.write(json.dumps({"heads": log, "parts": parts}) + "\n")
    print("SPECIES LIVE", log, parts)

def export_live():
    """the export from the open Mixar session (builtins.SPECIES_EXPORT = True): the low heads (no bake: the maps baked by the live runs are in
    tools/refs/cache/species and tools/build-species-textures.py lays them out) and the parts, built in a collection of their own at the origin,
    written to client/public/figures/species.glb with shared/art/speciesHeads.json, and removed again"""
    global MAPS
    keep_maps, MAPS = MAPS, None
    coll = bpy.data.collections.new("claude_species_export")
    bpy.context.scene.collection.children.link(coll)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[coll.name]
    # (the live review's objects keep these names: they step aside, so that the exported meshes are named exactly what the game looks for)
    for name in [f"sphead_{k}" for k in HEADS] + list(PARTS):
        ob = bpy.data.objects.get(name)
        if ob:
            ob.name = name + "_review"
    try:
        made = [make_head(k) for k in HEADS] + [fn() for fn in PARTS.values()]
        bad = [o.name for o in made if o.name not in [f"sphead_{k}" for k in HEADS] + list(PARTS)]
        if bad:
            raise RuntimeError(f"species export: unexpected names {bad}")
        for o in bpy.context.selected_objects:
            o.select_set(False)
        for o in made:
            o.select_set(True)
        path = os.path.join(REPO, "client", "public", "figures", "species.glb")
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_attributes=True, export_normals=True, export_texcoords=True,
                                  export_materials="NONE", export_yup=True, export_apply=False)
        with open(os.path.join(REPO, "shared", "art", "speciesHeads.json"), "w") as fh:
            json.dump(manifest(), fh, indent=1)
        tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in made}
        with open(os.path.join(REPO, "tools", "refs", "cache", "species-export.log"), "w") as fh:
            json.dump(tris, fh)
        print("SPECIES EXPORT", path, tris)
    finally:
        for o in list(coll.objects):
            bpy.data.objects.remove(o, do_unlink=True)
        bpy.data.collections.remove(coll)
        MAPS = keep_maps

if __name__ == "__main__":
    import builtins as _b
    if LIVE and getattr(_b, "SPECIES_EXPORT", False):
        _b.SPECIES_EXPORT = False
        export_live()
    elif LIVE:
        try:
            live()
        finally:
            # (whatever happens, the rest of the scene is shown again)
            for o in HIDDEN:
                try:
                    o.hide_render = False
                except ReferenceError:
                    pass
    else:
        main()
