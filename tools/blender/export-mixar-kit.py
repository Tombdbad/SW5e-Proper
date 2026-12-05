# The modular building kit out of the Mixar project "SW5e_assets" (2026-12-05; the user: "read SW5e_assets.mixar ... ENSURE that ALL of these assets are available in-game").
# The pieces were built in Mixar on 2026-11-09 (scripted geometry, unwrapped, per-vertex occlusion and regions); the scripts that made them were not kept, so the .mixar is their
# source and this script is how they come out of it. It writes, in the format the game reads (one node per piece at the origin, named `sw5e_<ext|int>_...`, no materials,
# the attributes _REGION and _AO, normals and texture coordinates, Y up):
#   client/public/figures/modular_ext.glb   the collections EXT_<pack>, EXT_curved and EXT_curved_radii
#   client/public/figures/modular_int.glb   the collections INT_<style> (walls, floors, columns, stairs, rails), INT_corridor_<family>, INT_curved_walls and INT_corridor_curved
# and the matching entries of shared/art/modularKit.json (box in the glb's own frame, triangles, regions). The furniture (INT_cantina, INT_living, INT_tech, ...) stays in
# client/public/assets/mixar-modular, one vertex-coloured file a piece, as it was exported first.
#
#   mixar.exe --background --factory-startup --disable-autoexec <ABS PATH>\SW5e_assets.mixar --python tools/blender/export-mixar-kit.py -- <ABS REPO ROOT> [--check]
# (Blender 5.3 opens the file too.) --check writes nothing: it prints, for each piece, how its triangles and box compare with the catalogue.
import bpy, json, os, sys

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ROOT = os.path.abspath(args[0]) if args else os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CHECK = "--check" in args
CATALOGUE = os.path.join(ROOT, "shared", "art", "modularKit.json")
OUT = os.path.join(ROOT, "client", "public", "figures")

EXT = ["EXT_desert", "EXT_classical", "EXT_deco", "EXT_industrial", "EXT_hull", "EXT_frontier", "EXT_curved", "EXT_curved_radii"]
INT = ["INT_desert", "INT_imperial", "INT_palace", "INT_republic", "INT_workshop", "INT_medical", "INT_corridor_imperial", "INT_corridor_hull", "INT_curved_walls", "INT_corridor_curved"]


def pieces(names):
    out = []
    for cname in names:
        col = bpy.data.collections.get(cname)
        if col is None:
            raise SystemExit("no collection %s in the project" % cname)
        for ob in col.objects:
            if ob.type == "MESH" and ob.name.startswith("sw5e_"):
                out.append(ob)
    return sorted(out, key=lambda o: o.name)


def entry(ob, file):
    me = ob.data
    # glTF's frame: x, z, -y (Blender's z up becomes y up)
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.z for v in me.vertices]
    zs = [-v.co.y for v in me.vertices]
    regions = sorted({int(round(d.value)) for d in me.attributes["_REGION"].data}) if "_REGION" in me.attributes else []
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    # (two places, a whole number without its point, as the catalogue was first written)
    r = lambda v: int(round(v, 2)) if round(v, 2) == int(round(v, 2)) else round(v, 2)
    return {"file": file, "box": [r(min(xs)), r(min(ys)), r(min(zs)), r(max(xs)), r(max(ys)), r(max(zs))], "tris": tris, "regions": regions}


def export(obs, path):
    # Copies at the origin, stripped of materials, in a scene of their own: the project's own objects are not touched
    scene = bpy.data.scenes.new("kit_export")
    made = []
    for ob in obs:
        me = ob.data.copy()
        me.materials.clear()
        cp = bpy.data.objects.new("tmp_" + ob.name, me)
        scene.collection.objects.link(cp)
        made.append((cp, ob.name))
    # (the copies take the pieces' own names once the originals are out of the way of the exporter: it names nodes by object)
    win = bpy.context.window
    old = win.scene
    win.scene = scene
    renamed = []
    for cp, name in made:
        orig = bpy.data.objects[name]
        orig.name = name + "__orig"
        renamed.append(orig)
        cp.name = name
        cp.data.name = name
    try:
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_active_scene=True, export_materials="NONE", export_attributes=True,
                                  export_vertex_color="NONE", export_normals=True, export_texcoords=True, export_yup=True, export_apply=True,
                                  export_extras=False, export_cameras=False, export_lights=False, export_animations=False, export_skins=False, export_morph=False)
    finally:
        win.scene = old
        for cp, name in made:
            bpy.data.objects.remove(cp)
        for orig in renamed:
            orig.name = orig.name[: -len("__orig")]
        bpy.data.scenes.remove(scene)
    print("wrote", path, len(obs), "pieces", os.path.getsize(path), "bytes")


cat = json.load(open(CATALOGUE))
for names, file, glb in [(EXT, "ext", "modular_ext.glb"), (INT, "int", "modular_int.glb")]:
    obs = pieces(names)
    for ob in obs:
        key = ob.name[len("sw5e_"):]
        e = entry(ob, file)
        old = cat.get(key)
        if old is None:
            print("new", key, e["tris"], "tris")
        elif old.get("tris") != e["tris"] or max(abs(a - b) for a, b in zip(old["box"], e["box"])) > 0.011:
            print("changed", key, old.get("tris"), "->", e["tris"], old["box"], "->", e["box"])
            cat[key] = e
        if old is None:
            cat[key] = e
    if not CHECK:
        export(obs, os.path.join(OUT, glb))
if not CHECK:
    with open(CATALOGUE, "w") as f:
        json.dump(cat, f, indent=1)
    print("catalogue", len(cat), "entries")
