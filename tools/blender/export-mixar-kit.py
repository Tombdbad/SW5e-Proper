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


# ---- The list of everything in the project (2026-12-05): shared/art/mixarAssets.json, which tests/interiors/mixarAssets.test.ts checks the game against ----------------
# One entry an asset: its name in the game (the file's node or file, without the project's `sw5e_` / `claude_` prefix), the collection it is in, what kind of thing it is, its
# triangles and its size (x, up, depth; metres = squares of the map). The vignettes (VIG_*, claude_vig_*: the pieces set out as buildings and rooms, to show how they go
# together), the review copies and reference cards of the species heads and the scene's own camera, lights and cube are not assets and are left out.
def manifest():
    groups = {"EXT_": "exterior", "INT_curved_furniture": "furniture", "INT_cantina": "furniture", "INT_living": "furniture", "INT_tech": "furniture", "INT_medical_gear": "furniture",
              "INT_palace_furniture": "furniture", "INT_workshop_gear": "furniture", "INT_": "interior", "claude_arch": "architecture", "claude_species": "species",
              "megascans_tree_village": "megascans", "megascans_trees": "megascans"}
    out = []
    for col in bpy.data.collections:
        if col.name.startswith("VIG_") or col.name in ("Collection", "SW5e_Modular_Packs"):
            continue
        group = next((g for k, g in groups.items() if col.name.startswith(k)), None)
        if group is None:
            continue
        for ob in sorted(col.objects, key=lambda o: o.name):
            if ob.type not in ("MESH", "EMPTY") or ob.name.startswith("claude_vig_"):
                continue
            if group == "species" and not (ob.name.startswith("sphead_") or ob.name.startswith("horns_") or ob.name.startswith("head_tentacles")) or ob.name.endswith("_r"):
                continue
            if group == "megascans" and not ob.name.startswith("ms_"):
                continue
            name = ob.name
            for p in ("sw5e_", "claude_"):
                if name.startswith(p):
                    name = name[len(p):]
            name = name[: -len("_review")] if name.endswith("_review") else name
            entry = {"name": name, "collection": col.name, "group": group}
            if ob.type == "MESH":
                me = ob.data
                xs = [v.co.x for v in me.vertices] or [0]
                ys = [v.co.y for v in me.vertices] or [0]
                zs = [v.co.z for v in me.vertices] or [0]
                entry["tris"] = sum(len(p.vertices) - 2 for p in me.polygons)
                entry["size"] = [round(max(xs) - min(xs), 2), round(max(zs) - min(zs), 2), round(max(ys) - min(ys), 2)]
            else:
                kids = [c for c in ob.children_recursive if c.type == "MESH"]
                entry["tris"] = sum(sum(len(p.vertices) - 2 for p in c.data.polygons) for c in kids)
            if "module" in ob.keys():
                entry["module"] = str(ob["module"])
            out.append(entry)
    return out


if "--manifest" in args:
    path = os.path.join(ROOT, "shared", "art", "mixarAssets.json")
    with open(path, "w") as f:
        json.dump({"_": "Every asset of the Mixar project SW5e_assets (Documents/SW5e_assets.mixar on the PC), read by tools/blender/export-mixar-kit.py --manifest; where each is in the game: tests/interiors/mixarAssets.test.ts", "assets": manifest()}, f, indent=1)
    print("manifest", path)
