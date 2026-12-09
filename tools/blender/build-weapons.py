# The hand-held weapons of the game, built whole (2026-11-05; the user: "weapon models need to be refactored so that characters handle them correctly, and that weapon
# components are assembled properly without floating parts ... scopes of various zoom levels as attachments for relevant weapons"), and each one its own (2026-12-07;
# the user: "the hand held weapons all look very similar - we need to overhaul and improve the aesthetic of these weapons so they have distinct appearance").
# A gun is one anatomy (a grip, a receiver on it, a barrel through its shroud, an emitter at the muzzle, a cell, a stock into the receiver's rear, a rail and sights),
# each piece sunk into its neighbour, with the parts that say what it is: an ion gun's coils, a disruptor's prongs, an incinerator's nozzle and fuel tank, a cryo gun's
# coolant and frosted cone, a lightning gun's fork, a sonic gun's dish, a radiation gun's lit core, a slugthrower's slide, cylinder or wooden stock, a switch gun's two
# barrels, a railgun's rails, a launcher's tube. The blades and hafted weapons the same way: a handle, a guard and a blade with its humming edge; a haft and its head.
#   blender --background --python tools/blender/build-weapons.py -- <out-dir> [--lo] [--preview <dir>] [--only names]
# writes <out-dir>/weapons.glb (weapons.lo.glb) and shared/art/weaponKit.json: the meshes `gun_<design>`, `melee_<design>` and `scope_<name>`, each with `_REGION` per vertex
#   guns, blades: 0 frame (a blade's fittings), 1 polymer (grip, stock, handguard; a handle's wrap), 2 steel (barrel, rail, sights; a blade), 3 glow (cells, emitters, a
#                 humming edge), 4 dark (glass, holes, slots), 5 the family's own colour (panels, bands, tanks), 6 wood
#   scopes:       0 body, 1 rings and mounts, 2 turrets, 3 glow (a reticle dot), 4 lenses
# and `_AO` per vertex. weaponKit.json gives each its sockets, box and triangles, its family (the code paints it by that: client/src/components/Map/interiors/weapons.ts),
# its size (how large it is drawn) and the scope it always carries. The code's axes (y up, +z the way the muzzle or point is); a model's origin is the middle of its box.
# Original shapes: CC0.
import bpy, bmesh, math, os, sys, json, importlib.util
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from shape import P, HI, OUT, occlusion

def arg(name):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None
PREVIEW = arg("--preview")
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

_spec = importlib.util.spec_from_file_location("build_gear", os.path.join(HERE, "build-gear.py"))
gear = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gear)

QUADS = (((-1, -1, -1), (-1, 1, -1), (-1, 1, 1), (-1, -1, 1)), ((1, -1, -1), (1, -1, 1), (1, 1, 1), (1, 1, -1)), ((-1, -1, -1), (-1, -1, 1), (1, -1, 1), (1, -1, -1)),
         ((-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1)), ((-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1)), ((-1, -1, 1), (-1, 1, 1), (1, 1, 1), (1, -1, 1)))
TAU = 2 * math.pi

def tx(c, p, tilt):
    """a point given in a box's own frame (turned about x through its centre c by `tilt`, as `rb` turns it) in the design's"""
    cos, sin = math.cos(tilt), math.sin(tilt)
    return (c[0] + p[0], c[1] + p[1] * cos - p[2] * sin, c[2] + p[1] * sin + p[2] * cos)

class Gun(gear.Build):
    """gear.Build with a chamfered box, a turned box, a rod between two points, a ring, a blade from its sections, and the finish that welds, takes the box of the whole
    and makes the origin its middle"""
    def rb(self, c, size, region=0, chamfer=None, tilt=0.0):
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        ch = min(hx, hy, hz) * 0.35 if chamfer is None else min(chamfer, min(hx, hy, hz) * 0.9)
        h = (hx, hy, hz)
        place = lambda local: tx(c, local, tilt)
        if not HI or ch < 0.0016:
            # (for a phone, or a chamfer too small to see in a hand: a plain box)
            v = {(i, j, k): self._vert(place((i * hx, j * hy, k * hz)), region) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)}
            for quad in QUADS:
                self._face([v[q] for q in quad], outward=c)
            return
        cache = {}
        def vert(axis, sign, signs):
            key = (axis, sign, tuple(sorted(signs.items())))
            if key not in cache:
                v = [0.0, 0.0, 0.0]
                v[axis] = sign * h[axis]
                for a, s in signs.items():
                    v[a] = s * (h[a] - ch)
                cache[key] = self._vert(place(v), region)
            return cache[key]
        others = lambda a: [b for b in range(3) if b != a]
        for a in range(3):
            b, d = others(a)
            for s in (-1, 1):
                self._face([vert(a, s, {b: -1, d: -1}), vert(a, s, {b: 1, d: -1}), vert(a, s, {b: 1, d: 1}), vert(a, s, {b: -1, d: 1})], outward=c)
        # (the strips along the edges)
        for a in range(3):
            for b in range(a + 1, 3):
                d = 3 - a - b
                for s in (-1, 1):
                    for t in (-1, 1):
                        self._face([vert(a, s, {b: t, d: -1}), vert(a, s, {b: t, d: 1}), vert(b, t, {a: s, d: 1}), vert(b, t, {a: s, d: -1})], outward=c)
        # (the corners)
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    self._face([vert(0, sx, {1: sy, 2: sz}), vert(1, sy, {0: sx, 2: sz}), vert(2, sz, {0: sx, 1: sy})], outward=c)

    def obox(self, c, size, region=0, rx=0.0, ry=0.0, rz=0.0):
        """a plain box turned about its centre (x, then y, then z)"""
        R = Euler((rx, ry, rz), "XYZ").to_matrix()
        hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
        v = {}
        for i in (-1, 1):
            for j in (-1, 1):
                for k in (-1, 1):
                    p = R @ Vector((i * hx, j * hy, k * hz))
                    v[(i, j, k)] = self._vert((c[0] + p.x, c[1] + p.y, c[2] + p.z), region)
        for quad in QUADS:
            self._face([v[q] for q in quad], outward=c)

    def cyl(self, c, axis, r, h, region=0, seg=10, r2=None):
        # (the thinner, the fewer sides: a pin's eight are as round as a barrel's twelve in a hand)
        rm = max(r, r2 or r)
        seg = min(seg, 6 if rm < 0.004 else 8 if rm < 0.008 else 12 if rm < 0.016 else seg)
        super().cyl(c, axis, r, h, region, seg if HI else max(6, seg * 2 // 3), r2)

    def rod(self, p, q, r, region=2, seg=8, r2=None):
        """a round rod from p to q (a cone when `r2`, the radius at q, is given)"""
        r2 = r if r2 is None else r2
        seg = min(seg, 5 if max(r, r2) < 0.003 else 6 if max(r, r2) < 0.006 else seg)
        seg = seg if HI else max(4, seg * 2 // 3)
        p, q = Vector(p), Vector(q)
        T = (q - p).normalized()
        up = Vector((0, 1, 0)) if abs(T.y) < 0.9 else Vector((1, 0, 0))
        N = T.cross(up).normalized()
        B = T.cross(N).normalized()
        around = lambda o, rr: [self._vert(tuple(o + (N * math.cos(TAU * i / seg) + B * math.sin(TAU * i / seg)) * rr), region) for i in range(seg)]
        ra, rq = around(p, r), around(q, r2)
        mid = tuple((p + q) / 2)
        ca, cb = self._vert(tuple(p), region), self._vert(tuple(q), region)
        for i in range(seg):
            j = (i + 1) % seg
            self._face([ra[i], ra[j], rq[j], rq[i]], outward=mid)
            self._face([ra[j], ra[i], ca], outward=mid)
            self._face([rq[i], rq[j], cb], outward=mid)

    def ring(self, c, axis, R, r, region=2, seg=16, seg2=6):
        """a ring (a torus) round `axis` through c, R to the middle of its tube, r the tube's radius"""
        seg, seg2 = min(seg, 12 if R >= 0.02 else 10), min(seg2, 4)
        seg = seg if HI else max(8, seg * 2 // 3)
        seg2 = seg2 if HI else 3
        def at(a, b, rad=r):
            rr, hh = R + rad * math.cos(b), rad * math.sin(b)
            u, w = rr * math.cos(a), rr * math.sin(a)
            return (c[0] + u, c[1] + w, c[2] + hh) if axis == "z" else (c[0] + hh, c[1] + u, c[2] + w) if axis == "x" else (c[0] + u, c[1] + hh, c[2] + w)
        grid = [[self._vert(at(TAU * i / seg, TAU * j / seg2), region) for j in range(seg2)] for i in range(seg)]
        for i in range(seg):
            i2 = (i + 1) % seg
            core = at(TAU * (i + 0.5) / seg, 0, 0)
            for j in range(seg2):
                j2 = (j + 1) % seg2
                self._face([grid[i][j], grid[i2][j], grid[i2][j2], grid[i][j2]], outward=core)

    def blade(self, sections, region=2, along="z", edges=1):
        """a flat blade through its cross sections, each (s, lo, hi, t, back) at `s` along z (or y): the edge at `lo`, the back at `hi` (a second edge when
        `edges` is 2: a diamond), `t` the half thickness at the ridge, `back` the back's (a single-edged blade's back is flat)"""
        rings = []
        for (s, lo, hi, t, back) in sections:
            if edges == 2:
                mid = (lo + hi) / 2
                pts = [(0, lo), (t, mid), (0, hi), (-t, mid)]
            else:
                ym = lo + (hi - lo) * 0.42
                pts = [(0, lo), (t, ym), (back, hi), (-back, hi), (-t, ym)]
            rings.append([self._vert((x, a, s) if along == "z" else (x, s, a), region) for (x, a) in pts])
        k = len(rings[0])
        for ra, rq in zip(rings, rings[1:]):
            for i in range(k):
                j = (i + 1) % k
                self._face([ra[i], ra[j], rq[j], rq[i]])
        for ring, sec in ((rings[0], sections[0]), (rings[-1], sections[-1])):
            s, mid = sec[0], (sec[1] + sec[2]) / 2
            c = self._vert((0, mid, s) if along == "z" else (0, s, mid), region)
            for i in range(k):
                self._face([ring[i], ring[(i + 1) % k], c])

    def finish(self):
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
        # (every piece a closed solid, every face turned outward: a face wound the wrong way is a hole when the model is drawn one-sided)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.collection.objects.link(ob)
        # the middle of the box is the origin (sockets are given in this frame)
        lo = Vector((min(v.co.x for v in me.vertices), min(v.co.y for v in me.vertices), min(v.co.z for v in me.vertices)))
        hi = Vector((max(v.co.x for v in me.vertices), max(v.co.y for v in me.vertices), max(v.co.z for v in me.vertices)))
        self.centre = (lo + hi) / 2
        self.centre.x = 0.0       # (a weapon is the same on both sides: the middle is x = 0)
        for v in me.vertices:
            v.co -= self.centre
        for poly in me.polygons:
            poly.use_smooth = False
        ao = me.attributes.new("_AO", "FLOAT", "POINT")
        res = occlusion([(ob, Matrix.Identity(4))], 36 if HI else 18)
        for i, val in enumerate(next(iter(res.values()))):
            ao.data[i].value = val
        return ob

    def at(self, p):
        """a point in the design's frame in the model's frame (the origin the middle of its box), and in the code's axes"""
        c = self.centre
        # (Blender's (x, y, z) is the code's (x, z, -y): the code's point p is Blender's (p.x, -p.z, p.y))
        return [round(p[0] - c.x, 4), round(p[1] - c.z, 4), round(p[2] + c.y, 4)]

# ---- A gun's parts ------------------------------------------------------------------------------------------------------------------------------
# The design's frame: the origin the middle of the pistol grip, y up, +z the muzzle, metres. Each part reads the design `d` and the points `f` the parts before it set
# (the receiver's ends z0 and z1 and its top, the barrel's axis `by` and radius `br`, the muzzle `zm`), and sets those the parts after it need.

def part_grip(g, d, f):
    style = d.get("grip", "plain")
    gw, gl, gd, ga = d.get("gw", 0.030), d.get("gl", 0.108), d.get("gd", 0.036), d.get("ga", 0.28)
    region = 6 if d.get("wood_grip") else 1
    c = (0, 0.010 - gl / 2, -0.004)
    f.update(grip_sock=(0, 0.010 - gl * 0.463, -0.004), gl=gl, ga=ga, gw=gw, gc=c)
    if style == "bird":
        # a revolver's: the lower third curving back
        g.rb((0, c[1] + gl * 0.16, c[2]), (gw, gl * 0.7, gd), region, 0.003, tilt=ga)
        g.rb(tx((0, c[1] + gl * 0.16, c[2]), (0, -gl * 0.42, -gd * 0.18), ga), (gw * 0.98, gl * 0.36, gd * 1.1), region, 0.005, tilt=ga + 0.5)
    else:
        g.rb(c, (gw, gl, gd), region, 0.003, tilt=ga)
    if style == "finger" and HI:
        for i in range(3):
            g.rb(tx(c, (0, gl * (0.2 - i * 0.2), gd / 2 - 0.001), ga), (gw * 0.94, 0.011, 0.008), region, 0.002, tilt=ga)
    if style == "pommel":
        g.cyl(tx(c, (0, -gl / 2 + 0.004, 0), ga), "x", gd * 0.45, gw * 1.08, 2, 10)

def part_body(g, d, f):
    kind = d.get("body", "box")
    rl, rh, rw = d["rl"], d["rh"], d["rw"]
    rear = d.get("rear", 0.075)
    z0, z1 = -rear, -rear + rl
    zc = (z0 + z1) / 2
    ch = min(0.004, rw * 0.14)
    f.update(z0=z0, z1=z1, zc=zc, rl=rl, rh=rh, rw=rw, body=kind)
    if kind == "box":
        ry = 0.003 + rh / 2
        g.rb((0, ry, zc), (rw, rh, rl), 0, ch)
        g.rb((0, ry + rh / 2 + 0.002, zc + 0.01), (rw * 0.62, 0.008, rl * 0.78), 2, 0.0015)
        f.update(top=ry + rh / 2 + 0.006, by=0.003 + rh * 0.60)
    elif kind == "slab":
        # angular: a cowl sloping down to the front, panels of the family's colour on the sides, a strip of steel on top
        ry = 0.003 + rh / 2
        g.rb((0, ry, zc), (rw, rh, rl), 0, ch)
        g.rb((0, ry + rh * 0.04, z1 + 0.006), (rw * 0.88, rh * 0.82, 0.05), 0, ch, tilt=0.4)
        for s in (-1, 1):
            g.box((s * (rw / 2 + 0.0007), ry + rh * 0.08, zc - rl * 0.06), (0.002, rh * 0.46, rl * 0.56), 5)
        g.rb((0, 0.003 + rh + 0.0015, zc - rl * 0.05), (rw * 0.46, 0.006, rl * 0.62), 2, 0.0015)
        f.update(top=0.003 + rh + 0.0045, by=0.003 + rh * 0.62)
    elif kind == "tube":
        # a round receiver with rows of cooling holes, ringed at its ends, the trigger group's housing under it
        r = rh / 2
        cy = 0.003 + r * 0.9
        g.cyl((0, cy, zc), "z", r, rl, 0, 16)
        for z in (z0 + 0.008, z1 - 0.008):
            g.cyl((0, cy, z), "z", r * 1.08, 0.014, 2, 16)
        g.rb((0, 0.003 + r * 0.05, z0 + rl * 0.45), (rw * 0.7, r * 1.2, rl * 0.5), 0, 0.0025)
        if HI:
            n = max(2, int(rl / 0.03))
            for i in range(n):
                z = z0 + 0.032 + i * (rl - 0.064) / max(1, n - 1)
                for s in (-1, 1):
                    g.box((s * r * 0.93, cy + r * 0.22, z), (r * 0.22, r * 0.34, 0.010), 4)
        f.update(top=cy + r, by=cy)
    elif kind == "round":
        # a capsule: narrow at the back, a band of the family's colour round it, closing at the front over the barrel
        r = rh / 2
        cy = 0.003 + r * 0.92
        g.cyl((0, cy, zc), "z", r, rl * 0.66, 0, 16)
        g.cyl((0, cy, z0 + rl * 0.1), "z", r * 0.52, rl * 0.2, 0, 16, r2=r * 0.995)
        g.cyl((0, cy, z1 - rl * 0.1), "z", r * 0.995, rl * 0.2, 0, 16, r2=r * 0.6)
        g.cyl((0, cy, zc + rl * 0.1), "z", r * 1.05, rl * 0.12, 5, 16)
        g.rb((0, 0.003 + r * 0.12, z0 + rl * 0.44), (rw * 0.62, r * 1.1, rl * 0.42), 1, 0.003)
        f.update(top=cy + r, by=cy)
    elif kind == "slide":
        # a slug pistol: the frame below, the slide the length of the gun above it, grooved at the back, the port on the right
        g.rb((0, 0.003 + rh * 0.22, zc + rl * 0.04), (rw * 0.9, rh * 0.48, rl * 0.84), 1, 0.002)
        sy = 0.003 + rh * 0.68
        g.rb((0, sy, zc), (rw, rh * 0.62, rl), 0, 0.0028)
        if HI:
            for i in range(5):
                for s in (-1, 1):
                    g.box((s * (rw / 2 + 0.0002), sy + rh * 0.02, z0 + 0.010 + i * 0.0068), (0.0016, rh * 0.42, 0.0032), 4)
        g.box((-(rw / 2 + 0.0002), sy + rh * 0.08, zc + rl * 0.12), (0.0016, rh * 0.26, rl * 0.18), 4)
        f.update(top=sy + rh * 0.31, by=sy)
    elif kind == "revolver":
        # a frame round a fluted cylinder above the trigger, a top strap, the hammer at the back; the barrel leaves the frame at the top chamber
        ry = 0.003 + rh / 2
        by = 0.003 + rh * 0.74
        cr = rh * 0.40
        cy = by - cr * 0.62
        g.rb((0, ry, zc), (rw * 0.62, rh, rl), 0, 0.002)
        g.rb((0, by + cr * 0.12, zc), (rw * 0.72, rh * 0.22, rl * 1.0), 0, 0.002)
        cz, cl = z0 + rl * 0.5, rl * 0.36
        g.cyl((0, cy, cz), "z", cr, cl, 2, 14)
        if HI:
            for i in range(6):
                a = math.pi / 6 + i * math.pi / 3
                g.rod((cr * 0.97 * math.cos(a), cy + cr * 0.97 * math.sin(a), cz - cl * 0.34), (cr * 0.97 * math.cos(a), cy + cr * 0.97 * math.sin(a), cz + cl * 0.34), cr * 0.16, 4, 5)
        g.rb((0, by + rh * 0.26, z0 + 0.006), (0.008, 0.022, 0.014), 2, 0.001, tilt=-0.6)
        f.update(top=by + cr * 0.12 + rh * 0.11, by=by)
    elif kind == "launcher":
        # the tube is the gun: ringed at both ends, flared at the back, on a mount over the grip
        r = d.get("tube_r", 0.045)
        cy = 0.003 + r * 0.8
        g.cyl((0, cy, zc), "z", r, rl, 0, 18)
        g.cyl((0, cy, z1 - 0.012), "z", r * 1.12, 0.034, 2, 18)
        g.cyl((0, cy, z0 + 0.014), "z", r * 1.1, 0.03, 2, 18)
        if d.get("flare", True):
            g.cyl((0, cy, z0 - 0.022), "z", r * 1.32, 0.05, 1, 18, r2=r * 1.02)
        g.rb((0, 0.003 + r * 0.05, 0.01), (0.03, r * 0.5, 0.11), 0, 0.002)
        f.update(top=cy + r, by=cy, tube_r=r)

def part_trigger(g, d, f):
    if d.get("trigger", True):
        g.tube([(0, 0.004, 0.015), (0, -0.026, 0.026), (0, -0.032, 0.052), (0, -0.012, 0.070), (0, 0.004, 0.072)], 0.0036, 0, 5)
        g.rb((0, -0.012, 0.030), (0.006, 0.026, 0.010), 2, 0.001, tilt=-0.2)

def part_barrel(g, d, f):
    kind = d.get("barrel", "none" if f["body"] == "launcher" else "plain")
    bl, br = d.get("bl", 0.1), d.get("br", 0.009)
    by, z1 = f["by"], f["z1"]
    zb0 = z1 - 0.012
    zb1 = zb0 + bl
    zc = (zb0 + zb1) / 2
    f.update(br=br, bl=bl, zb0=zb0, zb1=zb1, zm=zb1, under=by - (f["tube_r"] if f["body"] == "launcher" else br), barrel=kind)
    if kind in ("plain", "hex"):
        g.cyl((0, by, zc), "z", br, bl, 2, 6 if kind == "hex" else 12)
    elif kind == "twin":
        # side by side, a rib between them
        for s in (-1, 1):
            g.cyl((s * br * 1.02, by, zc), "z", br, bl, 2, 10)
        g.box((0, by + br * 0.8, zc), (br * 0.6, br * 0.5, bl * 0.98), 2)
    elif kind == "overunder":
        # one over the other, a web between them
        g.cyl((0, by + br * 1.05, zc), "z", br, bl, 2, 10)
        g.cyl((0, by - br * 1.05, zc - bl * 0.04), "z", br * 0.9, bl * 0.92, 2, 10)
        g.box((0, by, zc - bl * 0.05), (br * 0.8, br * 1.6, bl * 0.86), 0)
        f["under"] = by - br * 1.95
    elif kind == "rotary":
        # a ring of barrels round a spindle, held by clamps
        n = d.get("n", 6)
        rr = br * 2.0
        for i in range(n):
            a = math.pi / 2 + i * TAU / n
            g.cyl((rr * math.cos(a), by + rr * math.sin(a), zc), "z", br * 0.72, bl, 2, 8)
        g.cyl((0, by, zc), "z", br * 0.9, bl * 0.98, 0, 8)
        for z in (zb0 + 0.02, zc, zb1 - 0.012):
            g.cyl((0, by, z), "z", rr + br * 0.95, 0.012, 0, 14)
        f["under"] = by - rr - br * 0.95
    elif kind == "cluster":
        # seven short barrels in a hexagon, in a housing over their back half
        rr = br * 2.05
        for k in range(7):
            x, y = (0.0, 0.0) if k == 6 else (rr * math.cos(k * TAU / 6), rr * math.sin(k * TAU / 6))
            g.cyl((x, by + y, zc), "z", br, bl, 2, 8)
        g.cyl((0, by, zb0 + bl * 0.3), "z", rr + br * 1.3, bl * 0.6, 0, 14)
        g.cyl((0, by, zb0 + bl * 0.6), "z", rr + br * 1.45, 0.012, 5, 14)
        f["under"] = by - rr - br * 1.3
    elif kind == "rails":
        # two rails with the lit gap between them, braced by plates
        for s in (-1, 1):
            g.rb((0, by + s * br * 1.5, zc), (br * 2.6, br * 1.1, bl), 2, 0.0015)
        g.rb((0, by, zc), (br * 1.0, br * 1.95, bl * 0.97), 3, 0.0008)
        for i in range(3):
            g.box((0, by, zb0 + 0.03 + i * (bl - 0.06) / 2), (br * 3.2, br * 4.4, 0.012), 0)
        f["under"] = by - br * 2.2

def part_shroud(g, d, f):
    kind = d.get("shroud")
    hg = d.get("hg", 0.0)
    if not kind and not hg:
        return
    by, br, bl, z1 = f["by"], f["br"], f["bl"], f["z1"]
    sl = min(d.get("sl", max(hg, bl * 0.6)), bl)
    sr = d.get("sr", br * 1.9)
    zs0 = z1 - 0.012
    zs1 = zs0 + sl
    zc = (zs0 + zs1) / 2
    # the shroud's solid core, above and below the barrel, which a front sight, a foregrip and a strap meet (open fins, plates, coils and discs leave gaps
    # between them: what stands out furthest below, `clear`, is what a tank hangs under)
    top_r = {"fins": sr * 0.8, "radiators": sr * 0.75, "coils": br * 1.35, "caps": br * 1.25, "lenses": sr * 0.9, "wood": br}.get(kind, sr)
    low_r = {"fins": sr * 0.8, "radiators": sr * 0.75, "coils": br * 1.35, "caps": br * 1.25, "lenses": sr * 0.9, "wood": sr * 1.15}.get(kind, sr)
    out_r = {"fins": sr * 1.3, "radiators": sr * 1.7, "coils": sr * 1.1, "caps": sr * 1.2, "lenses": sr * 1.15}.get(kind, low_r)
    f.update(sl=sl, sr=sr, zs1=zs1, shroud_top=by + top_r, under=min(f["under"], by - low_r), clear=min(f["under"], by - out_r))
    if kind == "perforated" or kind == "jacket":
        # a round jacket with rows of holes (a jacket's fewer and larger)
        g.cyl((0, by, zc), "z", sr, sl, 0, 14)
        g.cyl((0, by, zs1 - 0.004), "z", sr * 1.08, 0.008, 2, 14)
        if HI:
            step = 0.024 if kind == "perforated" else 0.034
            hole = sr * (0.24 if kind == "perforated" else 0.36)
            n = max(2, int((sl - 0.03) / step))
            for i in range(n):
                z = zs0 + 0.02 + i * (sl - 0.035) / max(1, n - 1)
                for s in (-1, 1):
                    g.cyl((s * sr * 0.97, by, z), "x", hole, sr * 0.12, 4, 6)
                if kind == "perforated":
                    g.cyl((0, by + sr * 0.97, z), "y", hole, sr * 0.12, 4, 6)
    elif kind == "ribbed":
        g.cyl((0, by, zc), "z", sr, sl, 1, 12)
        for i in range(7 if HI else 3):
            g.cyl((0, by, zs0 + 0.02 + i * (sl - 0.03) / (6 if HI else 2)), "z", sr * 1.12, 0.006, 2, 12)
    elif kind == "fins":
        g.cyl((0, by, zc), "z", sr * 0.8, sl, 0, 12)
        n = 9 if HI else 4
        for i in range(n):
            g.rb((0, by, zs0 + 0.02 + i * (sl - 0.03) / (n - 1)), (sr * 2.6, sr * 2.6, 0.005), 2, 0.001)
    elif kind == "radiators":
        # (cryo) flat plates above and below the barrel, a stack of them along it
        g.cyl((0, by, zc), "z", sr * 0.75, sl, 0, 12)
        n = 8 if HI else 4
        for i in range(n):
            g.rb((0, by, zs0 + 0.018 + i * (sl - 0.03) / (n - 1)), (sr * 1.2, sr * 3.4, 0.004), 2, 0.0008)
    elif kind == "vents" or (not kind and hg):
        # a handguard with lit slots along its sides
        g.rb((0, by, zc), (sr * 2, sr * 2, sl), 1, 0.004)
        if HI:
            for i in range(5):
                z = zs0 + 0.025 + i * (sl - 0.05) / 4
                for s in (-1, 1):
                    g.rb((s * (sr + 0.0003), by, z), (0.002, sr * 0.9, 0.012), 3, 0.0004)
    elif kind == "wood":
        # (a slugthrower) a wooden forend cradling the barrel from below, a steel band round its front
        g.rb((0, by - sr * 0.35, zc), (sr * 2.1, sr * 1.7, sl), 6, 0.004)
        g.rb((0, by - sr * 0.3, zs1 - 0.03), (sr * 2.2, sr * 1.9, 0.010), 2, 0.0015)
    elif kind == "sleeve":
        # a square sleeve with dark slots
        g.rb((0, by, zc), (sr * 2.1, sr * 2.1, sl), 0, 0.003)
        if HI:
            for i in range(4):
                for s in (-1, 1):
                    g.box((s * (sr * 1.05 + 0.0002), by, zs0 + 0.018 + i * (sl - 0.03) / 3), (0.0016, sr * 1.1, 0.008), 4)
    elif kind == "suppressor":
        # a fat smooth can over the barrel's end, longer than the barrel
        zf = f["zb1"] + 0.03
        za = zf - sl
        g.cyl((0, by, (za + zf) / 2), "z", sr, zf - za, 0, 16)
        g.cyl((0, by, za + 0.006), "z", sr * 1.06, 0.012, 2, 16)
        g.cyl((0, by, zf - 0.006), "z", sr * 1.06, 0.012, 2, 16)
        f.update(zm=zf, zs1=zf)
    elif kind == "coils":
        # (ion) coils of the family's colour round a lit tube, between collars
        g.cyl((0, by, zc), "z", br * 1.35, sl, 3, 12)
        for z in (zs0 + 0.006, zs1 - 0.006):
            g.cyl((0, by, z), "z", sr * 1.12, 0.014, 0, 14)
        n = d.get("n", max(2, int(sl / 0.038)))
        for i in range(n):
            g.ring((0, by, zs0 + 0.02 + i * (sl - 0.04) / max(1, n - 1)), "z", sr * 0.82, sr * 0.28, 5, 16, 5)
    elif kind == "caps":
        # (lightning) capacitor discs of the family's colour along a lit core, with a copper coil
        g.cyl((0, by, zc), "z", br * 1.25, sl, 3, 10)
        n = d.get("n", max(2, int(sl / 0.035)))
        for i in range(n):
            g.cyl((0, by, zs0 + 0.016 + i * (sl - 0.03) / max(1, n - 1)), "z", sr * 1.2, 0.008, 5, 14)
        g.cyl((0, by, zs0 + 0.006), "z", sr * 0.9, 0.014, 0, 14)
    elif kind == "lenses":
        # (beam) a focusing tube: dark glass rings between steel collars
        g.cyl((0, by, zc), "z", sr * 0.9, sl, 0, 14)
        n = d.get("n", 3)
        for i in range(n):
            z = zs0 + 0.03 + i * (sl - 0.06) / max(1, n - 1)
            g.cyl((0, by, z), "z", sr * 1.15, 0.016, 4, 16)
            g.cyl((0, by, z - 0.011), "z", sr * 1.08, 0.006, 2, 16)
            g.cyl((0, by, z + 0.011), "z", sr * 1.08, 0.006, 2, 16)

def part_muzzle(g, d, f):
    kind = d.get("muzzle", "ring")
    by, br, zm = f["by"], f["br"], f["zm"]
    if kind == "ring":
        g.cyl((0, by, zm), "z", br * 1.45, 0.018, 2, 12)
        g.cyl((0, by, zm + 0.0095), "z", br * 0.55, 0.002, 3, 8)
        f["zm"] = zm + 0.01
    elif kind == "brake":
        g.rb((0, by, zm), (br * 3.2, br * 2.6, 0.03), 2, 0.0025)
        for i in range(3):
            g.rb((0, by + br * 1.3, zm - 0.008 + i * 0.009), (br * 1.2, 0.003, 0.004), 1, 0.0008)
        g.cyl((0, by, zm + 0.0155), "z", br * 0.55, 0.002, 3, 8)
        f["zm"] = zm + 0.016
    elif kind == "cone":
        g.cyl((0, by, zm), "z", br * 1.1, 0.03, 2, 12, r2=br * 2.1)
        g.cyl((0, by, zm + 0.013), "z", br * 1.2, 0.002, 3, 10)
        f["zm"] = zm + 0.015
    elif kind == "flash":
        # a flash hider: a can with slots, its lit bore deep inside
        g.cyl((0, by, zm + 0.008), "z", br * 1.5, 0.04, 0, 12)
        for k in range(4 if HI else 2):
            a = math.pi / 4 + k * math.pi / 2
            g.obox((math.cos(a) * br * 1.42, by + math.sin(a) * br * 1.42, zm + 0.014), (br * 0.4, br * 0.55, 0.024), 4, rz=a)
        g.cyl((0, by, zm + 0.027), "z", br * 0.7, 0.002, 3, 8)
        f["zm"] = zm + 0.028
    elif kind == "fork":
        # (lightning) two prongs bowing out and in, lit at their tips
        L = max(0.035, br * 6.5)
        g.cyl((0, by, zm + 0.006), "z", br * 1.8, 0.022, 0, 12)
        for s in (-1, 1):
            g.tube([(s * br * 1.1, by, zm + 0.006), (s * br * 2.5, by, zm + L * 0.45), (s * br * 2.2, by, zm + L * 0.8), (s * br * 1.4, by, zm + L)], br * 0.34, 2, 6)
            g.cyl((s * br * 1.4, by, zm + L), "z", br * 0.5, br * 0.9, 3, 8)
        g.cyl((0, by, zm + 0.018), "z", br * 0.7, 0.004, 3, 8)
        f["zm"] = zm + L
    elif kind == "prongs":
        # (disruptor) three prongs closing round a lit core
        L = max(0.03, br * 6)
        g.cyl((0, by, zm + 0.004), "z", br * 1.9, 0.018, 0, 12)
        for k in range(3):
            a = math.pi / 2 + k * TAU / 3
            c, s_ = math.cos(a), math.sin(a)
            g.tube([(c * br * 1.4, by + s_ * br * 1.4, zm + 0.006), (c * br * 1.95, by + s_ * br * 1.95, zm + L * 0.5), (c * br * 0.9, by + s_ * br * 0.9, zm + L)], br * 0.3, 2, 5)
        g.cyl((0, by, zm + L * 0.42), "z", br * 0.55, L * 0.72, 3, 8)
        f["zm"] = zm + L
    elif kind == "dish":
        # (sonic) a bell opening from the barrel, a lit membrane in it, rings of the family's colour round its rim
        D = br * d.get("dish", 3.8)
        g.cyl((0, by, zm + 0.008), "z", br * 1.25, 0.02, 2, 12)
        g.cyl((0, by, zm + 0.032), "z", br * 1.25, 0.034, 2, 16, r2=D)
        g.cyl((0, by, zm + 0.040), "z", D * 0.8, 0.004, 3, 16)
        g.ring((0, by, zm + 0.046), "z", D, br * 0.32, 5, 18, 5)
        if HI:
            g.ring((0, by, zm + 0.028), "z", br * 1.25 + (D - br * 1.25) * 0.38 + br * 0.1, br * 0.26, 5, 16, 5)
        f["zm"] = zm + 0.048
    elif kind == "nozzle":
        # (incinerator) a flared nozzle with the pilot light on its arm under the mouth
        g.cyl((0, by, zm + 0.004), "z", br * 1.5, 0.016, 2, 12)
        g.cyl((0, by, zm + 0.028), "z", br * 1.3, 0.036, 0, 14, r2=br * 2.3)
        g.cyl((0, by, zm + 0.043), "z", br * 1.7, 0.003, 3, 12)
        py = by - br * 2.6
        g.rb((0, (by + py) / 2, zm + 0.004), (br * 0.8, by - py, 0.012), 0, 0.001)
        g.cyl((0, py, zm + 0.018), "z", br * 0.45, 0.03, 2, 8)
        g.cyl((0, py, zm + 0.035), "z", br * 0.55, 0.006, 3, 8)
        f["zm"] = zm + 0.046
    elif kind == "frost":
        # (cryo) a cone with four fins, a lit ring at its mouth
        g.cyl((0, by, zm + 0.012), "z", br * 1.3, 0.03, 0, 12, r2=br * 1.9)
        for k in range(4):
            a = k * math.pi / 2 + math.pi / 4
            g.obox((math.cos(a) * br * 1.75, by + math.sin(a) * br * 1.75, zm + 0.012), (br * 1.3, 0.0025, 0.028), 2, rz=a)
        g.ring((0, by, zm + 0.027), "z", br * 1.75, br * 0.22, 3, 14, 4)
        f["zm"] = zm + 0.03
    elif kind == "lens":
        # (beam) a lit lens in a steel collar
        g.cyl((0, by, zm + 0.010), "z", br * 2.2, 0.026, 2, 16)
        g.cyl((0, by, zm + 0.0235), "z", br * 1.75, 0.002, 3, 16)
        g.ring((0, by, zm + 0.021), "z", br * 2.15, br * 0.3, 0, 16, 5)
        f["zm"] = zm + 0.024
    elif kind == "bell":
        g.cyl((0, by, zm + 0.008), "z", br * 1.45, 0.022, 2, 12)
        g.cyl((0, by, zm + 0.0195), "z", br * 0.85, 0.002, 4, 10)
        f["zm"] = zm + 0.019
    elif kind == "flat":
        # (scatter) a wide flat emitter, a lit slit across its face
        g.rb((0, by, zm + 0.012), (br * 6.0, br * 1.8, 0.032), 0, 0.002)
        g.rb((0, by, zm + 0.0285), (br * 5.0, br * 0.6, 0.004), 3, 0.0008)
        for s in (-1, 1):
            g.rb((s * br * 3.1, by, zm + 0.012), (br * 0.5, br * 2.6, 0.03), 2, 0.001)
        f["zm"] = zm + 0.029
    elif kind == "tips":
        # (a bo-rifle) two short electro tips beside the muzzle
        g.cyl((0, by, zm + 0.004), "z", br * 1.6, 0.016, 0, 12)
        for s in (-1, 1):
            g.tube([(s * br * 0.9, by, zm + 0.006), (s * br * 1.9, by, zm + 0.024), (s * br * 1.2, by, zm + 0.04)], br * 0.28, 2, 5)
        g.cyl((0, by, zm + 0.02), "z", br * 0.5, 0.03, 3, 8)
        f["zm"] = zm + 0.04
    elif kind == "needles":
        # (needler) a cluster of fine tubes
        g.cyl((0, by, zm + 0.006), "z", br * 1.6, 0.016, 0, 12)
        for k in range(7):
            x, y = (0.0, 0.0) if k == 6 else (br * 0.9 * math.cos(k * TAU / 6), br * 0.9 * math.sin(k * TAU / 6))
            g.cyl((x, by + y, zm + 0.024), "z", br * 0.24, 0.03, 2, 6)
        f["zm"] = zm + 0.039
    elif kind == "comp":
        # (slug) a compensator: a block with ports on top
        g.rb((0, by, zm + 0.010), (f["rw"] * 0.95, br * 2.6, 0.028), 0, 0.002)
        if HI:
            for i in range(3):
                g.box((0, by + br * 1.3, zm + 0.002 + i * 0.008), (br * 1.4, 0.003, 0.0035), 4)
        f["zm"] = zm + 0.024
    elif kind == "crown":
        g.cyl((0, by, zm), "z", br * 1.15, 0.006, 2, 12)
        g.cyl((0, by, zm + 0.0031), "z", br * 0.55, 0.001, 4, 8)
        f["zm"] = zm + 0.003
    elif kind == "mouth":
        # (a launcher) the tube's own mouth, dark within
        r = f["tube_r"]
        g.cyl((0, by, f["z1"] + 0.0045), "z", r * 0.86, 0.002, 4, 16)
        f["zm"] = f["z1"] + 0.005

def part_mag(g, d, f):
    kind = d.get("mag", "grip")
    by, rw, rh, z0, z1, rl = f["by"], f["rw"], f["rh"], f["z0"], f["z1"], f["rl"]
    pistol = d["size"] == "pistol"
    mz = d.get("mz", 0.058 if pistol else 0.095)
    if kind == "grip":
        # a power cell in the grip: a lit slit on each side
        c, gl, gw, ga = f["gc"], f["gl"], f["gw"], f["ga"]
        for s in (-1, 1):
            g.rb((s * (gw / 2 + 0.0004), c[1] - gl * 0.07, c[2] - 0.008), (0.002, gl * 0.55, 0.016), 3, 0.0005, tilt=ga)
    elif kind == "ahead":
        g.rb((0, -0.060, mz), (rw * 0.9, 0.100, 0.046), 0, 0.003)
        for s in (-1, 1):
            g.rb((s * (rw * 0.45 + 0.0004), -0.062, mz), (0.002, 0.070, 0.022), 3, 0.0005)
        g.rb((0, -0.113, mz), (rw * 0.95, 0.008, 0.050), 1, 0.002)
    elif kind == "stick":
        # a long magazine curving forward
        g.rb((0, -0.032, mz), (rw * 0.72, 0.074, 0.036), 0, 0.002, tilt=-0.12)
        g.rb((0, -0.088, mz + 0.016), (rw * 0.72, 0.058, 0.036), 0, 0.002, tilt=-0.42)
    elif kind == "drum":
        # (its top sunk into the receiver's underside)
        g.cyl((0, -0.040, mz), "x", 0.046, rw * 0.95, 0, 14)
        g.cyl((0, -0.040, mz), "x", 0.030, rw * 1.1, 1, 12)
        for s in (-1, 1):
            g.cyl((s * (rw * 1.1 / 2 + 0.0003), -0.040, mz), "x", 0.012, 0.002, 3, 8)
    elif kind == "box":
        # a heavy cell under the receiver, lit windows on its sides
        mz = d.get("mz", z1 - rl * 0.28)
        g.rb((0, -0.046, mz), (rw * 0.92, 0.104, 0.064), 0, 0.003)
        g.rb((0, -0.096, mz), (rw * 0.96, 0.010, 0.068), 1, 0.002)
        for s in (-1, 1):
            g.rb((s * (rw * 0.46 + 0.0004), -0.046, mz), (0.002, 0.05, 0.03), 3, 0.0005)
    elif kind == "side":
        # a cell slotted crosswise into the receiver's left side, lit where it goes in
        y, z = by - rh * 0.1, z0 + rl * 0.62
        g.cyl((rw / 2 + 0.018, y, z), "x", 0.011, 0.05, 0, 12)
        g.cyl((rw / 2 + 0.044, y, z), "x", 0.0125, 0.008, 2, 12)
        g.cyl((rw / 2 + 0.024, y, z), "x", 0.0117, 0.006, 3, 12)
    elif kind == "tube":
        # a tube magazine under the barrel, banded to it at the front
        tr = d.get("tr", f["br"] * 0.9)
        ty = by - f["br"] - tr - 0.002
        tl = f["bl"] * 0.85
        g.cyl((0, ty, z1 - 0.012 + tl / 2), "z", tr, tl, 0, 10)
        g.cyl((0, ty, z1 - 0.012 + tl), "z", tr * 1.1, 0.01, 2, 10)
        g.rb((0, (by + ty) / 2, z1 - 0.012 + tl * 0.92), (f["br"] * 1.4, by - ty + f["br"], 0.01), 2, 0.001)
        f.update(tube_y=ty, tube_r=tr, under=min(f["under"], ty - tr))
    elif kind == "top":
        # a flat pan on top of the receiver
        g.cyl((0, f["top"] + 0.007, f["zc"]), "y", d.get("pan", 0.055), 0.018, 0, 18)
        g.cyl((0, f["top"] + 0.018, f["zc"]), "y", 0.018, 0.008, 2, 10)
        f["top_mag"] = True
    elif kind == "canister":
        # a tank under the barrel (fuel of the family's colour, or lit coolant), banded at its ends and strapped to the barrel
        cr, cl = d.get("cr", 0.014), d.get("cl", 0.12)
        cy = f.get("clear", f["under"]) - cr - 0.003
        cz = z1 + cl / 2 + d.get("cz", -0.005)
        g.cyl((0, cy, cz), "z", cr, cl, d.get("creg", 5), 14)
        for z in (cz - cl / 2, cz + cl / 2):
            g.cyl((0, cy, z), "z", cr * 1.12, 0.012, 2, 14)
        for z in (cz - cl * 0.3, cz + cl * 0.3):
            g.rb((0, (cy + f["under"]) / 2 + 0.002, z), (cr * 0.7, f["under"] - cy + 0.006, 0.008), 0, 0.001)
        f.update(can=(cy, cz, cr, cl), under=cy - cr)
    elif kind == "belt":
        # an ammunition box on the left side and its feed
        g.rb((rw / 2 + 0.028, by - 0.03, z0 + rl * 0.55), (0.05, 0.07, 0.09), 0, 0.003)
        g.rb((rw / 2 + 0.004, by - 0.004, z0 + rl * 0.55), (0.012, 0.02, 0.05), 2, 0.001)
    elif kind == "cell":
        # a lit cell slotted into the right side of the receiver
        g.rb((-(rw / 2 + 0.001), by - rh * 0.18, f["zc"]), (0.006, rh * 0.36, rl * 0.32), 3, 0.001)
        g.rb((-(rw / 2 + 0.0005), by - rh * 0.18, f["zc"]), (0.004, rh * 0.48, rl * 0.38), 2, 0.001)

# A rifle's stock: how far it drops from the bore toward the heel (radians), how tall its butt pad is, and how much longer it is than a design's
# `stl` (the length of pull a hand on the grip and a butt in the shoulder want)
STOCK_DROP = 0.17
BUTT_PAD = 0.13
STOCK_PULL = 0.01
# How far in front of the grip the second hand can be, along the gun (the model's metres): a left arm's reach with the butt in the shoulder
OFF_HAND_REACH = 0.335

def part_stock(g, d, f):
    kind = d.get("stock")
    stl = d.get("stl", 0.17)
    by, z0, top, body = f["by"], f["z0"], f["top"], f["body"]
    if kind in ("fixed", "folding", "thumb"):
        # (2026-12-04, the user: "the angle and size of the weapon stock is undermining the correct head position and arm placement for holding the
        # weapon": the stock ran straight back from the bore to a butt plate 7 cm tall, so the sights stood only 8 cm over the middle of the butt and the
        # head had to come down 12 cm to them, off its neck. As a soldier's rifle is (photographs of marksmen with carbines): the comb runs back from the
        # bore with a drop at the heel (STOCK_DROP), the butt pad is tall (BUTT_PAD, 11 cm) and hangs below the comb, a strut runs from the grip's rear
        # to the pad's toe, and the stock is long enough for the hand on the grip (STOCK_PULL more than the design's): the butt sits in the shoulder with
        # the cheek on the comb and the eye on the sights, the head upright on its neck)
        stl += STOCK_PULL
        sy = by - 0.004
        drop = STOCK_DROP
        sw = 0.026 if kind != "thumb" else 0.030
        zf = z0 + 0.012                                  # the stock's front, sunk into the receiver's rear
        yt0 = sy + 0.017                                 # the comb's line at the front, level with the bore
        zr = zf - stl * math.cos(drop)                   # the heel
        yt1 = yt0 - stl * math.sin(drop)
        g.rb((0, (yt0 + yt1) / 2 - 0.023, (zf + zr) / 2), (sw, 0.046, stl), 1, 0.003, tilt=-drop)
        # the butt pad, its top at the heel, hanging below it
        g.rb((0, yt1 + 0.004 - BUTT_PAD / 2, zr + 0.006), (0.028, BUTT_PAD, 0.020), 1, 0.003, tilt=-drop * 0.4)
        # the strut from the receiver's underside at its rear to the pad's toe (the stock's underside)
        a, b = (0, by - f["rh"] * 0.6 + 0.004, z0 + 0.02), (0, yt1 + 0.004 - BUTT_PAD + 0.014, zr + 0.022)
        sl_ = math.hypot(b[1] - a[1], b[2] - a[2])
        g.rb((0, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), (sw * 0.85, 0.022, sl_), 1, 0.003, tilt=math.atan2(b[1] - a[1], a[2] - b[2]))
        if kind == "folding":
            g.rb((0, (yt0 + yt1) / 2 - 0.019, (zf + zr) / 2), (0.010, 0.060, stl * 0.9), 2, 0.001, tilt=-drop)
        if kind == "thumb":
            # a thumbhole stock: a cheek riser on the comb and a spur down to the grip's rear
            zc = zf - stl * 0.55
            g.rb((0, yt0 - (zf - zc) * math.tan(drop) + 0.006, zc), (0.022, 0.016, stl * 0.5), 1, 0.002, tilt=-drop)
            g.rb((0, -0.030, z0 - 0.020), (0.026, 0.070, 0.030), 1, 0.003, tilt=0.12)
    elif kind == "bullpup":
        g.rb((0, by - f["rh"] * 0.1, z0 - 0.05), (f["rw"] * 0.9, f["rh"] * 0.95, 0.15), 0, 0.003)
        # (its butt pad as tall as a rifle's, hanging from the middle of the receiver's rear)
        g.rb((0, by - f["rh"] * 0.1 - BUTT_PAD / 2 + 0.004, z0 - 0.14), (0.028, BUTT_PAD, 0.03), 1, 0.003)
    elif kind in ("wire", "skeletal"):
        # (as the solid stocks: dropping from the bore toward the heel, to a butt pad as tall as theirs, a little longer than the design's)
        stl += STOCK_PULL
        drop = STOCK_DROP
        zf = z0 + 0.012
        yt0 = by - 0.004
        zr = zf - stl * math.cos(drop)
        yt1 = yt0 - stl * math.sin(drop)
        pad = yt1 + 0.004 - BUTT_PAD / 2
        if kind == "wire":
            # a folding stock of two steel rods to a butt plate
            for s in (-1, 1):
                g.rod((s * 0.010, yt0, zf), (s * 0.010, yt1 - 0.006, zr), 0.0028, 2, 6)
            g.rb((0, pad, zr), (0.030, BUTT_PAD, 0.010), 1, 0.002, tilt=-drop * 0.4)
        else:
            # an open frame: two rods from the receiver's rear to the top and the toe of the butt
            g.rod((0, yt0 + 0.001, zf), (0, yt1 - 0.004, zr + 0.004), 0.0045, 1, 6)
            g.rod((0, by - f["rh"] * 0.6 + 0.008, zf), (0, yt1 + 0.004 - BUTT_PAD + 0.012, zr + 0.004), 0.0045, 1, 6)
            g.rb((0, pad, zr), (0.026, BUTT_PAD, 0.014), 1, 0.003, tilt=-drop * 0.4)
    elif kind == "wood":
        # the wrist from the receiver's rear, the butt dropping and widening to its plate
        g.rb((0, by - 0.014, z0 - stl * 0.3 + 0.012), (0.028, 0.040, stl * 0.64), 6, 0.004, tilt=-0.10)
        g.rb((0, by - 0.032, z0 - stl * 0.72), (0.033, 0.072, stl * 0.52), 6, 0.006, tilt=-0.16)
        g.rb((0, by - 0.034, z0 - stl + 0.005), (0.035, 0.080, 0.012), 1, 0.002, tilt=-0.16)
    elif kind == "pad":
        # a stub to a broad shoulder pad
        g.rb((0, by - 0.006, z0 - stl / 2 + 0.012), (0.030, 0.036, stl), 0, 0.003)
        g.rb((0, by - 0.012, z0 - stl + 0.004), (0.046, 0.10, 0.026), 1, 0.006)
    elif kind == "staff":
        # (a bo-rifle) the staff goes on behind, to a lit tip of its own
        g.cyl((0, by, z0 - stl / 2 + 0.006), "z", 0.010, stl, 1, 10)
        g.cyl((0, by, z0 - stl), "z", 0.013, 0.02, 2, 10)
        for s in (-1, 1):
            g.tube([(s * 0.006, by, z0 - stl - 0.006), (s * 0.014, by, z0 - stl - 0.028), (s * 0.007, by, z0 - stl - 0.048)], 0.0028, 2, 5)
        g.cyl((0, by, z0 - stl - 0.03), "z", 0.0045, 0.03, 3, 6)

def part_sight(g, d, f):
    rail = d.get("rail", 0.0)
    sight = d.get("sight", "iron")
    by, z0, z1, top = f["by"], f["z0"], f["z1"], f["top"]
    rtop = top + 0.004
    rz = d.get("railz", (z0 + z1) / 2 + 0.01)
    if rail:
        g.rb((0, rtop - 0.002, rz), (0.014, 0.006, rail), 2, 0.0012)
        n = int(rail / 0.016) if HI else 0
        for i in range(n):
            g.box((0, rtop + 0.0018, rz - rail / 2 + 0.006 + i * (rail - 0.012) / max(1, n - 1)), (0.016, 0.0016, 0.005), 1)
        rtop += 0.0022
    f.update(rtop=rtop, rz=rz)
    if sight == "iron":
        # the rear sight's two posts sunk into the receiver; the front post on the shroud's core, or the barrel
        for s in (-1, 1):
            g.rb((s * 0.007, top - 0.002, z0 + 0.026), (0.004, 0.016, 0.006), 2, 0.0008)
        zs = f["z1"] - 0.012 + (f["sl"] * 0.8 if f.get("sl") else f["bl"] * 0.75)
        ts = f["shroud_top"] if f.get("sl") else by + f["br"]
        g.rb((0, ts + 0.006, zs), (0.004, 0.016, 0.006), 2, 0.0008)
        f["rtop"] = max(f["rtop"], top + 0.011)
    elif sight == "carry":
        g.tube([(0, rtop - 0.004, z0 + 0.05), (0, rtop + 0.038, z0 + 0.075), (0, rtop + 0.040, (z0 + z1) / 2), (0, rtop + 0.038, z1 - 0.06), (0, rtop - 0.004, z1 - 0.03)], 0.006, 1, 6)
    elif sight == "reflex":
        g.rb((0, rtop + 0.003, rz), (0.022, 0.008, 0.04), 1, 0.0015)
        g.rb((0, rtop + 0.017, rz + 0.010), (0.022, 0.024, 0.006), 0, 0.0015)
        g.box((0, rtop + 0.018, rz + 0.010), (0.016, 0.016, 0.007), 4)
        g.cyl((0, rtop + 0.018, rz + 0.0145), "z", 0.0016, 0.002, 3, 6)
    elif sight == "sensor":
        # (smart) a sensor pod: a dark lens with a lit eye (sunk into the rail: the phone's file has no teeth on it)
        g.rb((0, rtop + 0.008, rz), (0.026, 0.018, 0.056), 0, 0.004)
        g.cyl((0, rtop + 0.011, rz + 0.029), "z", 0.0095, 0.006, 4, 12)
        g.cyl((0, rtop + 0.011, rz + 0.0325), "z", 0.0042, 0.002, 3, 8)

def part_extras(g, d, f):
    by, br, rw, rh, z0, z1, rl, zc, top = f["by"], f["br"], f["rw"], f["rh"], f["z0"], f["z1"], f["rl"], f["zc"], f["top"]
    under = f["under"]
    fore = d.get("fore")
    if fore:
        # a foregrip under the handguard
        zf = d.get("fz", 0.24) if f["body"] == "launcher" else z1 + (d.get("hg") or f.get("sl") or 0.10) * 0.55
        g.rb((0, under - 0.036, zf), (0.026, 0.080, 0.032), 1, 0.003, tilt=0.18 if fore == "angled" else 0.0)
        f["off"] = (0, under - 0.002, zf)
    for x in d.get("extras", []):
        if x == "bipod":
            # two legs folded forward under the barrel from a clamp (a launcher's, which has nothing in front of its tube, fold back along its lower sides
            # from a collar)
            if f["body"] == "launcher":
                r = f["tube_r"]
                zb = z1 - 0.05
                g.cyl((0, by, zb), "z", r * 1.08, 0.02, 1, 18)
                for s in (-1, 1):
                    g.tube([(s * r * 0.74, by - r * 0.74, zb), (s * r * 0.76, by - r * 0.74, zb - 0.12), (s * r * 0.78, by - r * 0.74, zb - 0.24)], 0.0035, 2, 5)
            else:
                for s in (-1, 1):
                    g.tube([(s * 0.012, under + 0.001, z1 + 0.10), (s * 0.019, under - 0.006, z1 + 0.20), (s * 0.021, under - 0.006, z1 + 0.30)], 0.0035, 2, 5)
                g.rb((0, under - 0.002, z1 + 0.10), (0.034, 0.012, 0.030), 1, 0.002)
        elif x == "band":
            # (a launcher) bands of the family's colour round the tube's front and back, a shoulder rest under it behind the grip
            r = f["tube_r"]
            for z, w in ((z1 - 0.11, 0.05), (z0 + 0.10, 0.03)):
                g.cyl((0, by, z), "z", r * 1.04, w, 5, 18)
            g.rb((0, by - r - 0.004, -0.16), (0.05, 0.014, 0.17), 1, 0.003)
        elif x == "pump":
            # a pump grip round the tube magazine
            ty, tr = f["tube_y"], f["tube_r"]
            zp = z1 + f["bl"] * 0.32
            g.rb((0, ty - 0.002, zp), (0.034, tr * 2 + 0.014, 0.09), 6 if d.get("wood") else 1, 0.004)
            if HI:
                for i in range(5):
                    g.box((0, ty - tr - 0.0085, zp - 0.032 + i * 0.016), (0.036, 0.003, 0.006), 4)
            f["off"] = (0, ty - tr - 0.009, zp)
        elif x == "bolt":
            # a bolt handle out to the right, a knob on its end
            zb = z0 + rl * 0.36
            g.rod((-(rw / 2 - 0.002), by, zb), (-(rw / 2 + 0.022), by - 0.010, zb - 0.006), 0.0028, 2, 6)
            g.cyl((-(rw / 2 + 0.024), by - 0.011, zb - 0.006), "x", 0.0062, 0.010, 2, 10)
        elif x == "coolant":
            # (cryo) a lit tube of coolant on top, in its cradles, capped
            cl = rl * 0.62
            cy = top + 0.016
            g.cyl((0, cy, zc), "z", 0.011, cl, 3, 12)
            for z in (zc - cl / 2, zc + cl / 2):
                g.cyl((0, cy, z), "z", 0.0128, 0.012, 2, 12)
            for z in (zc - cl * 0.28, zc + cl * 0.28):
                g.rb((0, (top + cy) / 2, z), (0.016, cy - top + 0.004, 0.010), 0, 0.001)
            g.ring((0, cy, zc), "z", 0.0118, 0.0018, 5, 14, 4)
            f["top"] = cy + 0.012
        elif x == "core":
            # (radiation) a lit core in a cage on top, hazard bands at its ends
            cl = rl * 0.45
            cy = top + 0.018
            g.cyl((0, cy, zc), "z", 0.012, cl, 3, 12)
            for z in (zc - cl / 2, zc + cl / 2):
                g.cyl((0, cy, z), "z", 0.015, 0.014, 5, 12)
            for k in range(4):
                a = math.pi / 4 + k * math.pi / 2
                g.rod((0.0145 * math.cos(a), cy + 0.0145 * math.sin(a), zc - cl / 2), (0.0145 * math.cos(a), cy + 0.0145 * math.sin(a), zc + cl / 2), 0.0018, 2, 5)
            for z in (zc - cl * 0.32, zc + cl * 0.32):
                g.rb((0, (top + cy) / 2 - 0.002, z), (0.014, cy - top, 0.010), 0, 0.001)
            f["top"] = cy + 0.015
        elif x == "caps":
            # (lightning) capacitors of the family's colour along the receiver's left side, a copper coil round the barrel's root
            for i in range(3):
                g.cyl((rw / 2 + 0.005, by - rh * 0.3, z0 + rl * (0.3 + i * 0.17)), "x", 0.0085, 0.012, 5, 10)
            g.ring((0, by, z1 + 0.006), "z", br * 1.9, br * 0.45, 2, 14, 5)
        elif x == "selector":
            # (switch) a selector block on the left side, its two modes lit, a lever
            g.rb((rw / 2 + 0.004, by - rh * 0.05, z0 + rl * 0.55), (0.010, rh * 0.5, rl * 0.28), 0, 0.0015)
            for k, dz in enumerate((-0.012, 0.012)):
                g.box((rw / 2 + 0.0092, by - rh * 0.05 + (0.006 if k else -0.006), z0 + rl * 0.55 + dz), (0.0016, 0.006, 0.010), 3)
            g.rb((rw / 2 + 0.010, by + rh * 0.12, z0 + rl * 0.42), (0.004, 0.018, 0.006), 2, 0.0008, tilt=0.5)
        elif x == "sinks":
            # heat-sink fins on the receiver's sides
            n = 6 if HI else 3
            for i in range(n):
                for s in (-1, 1):
                    g.box((s * (rw / 2 + 0.004), by - rh * 0.1, z0 + rl * 0.2 + i * rl * 0.5 / (n - 1)), (0.009, rh * 0.62, 0.004), 2)
        elif x == "window":
            # a lit window along each side of the receiver
            for s in (-1, 1):
                g.box((s * (rw / 2 + 0.0006), by - rh * 0.14, zc + rl * 0.06), (0.002, rh * 0.16, rl * 0.46), 3)
        elif x == "tanks":
            # (vapor) two canisters along the receiver's sides, capped and strapped
            for s in (-1, 1):
                cx = s * (rw / 2 + 0.012)
                g.cyl((cx, by - rh * 0.25, zc), "z", 0.014, rl * 0.7, 5, 12)
                for z in (zc - rl * 0.35, zc + rl * 0.35):
                    g.cyl((cx, by - rh * 0.25, z), "z", 0.0155, 0.012, 2, 12)
        elif x == "tank":
            # (incinerator) a fuel tank of the family's colour under the receiver's rear, its hose to the barrel
            tz = z0 + rl * 0.3
            g.cyl((0, -0.006, tz), "z", 0.017, rl * 0.42, 5, 12)
            for z in (tz - rl * 0.21, tz + rl * 0.21):
                g.cyl((0, -0.006, z), "z", 0.0185, 0.01, 2, 12)
            g.tube([(0.012, -0.004, tz + rl * 0.2), (0.016, 0.006, z1 - 0.02), (0.010, by - br * 0.5, z1 + 0.03)], 0.003, 1, 5)
        elif x == "torpedo":
            # (a torpedo launcher) the warhead's nose in the tube's mouth
            r = f["tube_r"]
            g.cyl((0, by, z1 + 0.004), "z", r * 0.84, 0.05, 5, 16, r2=r * 0.45)
            g.cyl((0, by, z1 + 0.031), "z", r * 0.3, 0.006, 3, 10)
            f["zm"] = z1 + 0.034
        elif x == "plate":
            # (a mortar) the base plate at the back
            r = f["tube_r"]
            g.cyl((0, by, z0 - 0.02), "z", r * 2.0, 0.014, 0, 16)
            g.cyl((0, by, z0 - 0.008), "z", r * 1.1, 0.02, 2, 16)
        elif x == "sightbox":
            # (a launcher) the targeting unit on the left, its dark glass and a lit readout
            r = f["tube_r"]
            g.rb((r + 0.012, by + r * 0.2, z0 + rl * 0.58), (0.028, 0.044, 0.08), 0, 0.003)
            g.box((r + 0.012, by + r * 0.2 + 0.008, z0 + rl * 0.58 + 0.04), (0.02, 0.018, 0.004), 4)
            g.box((r + 0.0265, by + r * 0.2, z0 + rl * 0.58), (0.002, 0.01, 0.03), 3)
        elif x == "rocket":
            # (a rocket rifle) a rocket tube over the barrel, its warhead showing
            ry = top + 0.024
            g.cyl((0, ry, z1 + 0.04), "z", 0.022, 0.24, 0, 14)
            g.cyl((0, ry, z1 + 0.163), "z", 0.0235, 0.012, 2, 14)
            g.cyl((0, ry, z1 + 0.176), "z", 0.017, 0.02, 5, 12, r2=0.008)
            for z in (z1 - 0.04, z1 + 0.08):
                g.rb((0, (top + ry) / 2, z), (0.014, ry - top + 0.004, 0.012), 0, 0.001)
        elif x == "drum6":
            # (a grenade launcher) a revolving drum of six chambers in front of the trigger
            cz = z0 + rl * 0.55
            g.cyl((0, by - 0.012, cz), "z", 0.040, rl * 0.42, 0, 16)
            if HI:
                for k in range(6):
                    a = k * TAU / 6
                    g.cyl((0.04 * math.cos(a), by - 0.012 + 0.04 * math.sin(a), cz), "z", 0.0105, rl * 0.38, 4, 8)
            g.cyl((0, by - 0.012, cz), "z", 0.0105, rl * 0.46, 2, 10)
        elif x == "tripod":
            # (a sentry gun) three legs folded along the barrel
            for k in range(3):
                a = -math.pi / 2 + (k - 1) * 0.7
                g.rod((math.cos(a) * 0.012, under + math.sin(a) * 0.004 + 0.004, z1 + 0.02), (math.cos(a) * 0.022, under + math.sin(a) * 0.012, z1 + 0.28), 0.004, 2, 5)
            g.rb((0, under - 0.002, z1 + 0.02), (0.036, 0.014, 0.03), 1, 0.002)
        elif x == "stripe":
            # bands of the family's colour on the barrel's shroud
            sr = f.get("sr", br * 1.9)
            for z in (z1 + 0.02, z1 + 0.035):
                g.cyl((0, by, z), "z", sr * 1.04, 0.008, 5, 14)
        elif x == "hose":
            # a hose from the receiver to the emitter
            g.tube([(rw / 2 - 0.002, by - rh * 0.25, z1 - 0.03), (rw / 2 + 0.012, by - rh * 0.2, z1 + 0.04), (br * 1.4, by - br * 0.6, f["zb1"] - 0.02)], 0.0032, 1, 5)

def gun(name, d):
    g = Gun(name)
    f = {}
    part_grip(g, d, f)
    part_body(g, d, f)
    part_trigger(g, d, f)
    part_barrel(g, d, f)
    part_shroud(g, d, f)
    part_muzzle(g, d, f)
    part_mag(g, d, f)
    part_stock(g, d, f)
    part_sight(g, d, f)
    part_extras(g, d, f)
    ob = g.finish()
    by = f["by"]
    sockets = {
        "grip": g.at(f["grip_sock"]),
        "muzzle": g.at((0, by, f["zm"])),
        "rail": g.at((0, f["rtop"], f["rz"])),
        # the eye: along the gun's axis, a hand behind the rail's middle, a little above it
        "eye": g.at((0, f["rtop"] + 0.035, f["rz"] - 0.06)),
    }
    # the second hand: on a foregrip or a pump, under the handguard or the barrel; a pistol's is its own grip
    if d["size"] == "pistol" and not d.get("two"):
        sockets["off_hand"] = sockets["grip"]
    else:
        off = f.get("off")
        if not off:
            zf = f["z1"] + min(f.get("sl") or d.get("hg") or 0.12, f["bl"] or 0.12) * 0.5
            if f["body"] == "launcher":
                zf = max(zf, 0.16)
            # (no further from the grip than a left arm reaches with the butt in the shoulder: a long shroud's middle is beyond it)
            zf = min(zf, f["grip_sock"][2] + OFF_HAND_REACH)
            off = (0, f["under"] - 0.002, zf)
        sockets["off_hand"] = g.at(off)
    return ob, sockets

# ---- The guns --------------------------------------------------------------------------------------------------------------------------------
# `fam` is the family the code paints it by; `size` how large it is drawn (pistol, carbine, rifle, heavy, sniper); `optic` the scope it always carries
D = dict
GUNS = {
    # -- plain blasters: gunmetal and black, a red-orange glow
    "blaster_holdout": D(fam="blaster", size="pistol", body="round", rl=0.105, rh=0.034, rw=0.026, rear=0.040, bl=0.022, br=0.0075, gl=0.075, gw=0.026, ga=0.22, muzzle="cone", mag="grip", sight="none"),
    "blaster_light": D(fam="blaster", size="pistol", body="box", rl=0.13, rh=0.032, rw=0.024, rear=0.05, bl=0.075, br=0.0058, shroud="ribbed", sl=0.05, muzzle="ring", mag="grip", sight="iron", gl=0.098, gw=0.027, ga=0.33),
    "blaster_pistol": D(fam="blaster", size="pistol", body="box", rl=0.16, rh=0.044, rw=0.030, rear=0.065, bl=0.085, br=0.0095, shroud="jacket", sl=0.07, muzzle="flash", mag="grip", rail=0.07, sight="scope", optic=2, ga=0.30, grip="finger"),
    "blaster_heavy_pistol": D(fam="blaster", size="pistol", body="slab", rl=0.18, rh=0.052, rw=0.036, rear=0.07, bl=0.08, br=0.012, shroud="sleeve", sl=0.07, muzzle="brake", mag="ahead", rail=0.08, sight="iron", gw=0.033, ga=0.26),
    "blaster_carbine": D(fam="blaster", size="carbine", body="tube", rl=0.24, rh=0.046, rw=0.034, rear=0.10, bl=0.15, br=0.0095, shroud="perforated", sl=0.13, sr=0.019, muzzle="flash", mag="side", stock="wire", stl=0.20, rail=0.11, sight="scope", optic=2),
    "blaster_heavy_carbine": D(fam="blaster", size="carbine", body="box", rl=0.25, rh=0.060, rw=0.040, rear=0.09, bl=0.16, br=0.011, shroud="vents", hg=0.15, muzzle="brake", mag="drum", stock="folding", stl=0.17, fore="vertical", rail=0.15, sight="iron"),
    "blaster_rifle": D(fam="blaster", size="rifle", body="box", rl=0.26, rh=0.058, rw=0.038, rear=0.09, bl=0.34, br=0.0095, shroud="vents", hg=0.22, muzzle="brake", mag="ahead", stock="fixed", stl=0.21, rail=0.19, sight="iron"),
    "blaster_heavy_rifle": D(fam="blaster", size="rifle", body="slab", rl=0.30, rh=0.068, rw=0.044, rear=0.11, bl=0.34, br=0.014, shroud="fins", sl=0.26, muzzle="cone", mag="box", stock="thumb", stl=0.22, fore="angled", sight="carry"),
    "blaster_marksman": D(fam="blaster", size="rifle", body="box", rl=0.27, rh=0.054, rw=0.036, rear=0.10, bl=0.44, br=0.0085, shroud="ribbed", sl=0.24, muzzle="brake", mag="ahead", stock="thumb", stl=0.23, rail=0.22, sight="scope", optic=3, extras=["bipod"]),
    "blaster_iws": D(fam="switch", size="rifle", body="slab", rl=0.30, rh=0.066, rw=0.046, rear=0.11, barrel="overunder", bl=0.30, br=0.011, muzzle="brake", mag="box", stock="fixed", stl=0.2, fore="vertical", rail=0.16, sight="reflex", extras=["selector", "window"]),
    "blaster_borifle": D(fam="borifle", size="rifle", body="tube", rl=0.30, rh=0.036, rw=0.03, rear=0.12, bl=0.46, br=0.008, shroud="ribbed", sl=0.18, muzzle="tips", mag="cell", stock="staff", stl=0.36, sight="iron"),
    "blaster_sentry": D(fam="heavy", size="rifle", body="slab", rl=0.30, rh=0.07, rw=0.05, rear=0.11, bl=0.26, br=0.015, shroud="jacket", sl=0.22, sr=0.026, muzzle="flash", mag="box", stock="pad", stl=0.12, sight="sensor", rail=0.06, extras=["tripod", "sinks"]),
    "blaster_cannon": D(fam="heavy", size="heavy", body="box", rl=0.34, rh=0.090, rw=0.060, rear=0.12, bl=0.42, br=0.020, shroud="jacket", sl=0.30, sr=0.034, muzzle="brake", mag="box", stock="pad", stl=0.16, fore="vertical", sight="carry", extras=["sinks"]),
    "blaster_shoulder": D(fam="heavy", size="heavy", body="launcher", tube_r=0.042, rl=0.62, rh=0.08, rw=0.06, rear=0.30, barrel="plain", bl=0.16, br=0.018, muzzle="cone", mag="box", mz=0.12, flare=False, fore="vertical", sight="reflex", rail=0.08, extras=["sinks"]),
    # -- repeaters
    "repeater_light": D(fam="blaster", size="carbine", body="box", rl=0.20, rh=0.052, rw=0.036, rear=0.08, bl=0.11, br=0.009, shroud="perforated", sl=0.10, muzzle="flash", mag="drum", mz=0.10, stock="folding", stl=0.15, fore="vertical", rail=0.10, sight="reflex"),
    "repeater": D(fam="heavy", size="rifle", body="box", rl=0.28, rh=0.064, rw=0.044, rear=0.10, bl=0.30, br=0.011, shroud="jacket", sl=0.25, sr=0.022, muzzle="flash", mag="top", stock="fixed", stl=0.2, sight="none", extras=["bipod"]),
    "repeater_heavy": D(fam="heavy", size="heavy", body="slab", rl=0.32, rh=0.084, rw=0.058, rear=0.12, bl=0.40, br=0.017, shroud="fins", sl=0.32, muzzle="cone", mag="drum", mz=0.13, stock="pad", stl=0.15, fore="vertical", sight="carry", gw=0.034),
    "repeater_rotary": D(fam="heavy", size="heavy", body="box", rl=0.30, rh=0.090, rw=0.064, rear=0.12, barrel="rotary", bl=0.40, br=0.011, muzzle="none", mag="belt", stock="pad", stl=0.10, fore="vertical", sight="carry"),
    # -- the sniper
    "sniper": D(fam="sniper", size="sniper", body="box", rl=0.30, rh=0.060, rw=0.040, rear=0.10, bl=0.56, br=0.0100, shroud="ribbed", sl=0.32, muzzle="brake", mag="ahead", stock="thumb", stl=0.24, hg=0.26, rail=0.30, railz=0.040, sight="scope", optic=4, extras=["bipod"]),
    # -- ion: white, blue coils, a ring emitter
    "ion_pistol": D(fam="ion", size="pistol", body="round", rl=0.15, rh=0.048, rw=0.034, rear=0.06, bl=0.075, br=0.008, shroud="coils", sl=0.07, sr=0.017, n=3, muzzle="ring", mag="grip", sight="iron"),
    "ion_carbine": D(fam="ion", size="carbine", body="round", rl=0.23, rh=0.056, rw=0.038, rear=0.09, bl=0.17, br=0.009, shroud="coils", sl=0.15, sr=0.019, muzzle="ring", mag="side", stock="skeletal", stl=0.17, rail=0.1, sight="reflex"),
    "ion_rifle": D(fam="ion", size="rifle", body="round", rl=0.28, rh=0.062, rw=0.042, rear=0.10, bl=0.34, br=0.010, shroud="coils", sl=0.28, sr=0.021, muzzle="ring", mag="ahead", stock="fixed", stl=0.21, fore="vertical", sight="carry"),
    "ion_cannon": D(fam="ion", size="heavy", body="round", rl=0.36, rh=0.096, rw=0.06, rear=0.13, bl=0.40, br=0.016, shroud="coils", sl=0.34, sr=0.032, muzzle="lens", mag="box", stock="pad", stl=0.15, fore="vertical", sight="carry"),
    # -- disruptor: black, green prongs, a lit window
    "disruptor_pistol": D(fam="disruptor", size="pistol", body="slab", rl=0.16, rh=0.042, rw=0.030, rear=0.065, bl=0.07, br=0.007, muzzle="prongs", mag="grip", sight="iron", rail=0.05, extras=["window"], ga=0.34),
    "disruptor_carbine": D(fam="disruptor", size="carbine", body="slab", rl=0.23, rh=0.052, rw=0.036, rear=0.09, bl=0.18, br=0.008, shroud="ribbed", sl=0.14, muzzle="prongs", mag="ahead", stock="folding", stl=0.16, rail=0.1, sight="iron", extras=["window"]),
    "disruptor_rifle": D(fam="disruptor", size="rifle", body="slab", rl=0.29, rh=0.058, rw=0.040, rear=0.11, bl=0.36, br=0.009, shroud="vents", hg=0.24, muzzle="prongs", mag="ahead", stock="thumb", stl=0.22, rail=0.16, sight="iron", extras=["window"]),
    "disruptor_sniper": D(fam="disruptor", size="sniper", body="slab", rl=0.32, rh=0.058, rw=0.040, rear=0.11, bl=0.58, br=0.009, shroud="ribbed", sl=0.30, muzzle="prongs", mag="ahead", stock="thumb", stl=0.24, rail=0.28, railz=0.03, sight="scope", optic=4, extras=["window", "bipod"]),
    # -- incinerator: red, a flared nozzle and a pilot light, a fuel tank of yellow
    "incinerator_pistol": D(fam="incinerator", size="pistol", body="box", rl=0.15, rh=0.046, rw=0.032, rear=0.06, bl=0.05, br=0.010, muzzle="nozzle", mag="canister", cr=0.010, cl=0.07, cz=0.0, sight="iron", rail=0.05),
    "incinerator_carbine": D(fam="incinerator", size="carbine", body="box", rl=0.23, rh=0.056, rw=0.038, rear=0.09, bl=0.15, br=0.011, shroud="vents", hg=0.12, muzzle="nozzle", mag="canister", cr=0.013, cl=0.11, stock="folding", stl=0.15, sight="iron", rail=0.1, extras=["hose"]),
    "incinerator_rifle": D(fam="incinerator", size="rifle", body="box", rl=0.27, rh=0.062, rw=0.042, rear=0.10, bl=0.30, br=0.013, shroud="jacket", sl=0.20, sr=0.022, muzzle="nozzle", mag="canister", cr=0.017, cl=0.17, stock="fixed", stl=0.2, sight="carry", extras=["hose"]),
    "incinerator_sniper": D(fam="incinerator", size="sniper", body="box", rl=0.30, rh=0.058, rw=0.040, rear=0.10, bl=0.54, br=0.010, shroud="jacket", sl=0.26, muzzle="nozzle", mag="ahead", stock="thumb", stl=0.24, rail=0.28, railz=0.04, sight="scope", optic=4, extras=["tank", "bipod"]),
    "vapor": D(fam="vapor", size="rifle", body="round", rl=0.30, rh=0.07, rw=0.05, rear=0.11, bl=0.22, br=0.012, shroud="sleeve", sl=0.16, muzzle="flat", mag="none", stock="pad", stl=0.16, fore="vertical", sight="none", extras=["tanks", "hose"]),
    # -- cryo: white, a lit coolant tube on top, a frosted cone
    "cryo_pistol": D(fam="cryo", size="pistol", body="round", rl=0.15, rh=0.046, rw=0.032, rear=0.06, bl=0.06, br=0.009, shroud="radiators", sl=0.05, muzzle="frost", mag="grip", sight="none", extras=["coolant"]),
    "cryo_carbine": D(fam="cryo", size="carbine", body="slab", rl=0.23, rh=0.054, rw=0.038, rear=0.09, bl=0.16, br=0.010, shroud="radiators", sl=0.13, muzzle="frost", mag="ahead", stock="skeletal", stl=0.16, sight="none", extras=["coolant"]),
    "cryo_rifle": D(fam="cryo", size="rifle", body="slab", rl=0.28, rh=0.060, rw=0.042, rear=0.10, bl=0.32, br=0.011, shroud="radiators", sl=0.26, muzzle="frost", mag="canister", creg=3, cr=0.013, cl=0.12, stock="fixed", stl=0.21, sight="none", extras=["coolant"]),
    "cryo_cannon": D(fam="cryo", size="heavy", body="round", rl=0.36, rh=0.094, rw=0.06, rear=0.13, bl=0.38, br=0.017, shroud="radiators", sl=0.30, muzzle="frost", mag="box", stock="pad", stl=0.15, fore="vertical", sight="none", extras=["coolant"]),
    # -- lightning: dark violet, copper, a fork
    "lightning_pistol": D(fam="lightning", size="pistol", body="box", rl=0.15, rh=0.044, rw=0.032, rear=0.06, bl=0.06, br=0.008, shroud="caps", sl=0.055, n=3, muzzle="fork", mag="grip", sight="iron"),
    "lightning_carbine": D(fam="lightning", size="carbine", body="tube", rl=0.23, rh=0.048, rw=0.036, rear=0.09, bl=0.16, br=0.009, shroud="caps", sl=0.14, muzzle="fork", mag="side", stock="wire", stl=0.18, sight="iron", extras=["caps"]),
    "lightning_rifle": D(fam="lightning", size="rifle", body="slab", rl=0.28, rh=0.060, rw=0.042, rear=0.10, bl=0.32, br=0.010, shroud="caps", sl=0.26, muzzle="fork", mag="ahead", stock="thumb", stl=0.22, rail=0.14, sight="reflex", extras=["caps"]),
    "lightning_cannon": D(fam="lightning", size="heavy", body="slab", rl=0.36, rh=0.092, rw=0.06, rear=0.13, bl=0.38, br=0.016, shroud="caps", sl=0.32, muzzle="fork", mag="box", stock="pad", stl=0.15, fore="vertical", sight="carry", extras=["caps"]),
    # -- sonic: brass, a dish
    "sonic_pistol": D(fam="sonic", size="pistol", body="round", rl=0.14, rh=0.05, rw=0.034, rear=0.06, bl=0.035, br=0.008, muzzle="dish", dish=3.4, mag="grip", sight="none"),
    "sonic_carbine": D(fam="sonic", size="carbine", body="round", rl=0.24, rh=0.058, rw=0.04, rear=0.09, bl=0.13, br=0.010, shroud="ribbed", sl=0.11, muzzle="dish", mag="ahead", stock="folding", stl=0.15, sight="iron"),
    "sonic_rifle": D(fam="sonic", size="rifle", body="round", rl=0.30, rh=0.064, rw=0.044, rear=0.11, bl=0.28, br=0.011, shroud="ribbed", sl=0.22, muzzle="dish", dish=4.2, mag="ahead", stock="fixed", stl=0.21, sight="carry"),
    "sonic_cannon": D(fam="sonic", size="heavy", body="round", rl=0.36, rh=0.096, rw=0.062, rear=0.13, bl=0.32, br=0.016, shroud="ribbed", sl=0.26, muzzle="dish", dish=4.4, mag="box", stock="pad", stl=0.15, fore="vertical", sight="carry"),
    # -- radiation: dark, hazard yellow, a lit core
    "radiation_rifle": D(fam="radiation", size="rifle", body="box", rl=0.28, rh=0.060, rw=0.042, rear=0.10, bl=0.30, br=0.011, shroud="jacket", sl=0.22, sr=0.021, muzzle="cone", mag="ahead", stock="fixed", stl=0.21, sight="none", extras=["core", "stripe"]),
    "radiation_cannon": D(fam="radiation", size="heavy", body="round", rl=0.36, rh=0.094, rw=0.06, rear=0.13, bl=0.36, br=0.018, shroud="jacket", sl=0.28, sr=0.032, muzzle="cone", mag="box", stock="pad", stl=0.15, fore="vertical", sight="none", extras=["core", "stripe"]),
    # -- shatter: ceramic white, a hexagonal barrel, a box magazine
    "shatter_pistol": D(fam="shatter", size="pistol", body="slab", rl=0.16, rh=0.046, rw=0.032, rear=0.065, barrel="hex", bl=0.07, br=0.011, muzzle="brake", mag="ahead", sight="iron", rail=0.05),
    "shatter_rifle": D(fam="shatter", size="rifle", body="slab", rl=0.28, rh=0.062, rw=0.042, rear=0.10, barrel="hex", bl=0.34, br=0.012, shroud="sleeve", sl=0.2, muzzle="brake", mag="stick", stock="fixed", stl=0.21, rail=0.16, sight="iron"),
    "shatter_cannon": D(fam="shatter", size="heavy", body="slab", rl=0.34, rh=0.088, rw=0.058, rear=0.12, barrel="hex", bl=0.40, br=0.019, shroud="sleeve", sl=0.26, muzzle="brake", mag="box", stock="pad", stl=0.15, fore="vertical", sight="carry"),
    # -- switch: two barrels, a selector
    "switch_pistol": D(fam="switch", size="pistol", body="box", rl=0.16, rh=0.050, rw=0.032, rear=0.065, barrel="overunder", bl=0.07, br=0.0075, muzzle="none", mag="grip", sight="iron", extras=["selector"]),
    "switch_carbine": D(fam="switch", size="carbine", body="box", rl=0.24, rh=0.060, rw=0.040, rear=0.09, barrel="overunder", bl=0.18, br=0.0085, muzzle="none", mag="ahead", stock="folding", stl=0.16, rail=0.12, sight="reflex", extras=["selector"]),
    "switch_sniper": D(fam="switch", size="sniper", body="box", rl=0.30, rh=0.062, rw=0.042, rear=0.10, barrel="overunder", bl=0.52, br=0.0095, muzzle="none", mag="ahead", stock="thumb", stl=0.24, rail=0.28, railz=0.04, sight="scope", optic=4, extras=["selector", "bipod"]),
    "switch_cannon": D(fam="switch", size="heavy", body="slab", rl=0.34, rh=0.090, rw=0.06, rear=0.12, barrel="overunder", bl=0.38, br=0.015, muzzle="none", mag="box", stock="pad", stl=0.15, fore="vertical", sight="carry", extras=["selector"]),
    # -- slugthrowers: blued steel, brass and wood
    "slug_pistol": D(fam="slug", size="pistol", body="slide", rl=0.17, rh=0.040, rw=0.028, rear=0.06, bl=0.012, br=0.0065, muzzle="crown", mag="grip", sight="iron", wood_grip=True, ga=0.24),
    "slug_heavy_pistol": D(fam="slug", size="pistol", body="slide", rl=0.20, rh=0.048, rw=0.033, rear=0.07, bl=0.012, br=0.008, muzzle="comp", mag="grip", sight="iron", wood_grip=True, ga=0.24, gw=0.033),
    "slug_revolver": D(fam="slug", size="pistol", body="revolver", rl=0.13, rh=0.050, rw=0.034, rear=0.045, bl=0.12, br=0.0072, muzzle="crown", mag="none", sight="iron", grip="bird", wood_grip=True, ga=0.3),
    "slug_hand_cannon": D(fam="slug", size="pistol", body="revolver", rl=0.16, rh=0.060, rw=0.040, rear=0.055, bl=0.20, br=0.0105, muzzle="comp", mag="none", sight="iron", rail=0.08, grip="bird", wood_grip=True, ga=0.3, two=True),
    "slug_rifle": D(fam="slug", size="rifle", body="box", rl=0.24, rh=0.050, rw=0.032, rear=0.09, bl=0.46, br=0.0085, shroud="wood", sl=0.26, muzzle="crown", mag="ahead", stock="wood", stl=0.25, sight="iron", wood=True, extras=["bolt"]),
    "slug_hunting": D(fam="slug", size="rifle", body="box", rl=0.24, rh=0.046, rw=0.030, rear=0.09, bl=0.52, br=0.0075, muzzle="crown", mag="none", stock="wood", stl=0.27, rail=0.16, sight="scope", optic=3, wood=True, extras=["bolt"]),
    "slug_cycler": D(fam="slug", size="sniper", body="box", rl=0.22, rh=0.040, rw=0.028, rear=0.09, bl=0.78, br=0.0065, shroud="ribbed", sl=0.08, muzzle="crown", mag="none", stock="wood", stl=0.28, sight="iron", wood=True, extras=["bolt"]),
    "slug_antimateriel": D(fam="slug", size="sniper", body="slab", rl=0.34, rh=0.070, rw=0.048, rear=0.12, bl=0.60, br=0.0135, shroud="ribbed", sl=0.2, muzzle="brake", mag="box", mz=0.11, stock="pad", stl=0.18, rail=0.3, railz=0.03, sight="scope", optic=6, extras=["bipod"]),
    "slug_chaingun": D(fam="slug", size="heavy", body="box", rl=0.30, rh=0.086, rw=0.06, rear=0.12, barrel="rotary", n=4, bl=0.40, br=0.012, muzzle="none", mag="belt", stock="pad", stl=0.10, fore="vertical", sight="carry"),
    "slug_smart_pistol": D(fam="smart", size="pistol", body="round", rl=0.16, rh=0.044, rw=0.032, rear=0.065, bl=0.06, br=0.0075, muzzle="crown", mag="grip", rail=0.05, sight="sensor"),
    "slug_smart_cannon": D(fam="smart", size="heavy", body="slab", rl=0.34, rh=0.086, rw=0.058, rear=0.12, bl=0.40, br=0.017, shroud="sleeve", sl=0.26, muzzle="brake", mag="box", stock="pad", stl=0.15, fore="vertical", rail=0.08, sight="sensor"),
    # -- pellets: shotguns
    "shotgun": D(fam="slug", size="carbine", body="box", rl=0.22, rh=0.050, rw=0.034, rear=0.09, bl=0.40, br=0.0105, muzzle="bell", mag="tube", stock="wood", stl=0.24, sight="iron", wood=True, extras=["pump"]),
    "shotgun_heavy": D(fam="pellets", size="carbine", body="box", rl=0.26, rh=0.062, rw=0.044, rear=0.10, bl=0.30, br=0.0135, shroud="jacket", sl=0.22, sr=0.024, muzzle="bell", mag="drum", mz=0.10, stock="folding", stl=0.17, fore="vertical", rail=0.12, sight="reflex"),
    "shotgun_sawn": D(fam="slug", size="pistol", body="box", rl=0.15, rh=0.046, rw=0.034, rear=0.06, barrel="twin", bl=0.17, br=0.0095, muzzle="none", mag="none", sight="none", grip="bird", wood_grip=True, ga=0.34),
    "flechette_cannon": D(fam="pellets", size="heavy", body="box", rl=0.32, rh=0.084, rw=0.058, rear=0.12, barrel="cluster", bl=0.30, br=0.0085, muzzle="none", mag="drum", mz=0.14, stock="pad", stl=0.15, fore="vertical", sight="carry"),
    "scatter_blaster": D(fam="blaster", size="rifle", body="slab", rl=0.26, rh=0.060, rw=0.042, rear=0.10, bl=0.22, br=0.011, shroud="sleeve", sl=0.18, muzzle="flat", mag="ahead", stock="fixed", stl=0.2, sight="iron", rail=0.12),
    # -- needles: medical white, teal
    "needler": D(fam="needle", size="pistol", body="round", rl=0.15, rh=0.040, rw=0.028, rear=0.06, bl=0.06, br=0.0075, muzzle="needles", mag="canister", creg=4, cr=0.008, cl=0.07, cz=0.0, sight="iron"),
    "tranquilizer": D(fam="needle", size="rifle", body="tube", rl=0.24, rh=0.040, rw=0.030, rear=0.09, bl=0.42, br=0.0070, muzzle="crown", mag="canister", creg=5, cr=0.012, cl=0.16, stock="skeletal", stl=0.22, rail=0.12, sight="scope", optic=3),
    # -- the rest
    "beam_rifle": D(fam="beam", size="rifle", body="tube", rl=0.26, rh=0.054, rw=0.040, rear=0.10, bl=0.32, br=0.010, shroud="lenses", sl=0.26, sr=0.019, n=3, muzzle="lens", mag="side", stock="skeletal", stl=0.2, rail=0.12, sight="scope", optic=3),
    "nightstinger": D(fam="stealth", size="sniper", body="slab", rl=0.30, rh=0.056, rw=0.038, rear=0.10, bl=0.50, br=0.009, shroud="suppressor", sl=0.30, sr=0.019, muzzle="none", mag="ahead", stock="thumb", stl=0.24, rail=0.26, railz=0.04, sight="scope", optic=4, extras=["bipod"]),
    "stealth_carbine": D(fam="stealth", size="carbine", body="tube", rl=0.22, rh=0.046, rw=0.034, rear=0.09, bl=0.16, br=0.009, shroud="suppressor", sl=0.18, sr=0.018, muzzle="none", mag="side", stock="wire", stl=0.18, rail=0.1, sight="reflex"),
    "railgun": D(fam="rail", size="sniper", body="slab", rl=0.32, rh=0.066, rw=0.046, rear=0.11, barrel="rails", bl=0.56, br=0.009, muzzle="none", mag="box", mz=0.12, stock="pad", stl=0.2, rail=0.24, railz=0.03, sight="scope", optic=4, extras=["caps"]),
    "rocket_rifle": D(fam="launcher", size="rifle", body="box", rl=0.27, rh=0.060, rw=0.042, rear=0.10, bl=0.26, br=0.011, shroud="vents", hg=0.18, muzzle="brake", mag="ahead", stock="fixed", stl=0.21, sight="none", extras=["rocket"]),
    # -- launchers: olive, a tube
    "launcher_grenade": D(fam="launcher", size="heavy", body="box", rl=0.26, rh=0.064, rw=0.044, rear=0.09, bl=0.16, br=0.022, muzzle="ring", mag="none", stock="folding", stl=0.18, fore="vertical", rail=0.1, sight="reflex", extras=["drum6"]),
    "launcher_rocket": D(fam="launcher", size="heavy", body="launcher", tube_r=0.045, rl=1.0, rh=0.09, rw=0.06, rear=0.45, muzzle="mouth", mag="none", fore="vertical", sight="none", extras=["sightbox", "band"]),
    "launcher_torpedo": D(fam="launcher", size="heavy", body="launcher", tube_r=0.058, rl=0.96, rh=0.11, rw=0.07, rear=0.44, muzzle="mouth", mag="none", fore="vertical", sight="none", extras=["sightbox", "torpedo"]),
    "launcher_mortar": D(fam="launcher", size="heavy", body="launcher", tube_r=0.05, rl=0.62, rh=0.1, rw=0.06, rear=0.3, flare=False, muzzle="mouth", mag="none", fore="vertical", sight="none", extras=["plate", "bipod"]),
    "launcher_wrist": D(fam="launcher", size="pistol", body="launcher", tube_r=0.024, rl=0.22, rh=0.05, rw=0.04, rear=0.08, flare=False, muzzle="mouth", mag="none", sight="none"),
}

# ---- The blades and hafted weapons ---------------------------------------------------------------------------------------------------------------
# The design's frame: the origin where the hand closes, z along the weapon to its point or head, the edge toward -y (the way a hand cuts with it). A pole's haft runs
# from its butt (z < 0) through the grip to its head.

def edge_glow(g, sections, side=-1):
    """the humming edge of a vibro weapon: a thin lit strip along a blade's edge (or its back, side 1), standing just proud of the steel"""
    out = []
    for (s, lo, hi, t, back) in sections:
        a, b = (lo - 0.0009, lo + 0.0045) if side < 0 else (hi - 0.0045, hi + 0.0009)
        out.append((s, a, b, max(0.0006, t * 0.5), 0))
    g.blade(out, 3, edges=2)

def blade_sections(z0, length, w0, w1, t, back, curve=0.0, tip="point", n=None, lift=0.0):
    """the cross sections of a blade from z0, `length` long, `w0` wide at its root and `w1` near the point, bending toward its back by `curve` (of the length)
    ("point": the edge and back meet on the middle; "clip": the edge sweeps up to the back; "square": cut square; "spear": a diamond's point)"""
    n = n or (9 if HI else 5)
    out = []
    for i in range(n + 1):
        u = i / n
        z = z0 + u * length
        w = w0 + (w1 - w0) * u
        c = curve * length * u * u + lift
        if tip == "square":
            lo, hi = c - w / 2, c + w / 2
        else:
            k = max(0.0, (u - 0.78) / 0.22)
            if tip == "clip":
                lo = c - w / 2 + (w * 0.92) * k * k
                hi = c + w / 2 - w * 0.06 * k
            else:
                lo = c - w / 2 + (w / 2) * k ** 1.4 * 0.96
                hi = c + w / 2 - (w / 2) * k ** 1.4 * 0.96
        taper = 1.0 - 0.6 * (max(0.0, (u - 0.8) / 0.2))
        out.append((z, lo, hi, t * taper, back * taper))
    if tip == "square":
        # (a cleaver's end: closed by a thin last section)
        z, lo, hi, tt, bb = out[-1]
        out.append((z + 0.002, lo + 0.001, hi - 0.001, tt * 0.5, bb * 0.5))
    return out

def handle(g, z0, z1, r, region=1, wraps=True):
    """a round handle from z0 to z1, wound (dark rings) along it"""
    g.cyl((0, 0, (z0 + z1) / 2), "z", r, z1 - z0, region, 10)
    if wraps and HI:
        n = max(2, int((z1 - z0) / 0.024))
        for i in range(n):
            g.cyl((0, 0, z0 + 0.012 + i * (z1 - z0 - 0.024) / max(1, n - 1)), "z", r * 1.07, 0.0045, 4, 10)

def pommel(g, kind, z, r):
    if kind == "cap":
        g.cyl((0, 0, z - 0.008), "z", r * 1.3, 0.02, 0, 12)
    elif kind == "ball":
        g.cyl((0, 0, z - 0.008), "z", r * 1.6, 0.018, 0, 12)
        g.cyl((0, 0, z - 0.020), "z", r * 1.25, 0.008, 0, 12, r2=r * 1.6)
    elif kind == "spike":
        g.cyl((0, 0, z - 0.006), "z", r * 1.3, 0.016, 0, 10)
        g.cyl((0, 0, z - 0.03), "z", r * 0.2, 0.034, 2, 8, r2=r * 1.1)
    elif kind == "emitter":
        # the vibro generator's housing at the end of the handle, a lit band round it
        g.cyl((0, 0, z - 0.014), "z", r * 1.35, 0.032, 0, 12)
        g.cyl((0, 0, z - 0.012), "z", r * 1.42, 0.006, 3, 12)
    elif kind == "ring":
        g.cyl((0, 0, z - 0.004), "z", r * 1.2, 0.012, 0, 10)
        g.ring((0, 0, z - 0.024), "x", 0.014, 0.0032, 0, 12, 5)

def guard(g, kind, z, r, w=0.07):
    """the guard at the handle's top (z); returns where the blade starts"""
    if kind == "bar":
        g.rb((0, 0, z + 0.006), (0.024, w, 0.014), 0, 0.003)
        return z + 0.01
    if kind == "cross":
        g.rb((0, 0, z + 0.008), (0.026, w * 1.6, 0.018), 0, 0.004)
        for s in (-1, 1):
            g.cyl((0, s * w * 0.8, z + 0.008), "y", 0.012, 0.014, 0, 10)
        return z + 0.014
    if kind == "disc":
        g.cyl((0, 0, z + 0.004), "z", w * 0.5, 0.008, 0, 14)
        return z + 0.007
    if kind == "tech":
        # a vibroblade's generator: a block with a lit window either side
        g.rb((0, 0.002, z + 0.016), (0.026, w * 0.8, 0.036), 0, 0.004)
        for s in (-1, 1):
            g.box((s * 0.0132, 0.002, z + 0.016), (0.0016, w * 0.4, 0.016), 3)
        return z + 0.03
    if kind == "cup":
        g.cyl((0, 0, z + 0.008), "z", r * 1.3, 0.03, 0, 14, r2=w * 0.55)
        return z + 0.02
    if kind == "knuckle":
        # a knuckle bow from the guard round the fingers to the pommel (the side the edge faces)
        g.rb((0, -0.004, z + 0.006), (0.022, w, 0.012), 0, 0.003)
        return z + 0.01
    if kind == "collar":
        g.cyl((0, 0, z + 0.01), "z", r * 1.6, 0.024, 0, 12)
        g.cyl((0, 0, z + 0.016), "z", r * 1.68, 0.005, 3, 12)
        return z + 0.02
    return z

def sword(g, d):
    hl, hr = d.get("hl", 0.14), d.get("hr", 0.0135)
    z0, z1 = -hl * 0.42, hl * 0.58
    handle(g, z0, z1, hr, 6 if d.get("wood") else 1)
    pommel(g, d.get("pommel", "cap"), z0, hr)
    zb = guard(g, d.get("guard", "bar"), z1, hr, d.get("gw", 0.07))
    if d.get("guard") == "knuckle":
        g.tube([(0, -0.032, z1 + 0.006), (0, -0.05, z1 - hl * 0.3), (0, -0.04, z0 + 0.01), (0, -0.012, z0 - 0.004)], 0.0035, 0, 5)
    bl, bw = d["bl"], d.get("bw", 0.045)
    edges = d.get("edges", 1)
    t, back = d.get("bt", 0.0035), d.get("back", 0.0022)
    secs = blade_sections(zb - 0.006, bl, bw, d.get("tipw", bw * 0.75), t, back, d.get("curve", 0.0), d.get("tip", "point"), lift=d.get("lift", 0.0))
    g.blade(secs, 2, edges=edges)
    if d.get("glow", True):
        edge_glow(g, secs[1:-1])
        if edges == 2:
            edge_glow(g, secs[1:-1], side=1)
    if d.get("jag") and HI:
        # (teeth along the back)
        for i in range(d["jag"]):
            u = 0.15 + i * 0.6 / d["jag"]
            z, lo, hi, tt, bb = secs[int(u * (len(secs) - 1))]
            g.obox((0, hi + 0.004, z), (max(bb, 0.0016) * 2, 0.012, 0.01), 2, rx=0.6)
    if d.get("hook"):
        # (a hook off the back near the point, curling back toward the hand)
        z, lo, hi, tt, bb = secs[int(len(secs) * 0.72)]
        g.tube([(0, hi - 0.003, z - 0.02), (0, hi + 0.016, z + 0.002), (0, hi + 0.03, z - 0.016)], lambda u: 0.0045 * (1 - u * 0.7), 2, 5)
    if d.get("two"):
        # (a doublesword: a second blade the other way)
        secs2 = [(z0 - (s - zb) - 0.004, lo, hi, tt, bb) for (s, lo, hi, tt, bb) in secs]
        g.blade(secs2, 2, edges=edges)
        if d.get("glow", True):
            edge_glow(g, secs2[1:-1])
        g.rb((0, 0, z0 - 0.006), (0.024, d.get("gw", 0.07), 0.014), 0, 0.003)
    return {"tip": (0, (secs[-1][1] + secs[-1][2]) / 2, secs[-1][0]), "off": (0, 0, z0 + 0.01) if hl > 0.2 else None}

def pole(g, d):
    """a haft with its head: spear, pike, lance, glaive, voulge, mancatcher, axe, battleaxe, hammer, mace, baton, prod, staff"""
    L, hr = d["L"], d.get("hr", 0.014)
    gp = d.get("gp", 0.35)
    zb, zt = -L * gp, L * (1 - gp)
    region = {"wood": 6, "metal": 0, "wrap": 1}[d.get("haft", "metal")]
    head = d["head"]
    g.cyl((0, 0, (zb + zt) / 2), "z", hr, zt - zb, region, 10)
    # (the grip wound where the hand holds it, and where the second hand does on a long haft)
    for zg in d.get("wraps", [0.0]):
        g.cyl((0, 0, zg), "z", hr * 1.15, d.get("wl", 0.12), 1, 10)
    tip = zt
    if head in ("spear", "pike", "glaive", "voulge"):
        g.cyl((0, 0, zt - 0.03), "z", hr * 1.25, 0.06, 0, 10, r2=hr * 1.05)
        if d.get("collar", True):
            g.cyl((0, 0, zt - 0.05), "z", hr * 1.45, 0.016, 3 if d.get("glow", True) else 0, 10)
    if head == "spear":
        # (a leaf: narrow at the socket, widest a little under halfway, to a point)
        n = 8 if HI else 4
        bl, bw = d.get("bl", 0.26), d.get("bw", 0.05)
        secs = []
        for i in range(n + 1):
            u = i / n
            w = bw * (0.35 + 0.65 * math.sin(math.pi * min(1.0, u * 1.5) / 2)) * (1 - max(0.0, (u - 0.35) / 0.65) ** 1.3 * 0.97)
            secs.append((zt - 0.004 + u * bl, -w / 2, w / 2, 0.004 * (1 - 0.6 * u) + 0.0008, 0))
        g.blade(secs, 2, edges=2)
        if d.get("glow", True):
            edge_glow(g, secs[1:-1]); edge_glow(g, secs[1:-1], side=1)
        tip = secs[-1][0]
    elif head == "pike":
        secs = blade_sections(zt - 0.004, d.get("bl", 0.32), d.get("bw", 0.03), d.get("bw", 0.03) * 0.8, 0.0045, 0, 0.0, "point")
        g.blade(secs, 2, edges=2)
        if d.get("glow", True):
            edge_glow(g, secs[1:-1]); edge_glow(g, secs[1:-1], side=1)
        # (lugs below the head)
        g.rb((0, 0, zt - 0.07), (0.012, 0.09, 0.014), 0, 0.003)
        tip = secs[-1][0]
    elif head == "glaive":
        secs = blade_sections(zt - 0.004, d.get("bl", 0.46), d.get("bw", 0.06), d.get("bw", 0.06) * 0.9, 0.004, 0.0025, d.get("curve", 0.12), "clip", lift=0.008)
        g.blade(secs, 2, edges=1)
        if d.get("glow", True):
            edge_glow(g, secs[1:-1])
        tip = secs[-1][0]
    elif head == "voulge":
        # a cleaver blade on the haft's top, its edge toward -y
        secs = blade_sections(zt - 0.12, d.get("bl", 0.30), d.get("bw", 0.10), d.get("bw", 0.10) * 1.1, 0.004, 0.003, 0.0, "clip", lift=-0.035)
        g.blade(secs, 2, edges=1)
        if d.get("glow", True):
            edge_glow(g, secs[1:-1])
        for z in (zt - 0.10, zt - 0.02):
            g.cyl((0, 0, z), "z", hr * 1.4, 0.014, 0, 10)
        tip = secs[-1][0]
    elif head == "lance":
        # a long cone above a vamplate that guards the hand
        g.cyl((0, 0, 0.09), "z", hr * 1.2, 0.07, 0, 14, r2=d.get("vamp", 0.06))
        g.cyl((0, 0, (0.13 + zt) / 2 + 0.03), "z", hr * 1.5, zt - 0.07, region, 12, r2=hr * 0.35)
        g.cyl((0, 0, zt + 0.07), "z", hr * 0.36, 0.05, 2, 10, r2=0.0015)
        if d.get("glow", True):
            g.cyl((0, 0, zt + 0.03), "z", hr * 0.62, 0.012, 3, 10)
        tip = zt + 0.095
    elif head == "mancatcher":
        # a fork that closes round a neck, spikes within
        g.cyl((0, 0, zt - 0.01), "z", hr * 1.5, 0.03, 0, 10)
        for s in (-1, 1):
            g.tube([(0, s * 0.008, zt), (0, s * 0.07, zt + 0.06), (0, s * 0.07, zt + 0.16), (0, s * 0.03, zt + 0.21)], 0.006, 0, 6)
            for zz in (zt + 0.09, zt + 0.14):
                g.rod((0, s * 0.066, zz), (0, s * 0.045, zz + 0.004), 0.003, 2, 5, r2=0.0006)
        g.cyl((0, 0.0, zt + 0.004), "y", 0.006, 0.02, 3, 8)
        tip = zt + 0.215
    elif head in ("axe", "battleaxe", "techaxe"):
        # the head's eye round the haft, a bearded blade toward -y (and toward +y for a battleaxe), the poll a block behind
        hz = zt - d.get("hh", 0.08)
        g.rb((0, 0, hz), (hr * 3.0, hr * 3.2, d.get("hh", 0.08) * 1.1), 0, 0.004)
        sides = (-1, 1) if head == "battleaxe" else (-1,)
        w, h = d.get("aw", 0.12), d.get("hh", 0.08)
        for s in sides:
            n = 5 if HI else 3
            secs = []
            for i in range(n + 1):
                u = i / n
                y = s * (hr * 1.2 + u * w)
                half = h * (0.45 + u * 0.75)
                secs.append((y, hz - half - (u * u) * h * 0.35, hz + half * 0.7, 0.008 * (1 - u * 0.75) + 0.001, 0))
            g.blade(secs, 2, along="y", edges=2)
            if d.get("glow", True):
                y, lo, hi, t, b = secs[-1]
                g.blade([(y - s * 0.004, lo, hi, 0.0016, 0), (y + s * 0.0015, lo + 0.002, hi - 0.002, 0.0008, 0)], 3, along="y", edges=2)
        if head != "battleaxe":
            g.rb((0, hr * 2.3, hz), (hr * 2.4, hr * 2.4, h * 0.7), 0, 0.003)
        if head == "techaxe":
            g.box((0.0, hr * 1.6, hz), (hr * 3.1, hr * 0.6, h * 0.5), 3)
        g.cyl((0, 0, zt + 0.004), "z", hr * 1.3, 0.016, 0, 10)
    elif head == "hammer":
        hz = zt - 0.03
        g.rb((0, 0, hz), (0.052, d.get("hw", 0.15), 0.064), 0, 0.006)
        g.rb((0, -d.get("hw", 0.15) / 2 - 0.004, hz), (0.058, 0.012, 0.07), 2, 0.003)
        g.cyl((0, d.get("hw", 0.15) / 2 + 0.02, hz), "y", 0.004, 0.05, 2, 8, r2=0.02)
        if d.get("glow"):
            for s in (-1, 1):
                g.box((s * 0.0265, 0, hz), (0.002, 0.05, 0.02), 3)
        tip = hz + 0.035
    elif head == "mace":
        hz = zt - 0.045
        g.cyl((0, 0, hz), "z", 0.026, 0.10, 0, 12)
        for k in range(6 if HI else 4):
            a = k * TAU / (6 if HI else 4)
            g.obox((math.cos(a) * 0.034, math.sin(a) * 0.034, hz), (0.024, 0.008, 0.09), 2, rz=a)
        g.cyl((0, 0, zt + 0.012), "z", 0.012, 0.03, 2, 10, r2=0.003)
        if d.get("glow"):
            g.cyl((0, 0, hz), "z", 0.0265, 0.012, 3, 12)
        tip = zt + 0.027
    elif head == "baton":
        g.cyl((0, 0, zt - 0.03), "z", hr * 1.25, 0.06, 0, 10)
        g.cyl((0, 0, zt + 0.008), "z", hr * 1.05, 0.02, 3 if d.get("glow", True) else 0, 10)
        g.cyl((0, 0, zt + 0.021), "z", hr * 0.8, 0.008, 2, 10)
        if d.get("coil"):
            for i in range(4):
                g.ring((0, 0, zt - 0.14 + i * 0.03), "z", hr * 1.05, hr * 0.22, 5, 12, 4)
        tip = zt + 0.025
    elif head == "prod":
        g.cyl((0, 0, zt - 0.02), "z", hr * 1.4, 0.04, 0, 10)
        for s in (-1, 1):
            g.tube([(s * hr * 0.6, 0, zt - 0.002), (s * hr * 1.6, 0, zt + 0.03), (s * hr * 1.2, 0, zt + 0.06)], 0.0035, 2, 5)
            g.cyl((s * hr * 1.2, 0, zt + 0.06), "z", 0.0045, 0.006, 3, 8)
        g.cyl((0, 0, zt + 0.014), "z", 0.004, 0.034, 3, 6)
        tip = zt + 0.063
    elif head == "staff":
        # a lit core in a cage at each end, and (`bands`) rings of the family's colour along the haft
        for e, sgn in ((zt, 1), (zb, -1)):
            g.cyl((0, 0, e - sgn * 0.03), "z", hr * 1.5, 0.03, 0, 10)
            g.cyl((0, 0, e + sgn * 0.035), "z", hr * 0.75, 0.07, 3, 8)
            for k in range(4):
                a = math.pi / 4 + k * math.pi / 2
                g.tube([(math.cos(a) * hr * 1.2, math.sin(a) * hr * 1.2, e - sgn * 0.016), (math.cos(a) * hr * 1.6, math.sin(a) * hr * 1.6, e + sgn * 0.035), (math.cos(a) * hr * 0.6, math.sin(a) * hr * 0.6, e + sgn * 0.075)], 0.0026, 2, 5)
        for i in range(d.get("bands", 0)):
            g.ring((0, 0, (zb + zt) / 2 + (i - (d["bands"] - 1) / 2) * 0.09), "z", hr * 1.05, hr * 0.3, 5, 12, 5)
        tip = zt + 0.078
        zb -= 0.078
    elif head == "blades2":
        # a short blade at each end
        for e, sgn in ((zt, 1), (zb, -1)):
            g.cyl((0, 0, e - sgn * 0.02), "z", hr * 1.4, 0.04, 0, 10)
            # (from inside its collar: the lower one is the upper turned over about its end)
            secs = blade_sections(e - 0.002, 0.2, 0.036, 0.03, 0.004, 0, 0.0, "point")
            if sgn < 0:
                secs = [(2 * e - z, lo, hi, t, b) for (z, lo, hi, t, b) in secs]
            g.blade(secs, 2, edges=2)
            edge_glow(g, secs[1:-1]); edge_glow(g, secs[1:-1], side=1)
        tip = zt + 0.2
        zb -= 0.2
    elif head == "echo":
        # (sonic) brass bells at each end, lit within, rings along the haft
        for e, sgn in ((zt, 1), (zb, -1)):
            near, far = (hr * 1.2, hr * 2.8) if sgn > 0 else (hr * 2.8, hr * 1.2)
            g.cyl((0, 0, e + sgn * 0.02), "z", near, 0.04, 0, 12, r2=far)
            g.cyl((0, 0, e + sgn * 0.036), "z", hr * 2.3, 0.004, 3, 12)
        for i in range(5):
            g.ring((0, 0, (zb + zt) / 2 + (i - 2) * 0.08), "z", hr * 1.05, hr * 0.32, 5, 12, 5)
        tip = zt + 0.04
    # the butt
    butt = d.get("butt", "cap")
    if butt == "cap":
        g.cyl((0, 0, zb + 0.008), "z", hr * 1.3, 0.02, 0, 10)
    elif butt == "spike":
        g.cyl((0, 0, zb + 0.006), "z", hr * 1.3, 0.016, 0, 10)
        g.cyl((0, 0, zb - 0.02), "z", hr * 0.25, 0.04, 2, 8, r2=hr * 1.1)
    off = d.get("off")
    return {"tip": (0, 0, tip), "off": (0, 0, off) if off is not None else None}

def special(g, d):
    kind = d["shape"]
    if kind == "claw":
        # a bar for the fist, a knuckle plate, three blades forward from it
        g.cyl((0, 0, 0), "x", 0.013, 0.09, 1, 10)
        for s in (-1, 1):
            g.rb((s * 0.047, 0, 0.022), (0.008, 0.028, 0.06), 0, 0.002)
        g.rb((0, 0, 0.05), (0.104, 0.03, 0.014), 0, 0.003)
        for x in (-0.032, 0.0, 0.032):
            _blade_at(g, blade_sections(0.052, d.get("bl", 0.17), 0.016, 0.012, 0.0028, 0, 0.0, "point"), x)
        return {"tip": (0, 0, 0.052 + d.get("bl", 0.17)), "off": None}
    if kind == "knuckler":
        # a bar for the fist, joined at its ends to the knuckle plate, a blade forward from it
        g.cyl((0, 0, 0), "x", 0.012, 0.09, 1, 10)
        for s in (-1, 1):
            g.rb((s * 0.046, 0, 0.016), (0.008, 0.024, 0.04), 0, 0.002)
        g.rb((0, 0, 0.03), (0.1, 0.026, 0.026), 0, 0.006)
        if HI:
            for x in (-0.034, -0.011, 0.011, 0.034):
                g.cyl((x, 0, 0.046), "z", 0.0065, 0.012, 2, 8, r2=0.004)
        secs = blade_sections(0.042, 0.13, 0.026, 0.02, 0.0032, 0, 0.0, "point")
        g.blade(secs, 2, edges=2)
        edge_glow(g, secs[1:-1]); edge_glow(g, secs[1:-1], side=1)
        return {"tip": (0, 0, 0.172), "off": None}
    if kind == "gauntlet":
        # a gauntlet from the forearm to the knuckles, lit studs on them
        g.rb((0, 0.004, -0.06), (0.07, 0.06, 0.16), 0, 0.012)
        g.rb((0, 0.0, 0.035), (0.082, 0.05, 0.05), 0, 0.01)
        for x in (-0.027, -0.009, 0.009, 0.027):
            g.cyl((x, 0.004, 0.062), "z", 0.0075, 0.01, 3, 8)
        g.rb((0, 0.032, -0.05), (0.04, 0.006, 0.09), 5, 0.002)
        return {"tip": (0, 0, 0.067), "off": None}
    if kind == "tonfa":
        # a baton with a side handle below it; the hand on the side handle
        g.cyl((0, 0.075, 0.16), "z", 0.016, 0.56, 0, 12)
        g.cyl((0, 0.075, 0.44), "z", 0.017, 0.012, 3, 12)
        g.cyl((0, 0.075, -0.12), "z", 0.0175, 0.012, 0, 12)
        g.cyl((0, 0.02, 0.0), "y", 0.0135, 0.12, 1, 10)
        g.cyl((0, -0.042, 0.0), "y", 0.016, 0.014, 0, 10)
        return {"tip": (0, 0.075, 0.446), "off": None}
    if kind == "cesta":
        # a long curved basket of cane on a glove
        g.rb((0, 0, -0.02), (0.05, 0.05, 0.12), 1, 0.012)
        g.tube([(0, 0.0, 0.02), (0, -0.02, 0.18), (0, -0.07, 0.38), (0, -0.16, 0.52), (0, -0.26, 0.56)], lambda u: 0.024 + 0.016 * math.sin(u * math.pi), 6, 10)
        return {"tip": (0, -0.26, 0.56), "off": None}
    if kind == "warhat":
        # a broad hat whose brim is a blade; held by the brim
        g.cyl((0, 0, 0.2), "y", 0.21, 0.006, 2, 24)
        g.ring((0, 0, 0.2), "y", 0.21, 0.004, 2, 24, 4)
        g.cyl((0, 0.045, 0.2), "y", 0.085, 0.09, 1, 18, r2=0.07)
        g.cyl((0, 0.015, 0.2), "y", 0.088, 0.02, 5, 18)
        return {"tip": (0, 0, 0.41), "off": None}
    if kind == "wristblade":
        # a bracer, the blade out past the hand
        g.rb((0, 0.012, -0.035), (0.06, 0.05, 0.1), 0, 0.008)
        g.rb((0, 0.04, -0.035), (0.032, 0.008, 0.07), 5, 0.002)
        secs = blade_sections(0.0, d.get("bl", 0.24), 0.03, 0.022, 0.003, 0.0018, 0.0, "clip", lift=0.012)
        g.blade(secs, 2, edges=1)
        edge_glow(g, secs[1:-1])
        g.cyl((0, 0.012, 0.016), "z", 0.012, 0.02, 3 if d.get("glow", True) else 0, 10)
        return {"tip": (0, 0.012, d.get("bl", 0.24)), "off": None}

def _blade_at(g, secs, x):
    """a double-edged blade from its sections, moved sideways by x"""
    rings = []
    for (s, lo, hi, t, back) in secs:
        mid = (lo + hi) / 2
        rings.append([g._vert((x + px, a, s), 2) for (px, a) in [(0, lo), (t, mid), (0, hi), (-t, mid)]])
    for ra, rq in zip(rings, rings[1:]):
        for i in range(4):
            j = (i + 1) % 4
            g._face([ra[i], ra[j], rq[j], rq[i]])
    for ring, sec in ((rings[0], secs[0]), (rings[-1], secs[-1])):
        c = g._vert((x, (sec[1] + sec[2]) / 2, sec[0]), 2)
        for i in range(4):
            g._face([ring[i], ring[(i + 1) % 4], c])

def melee(name, d):
    g = Gun(name)
    build = d["build"]
    out = sword(g, d) if build == "sword" else pole(g, d) if build == "pole" else special(g, d)
    ob = g.finish()
    grip = g.at((0, 0, 0))
    sockets = {"grip": grip, "tip": g.at(out["tip"]), "off_hand": g.at(out["off"]) if out.get("off") else grip}
    return ob, sockets

MELEE = {
    # -- swords: the edge toward -y; `glow` the humming edge
    "vibroblade": D(fam="vibro", build="sword", hl=0.15, pommel="emitter", guard="tech", bl=0.62, bw=0.046, tipw=0.036, tip="clip"),
    "vibrosword": D(fam="vibro", build="sword", hl=0.16, pommel="cap", guard="cross", gw=0.07, bl=0.7, bw=0.05, tipw=0.04, edges=2, bt=0.004, tip="point"),
    "warsword": D(fam="ornate", build="sword", hl=0.2, pommel="ball", guard="cross", gw=0.09, bl=0.74, bw=0.06, tipw=0.05, edges=2, bt=0.0045, tip="point"),
    "greatsword": D(fam="heavyblade", build="sword", hl=0.28, hr=0.015, pommel="ball", guard="cross", gw=0.12, bl=0.92, bw=0.07, tipw=0.055, edges=2, bt=0.005, tip="point"),
    "katana": D(fam="vibro", build="sword", hl=0.25, hr=0.0135, pommel="cap", guard="disc", gw=0.075, bl=0.68, bw=0.034, tipw=0.03, curve=0.05, tip="clip"),
    "nodachi": D(fam="vibro", build="sword", hl=0.32, hr=0.014, pommel="cap", guard="disc", gw=0.08, bl=0.92, bw=0.036, tipw=0.03, curve=0.05, tip="clip"),
    "sabre": D(fam="ornate", build="sword", hl=0.13, pommel="cap", guard="knuckle", gw=0.064, bl=0.74, bw=0.032, tipw=0.026, curve=0.06, tip="clip"),
    "cutlass": D(fam="vibro", build="sword", hl=0.13, pommel="cap", guard="cup", gw=0.09, bl=0.56, bw=0.05, tipw=0.056, curve=0.07, tip="clip"),
    "rapier": D(fam="ornate", build="sword", hl=0.12, hr=0.012, pommel="ball", guard="cup", gw=0.1, bl=0.86, bw=0.016, tipw=0.01, edges=2, bt=0.003, tip="point"),
    "stiletto": D(fam="vibro", build="sword", hl=0.11, hr=0.012, pommel="cap", guard="cross", gw=0.05, bl=0.28, bw=0.016, tipw=0.012, edges=2, bt=0.004, tip="point"),
    "hooked": D(fam="vibro", build="sword", hl=0.15, pommel="emitter", guard="tech", bl=0.6, bw=0.044, tipw=0.04, tip="clip", hook=True),
    "jagged": D(fam="heavyblade", build="sword", hl=0.15, pommel="spike", guard="bar", gw=0.08, bl=0.62, bw=0.05, tipw=0.04, tip="clip", jag=7),
    "doublesword": D(fam="vibro", build="sword", hl=0.26, pommel="none", guard="bar", gw=0.07, bl=0.56, bw=0.04, tipw=0.032, tip="clip", two=True),
    "dagger": D(fam="vibro", build="sword", hl=0.11, hr=0.012, pommel="emitter", guard="tech", gw=0.05, bl=0.22, bw=0.032, tipw=0.026, tip="clip"),
    "knife": D(fam="vibro", build="sword", hl=0.11, hr=0.012, pommel="cap", guard="bar", gw=0.04, bl=0.17, bw=0.028, tipw=0.024, tip="clip"),
    "techblade": D(fam="tech", build="sword", hl=0.12, hr=0.013, pommel="emitter", guard="tech", gw=0.05, bl=0.26, bw=0.036, tipw=0.03, tip="point", edges=2),
    "cutter": D(fam="tech", build="sword", hl=0.12, hr=0.015, pommel="cap", guard="collar", bl=0.12, bw=0.03, tipw=0.032, tip="square"),
    "shiv": D(fam="disruptor", build="sword", hl=0.1, hr=0.012, wood=True, pommel="none", guard="none", bl=0.16, bw=0.024, tipw=0.018, tip="point", edges=2),
    "wristblade": D(fam="vibro", build="special", shape="wristblade", bl=0.24),
    "claw": D(fam="vibro", build="special", shape="claw", bl=0.16),
    "knuckler": D(fam="vibro", build="special", shape="knuckler"),
    "gauntlet": D(fam="riot", build="special", shape="gauntlet"),
    "tonfa": D(fam="riot", build="special", shape="tonfa"),
    "cesta": D(fam="primitive", build="special", shape="cesta"),
    "warhat": D(fam="primitive", build="special", shape="warhat"),
    # -- hafted: the head at the haft's top; `gp` how far up from the butt the hand is
    "baton": D(fam="riot", build="pole", L=0.56, hr=0.014, gp=0.2, head="baton", wraps=[0.0], wl=0.13, glow=False),
    "shockbaton": D(fam="electro", build="pole", L=0.56, hr=0.014, gp=0.2, head="baton", wraps=[0.0], wl=0.13, coil=True),
    "prod": D(fam="riot", build="pole", L=0.86, hr=0.013, gp=0.18, head="prod", wraps=[0.0], wl=0.14),
    "mace": D(fam="heavyblade", build="pole", L=0.6, hr=0.015, gp=0.14, head="mace", wraps=[0.0], wl=0.13, glow=True),
    "hammer": D(fam="heavyblade", build="pole", L=0.7, hr=0.016, gp=0.14, head="hammer", hw=0.15, wraps=[0.0], wl=0.14),
    "electrohammer": D(fam="electro", build="pole", L=0.74, hr=0.017, gp=0.14, head="hammer", hw=0.17, wraps=[0.0], wl=0.14, glow=True),
    "axe": D(fam="vibro", build="pole", L=0.66, hr=0.015, gp=0.14, head="axe", haft="wood", aw=0.11, hh=0.08, wraps=[0.0], wl=0.13),
    "techaxe": D(fam="tech", build="pole", L=0.62, hr=0.015, gp=0.14, head="techaxe", aw=0.1, hh=0.07, wraps=[0.0], wl=0.13),
    "battleaxe": D(fam="heavyblade", build="pole", L=1.0, hr=0.017, gp=0.12, head="battleaxe", haft="wood", aw=0.13, hh=0.1, wraps=[0.0, 0.3], wl=0.12, off=0.3),
    "buster": D(fam="heavyblade", build="sword", hl=0.26, hr=0.016, pommel="ball", guard="tech", gw=0.1, bl=0.76, bw=0.15, tipw=0.16, tip="square", bt=0.006, back=0.005),
    "voulge": D(fam="electro", build="pole", L=1.5, hr=0.016, gp=0.3, head="voulge", bl=0.32, bw=0.1, wraps=[0.0, 0.32], wl=0.12, off=0.32),
    "spear": D(fam="vibro", build="pole", L=1.5, hr=0.014, gp=0.3, head="spear", haft="wood", bl=0.26, bw=0.05, wraps=[0.0], wl=0.12, butt="spike"),
    "pike": D(fam="vibro", build="pole", L=1.75, hr=0.015, gp=0.32, head="pike", bl=0.34, bw=0.032, wraps=[0.0, 0.34], wl=0.12, butt="spike", off=0.34),
    "lance": D(fam="ornate", build="pole", L=1.8, hr=0.017, gp=0.12, head="lance", haft="metal", vamp=0.065, wraps=[0.0], wl=0.12),
    "glaive": D(fam="vibro", build="pole", L=1.5, hr=0.015, gp=0.3, head="glaive", bl=0.46, bw=0.06, wraps=[0.0, 0.3], wl=0.12, off=0.3),
    "mancatcher": D(fam="riot", build="pole", L=1.5, hr=0.015, gp=0.3, head="mancatcher", wraps=[0.0, 0.3], wl=0.12, off=0.3),
    "electrostaff": D(fam="electro", build="pole", L=1.5, hr=0.015, gp=0.38, head="staff", wraps=[0.0, 0.36], wl=0.14, butt="none", off=0.36),
    "techstaff": D(fam="tech", build="pole", L=1.5, hr=0.016, gp=0.38, head="staff", bands=3, wraps=[0.0, 0.36], wl=0.12, butt="none", off=0.36),
    "vibrostaff": D(fam="vibro", build="pole", L=1.3, hr=0.015, gp=0.4, head="blades2", haft="wrap", wraps=[0.0, 0.3], wl=0.12, butt="none", off=0.3),
    "echostaff": D(fam="sonic", build="pole", L=1.5, hr=0.016, gp=0.38, head="echo", wraps=[0.0, 0.36], wl=0.14, butt="none", off=0.36),
}

# ---- Scopes: a tube in two rings on a plate that sits on the rail, an objective bell at the front, an eyepiece at the back ---------------------------------
# The origin is the middle of the underside of the plate (the point that goes on the rail's top); the tube lies along z, the objective at +z.
SCOPES = {
    # name: (zoom, tube length, tube radius, objective radius, eyepiece radius)
    "2x": (2.0, 0.095, 0.0125, 0.019, 0.0150),
    "3x": (3.0, 0.125, 0.0135, 0.023, 0.0155),
    "4x": (4.0, 0.155, 0.0145, 0.027, 0.0165),
    "6x": (6.0, 0.195, 0.0155, 0.033, 0.0175),
}
def scope(name):
    zoom, L, r, ro, re = SCOPES[name]
    g = Gun(f"scope_{name}")
    seg = 14 if HI else 8
    ay = max(0.006 + r + 0.004, ro + 0.006)   # the tube's axis above the plate (high enough for the objective bell to clear the rail)
    g.rb((0, 0.003, 0), (0.020, 0.006, L * 0.70), 1, 0.0015)
    for z in (-L * 0.28, L * 0.28):
        g.rb((0, 0.003 + (ay - 0.003) / 2, z), (0.015, ay - 0.003 + 0.004, 0.014), 1, 0.0015)
        g.cyl((0, ay, z), "z", r * 1.28, 0.014, 1, seg)
    g.cyl((0, ay, 0), "z", r, L, 0, seg)
    # the objective bell widens from the tube, the eyepiece swells a little
    g.cyl((0, ay, L / 2 + 0.014), "z", r, 0.028, 0, seg, r2=ro)
    g.cyl((0, ay, L / 2 + 0.034), "z", ro, 0.012, 0, seg)
    g.cyl((0, ay, L / 2 + 0.0405), "z", ro * 0.86, 0.001, 4, seg)
    g.cyl((0, ay, -L / 2 - 0.010), "z", re, 0.022, 0, seg, r2=r)
    g.cyl((0, ay, -L / 2 - 0.022), "z", re, 0.012, 1, seg)
    g.cyl((0, ay, -L / 2 - 0.0285), "z", re * 0.78, 0.001, 4, seg)
    # the turrets (elevation on top, windage on the side) and a ring where the zoom turns
    g.cyl((0, ay + r + 0.004, -L * 0.04), "y", 0.0058, 0.012, 2, 8)
    g.cyl((r + 0.004, ay, -L * 0.04), "x", 0.0058, 0.012, 2, 8)
    g.cyl((0, ay, -L * 0.30), "z", r * 1.22, 0.016, 2, seg)
    ob = g.finish()
    return ob, {"mount": g.at((0, 0, 0)), "eye": g.at((0, ay, -L / 2 - 0.03))}, zoom

# ---- A look at it ------------------------------------------------------------------------------------------------------------------------------
# (the code's paint, near enough to judge a design by: client/src/components/Map/interiors/weapons.ts PAINT)
PREVIEW_PAINT = {
    "blaster": ["#3b4149", "#1d2024", "#9aa5b1", "#ff5a36", "#0b1016", "#6b737d", "#5a3d26"],
    "heavy": ["#4b5342", "#22251f", "#8d969c", "#ff7a2a", "#0d1210", "#c9a227", "#5a3d26"],
    "sniper": ["#8b7d5e", "#3a3226", "#7f878f", "#ff3b3b", "#0b1016", "#5c5240", "#5a3d26"],
    "ion": ["#d9dee4", "#2b3a52", "#aab6c2", "#6fb8ff", "#0c1a2a", "#3b7fd9", "#5a3d26"],
    "disruptor": ["#1c1e21", "#2b2e31", "#5b636b", "#6cff3a", "#050806", "#2f7d24", "#5a3d26"],
    "incinerator": ["#8a2b1d", "#1f1c1a", "#a59e96", "#ff8a1f", "#120a06", "#e0a526", "#5a3d26"],
    "cryo": ["#dbe9ee", "#3a4b57", "#b4c3cc", "#93ecff", "#0f2430", "#3fb3d9", "#5a3d26"],
    "lightning": ["#3b3448", "#1e1a26", "#b8763a", "#b48cff", "#0d0a14", "#6a4bc6", "#5a3d26"],
    "sonic": ["#a8843a", "#3a2a1a", "#d0ad66", "#ffc14d", "#1a1208", "#7d5a22", "#5a3d26"],
    "radiation": ["#3b3e36", "#22241f", "#8b9086", "#c4ff3a", "#0b0d08", "#d8c12c", "#5a3d26"],
    "shatter": ["#cfcac0", "#4a4744", "#8c9096", "#e6ecff", "#1a1a1c", "#b0352a", "#5a3d26"],
    "switch": ["#3c4a5e", "#22262c", "#a6b0bb", "#ff4fb0", "#0b0f16", "#f0a030", "#5a3d26"],
    "slug": ["#2e3540", "#1f2226", "#8e969f", "#ffb347", "#0a0c10", "#b08d57", "#7a4e2a"],
    "smart": ["#9aa3ad", "#2a2e33", "#c8d0d8", "#ff2f4f", "#0b0f16", "#e0e4e8", "#5a3d26"],
    "pellets": ["#3f4540", "#1f2226", "#8e969f", "#ffb347", "#0a0c10", "#c46a2a", "#6e4526"],
    "needle": ["#e3e8ec", "#2c3238", "#aab4bd", "#3fe0c0", "#0c1416", "#2bb3a0", "#5a3d26"],
    "beam": ["#e8eaee", "#303540", "#b9c2cc", "#ff4d6d", "#12202e", "#c43a5a", "#5a3d26"],
    "stealth": ["#16181b", "#1b1d20", "#2c3036", "#3a6a9a", "#08090b", "#24272b", "#5a3d26"],
    "rail": ["#2f343b", "#1c1f23", "#c3cbd3", "#7cc8ff", "#0a0f14", "#4f6d8a", "#5a3d26"],
    "launcher": ["#4b5536", "#23261d", "#8a8f86", "#ff9a3c", "#0d100a", "#d6b22a", "#5a3d26"],
    "vapor": ["#5d6b5a", "#262a24", "#9aa39a", "#b6ff6a", "#0e140c", "#8fae3a", "#5a3d26"],
    "borifle": ["#4a3a2c", "#2a211a", "#b08a52", "#c48bff", "#120d0a", "#7a5a3a", "#5a3d26"],
    "vibro": ["#4a525c", "#22252a", "#c9d1d9", "#9fe8ff", "#0b0f14", "#4f7aa8", "#5a3d26"],
    "heavyblade": ["#3a3f45", "#3a2a20", "#b5bdc5", "#ffb070", "#0b0f14", "#8a6a3a", "#4a3020"],
    "ornate": ["#b08d3a", "#4a1f1f", "#d6dde4", "#9fe8ff", "#0b0f14", "#6a2a2a", "#4a3020"],
    "electro": ["#3a3f47", "#1d2024", "#8a949e", "#7fd4ff", "#0a0e14", "#2f6fb0", "#4a3020"],
    "riot": ["#1f2226", "#2a2d31", "#7a838c", "#e8f4ff", "#0a0c0e", "#e0b020", "#4a3020"],
    "tech": ["#5b636d", "#26292e", "#aab4be", "#3fe8d0", "#0b1218", "#2a8f86", "#4a3020"],
    "primitive": ["#6a5a40", "#4a3a2a", "#b0b5b8", "#ffd27a", "#0b0f14", "#8a6a40", "#8a6238"],
}
def paint_for_preview(ob, fam):
    me = ob.data
    pal = PREVIEW_PAINT.get(fam, PREVIEW_PAINT["blaster"])
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    reg = me.attributes["_REGION"].data
    ao = me.attributes["_AO"].data
    for i in range(len(me.vertices)):
        hx = pal[min(int(round(reg[i].value)), len(pal) - 1)]
        rgb = [int(hx[k:k + 2], 16) / 255 for k in (1, 3, 5)]
        k = 0.55 + 0.45 * ao[i].value
        col.data[i].color = (rgb[0] ** 2.2 * k, rgb[1] ** 2.2 * k, rgb[2] ** 2.2 * k, 1)
    me.color_attributes.active_color = col

def preview(ob, path, view, res=(900, 420)):
    scn = bpy.context.scene
    scn.render.engine = "BLENDER_WORKBENCH"
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.display.shading.light = "STUDIO"
    scn.display.shading.color_type = "VERTEX"
    scn.display.shading.show_cavity = True
    cam = bpy.data.objects.get("cam") or bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    if "cam" not in bpy.context.scene.objects:
        bpy.context.collection.objects.link(cam)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 1.15 * max(ob.dimensions) + 0.04
    # (Blender's y is the code's -z: the muzzle points along -y; the side view looks along x from the gun's left)
    if view == "side":
        cam.location = Vector((2.0, 0, 0))
        cam.rotation_euler = (math.pi / 2, 0, math.pi / 2)
    else:
        cam.location = Vector((1.2, 1.4, 0.9))
        cam.rotation_euler = (math.radians(65), 0, math.radians(140))
    scn.camera = cam
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o is not ob
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)

def boxed(ob):
    return [round(c, 4) for c in (*[-x / 2 for x in (ob.dimensions.x, ob.dimensions.z, ob.dimensions.y)], *[x / 2 for x in (ob.dimensions.x, ob.dimensions.z, ob.dimensions.y)])]

def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    made, kit = [], {}
    only = arg("--only")
    wanted = lambda n: not only or n in only.split(",")
    for name, d in GUNS.items():
        if not wanted(f"gun_{name}"):
            continue
        ob, sockets = gun(f"gun_{name}", d)
        made.append((ob, d["fam"]))
        kit[f"gun_{name}"] = {"sockets": sockets, "box": boxed(ob), "tris": sum(len(p.vertices) - 2 for p in ob.data.polygons), "family": d["fam"], "size": d["size"], **({"optic": d["optic"]} if d.get("optic") else {})}
    for name, d in MELEE.items():
        if not wanted(f"melee_{name}"):
            continue
        ob, sockets = melee(f"melee_{name}", d)
        made.append((ob, d["fam"]))
        kit[f"melee_{name}"] = {"sockets": sockets, "box": boxed(ob), "tris": sum(len(p.vertices) - 2 for p in ob.data.polygons), "family": d["fam"], "size": "melee"}
    for name in SCOPES:
        if not wanted(f"scope_{name}"):
            continue
        ob, sockets, zoom = scope(name)
        made.append((ob, "blaster"))
        kit[f"scope_{name}"] = {"sockets": sockets, "zoom": zoom, "box": boxed(ob), "tris": sum(len(p.vertices) - 2 for p in ob.data.polygons)}
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        for ob, fam in made:
            paint_for_preview(ob, fam)
            for view in ("side", "three"):
                preview(ob, os.path.join(PREVIEW, f"{ob.name}_{view}.png"), view, (600, 280))
            ob.data.color_attributes.remove(ob.data.color_attributes["Col"])
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o, _ in made:
        o.select_set(True)
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "weapons.glb" if HI else "weapons.lo.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_attributes=True, export_normals=False, export_texcoords=False, export_materials="NONE", export_yup=True, export_apply=False)
    if HI and not only:
        with open(os.path.join(ROOT, "shared", "art", "weaponKit.json"), "w") as fh:
            json.dump(kit, fh, indent=1)
    print("WEAPONS", path, len(kit), sum(v["tris"] for v in kit.values()), {k: v["tris"] for k, v in kit.items()})

if __name__ == "__main__":
    main()
