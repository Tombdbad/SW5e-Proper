# The species heads' texture set (2026-11-05): client/public/textures/figure/species/{diffuse,normal}.jpg, 2048 x 2048, the atlas
# tools/blender/build-species.py lays out (a cell a head: its CELLS, written to shared/art/speciesHeads.json; 512 a cell in a grid of 4 until 2026-11-29, 409 in a
# grid of 5 until 2026-11-30, 341 in a grid of 6 since). Made from what that script bakes into tools/refs/cache/species/ (species_<key>_{normal,ao,color}.png, 512
# each, from a live run in Mixar or a headless run with --maps), each fitted to its cell:
#   python tools/build-species-textures.py [<maps-dir>]          (with numpy and Pillow)
#   blender --background --python tools/build-species-textures.py -- [<maps-dir>]      (2026-11-29: Blender's own Python, which has numpy but not Pillow)
# (2026-11-30: give Blender the maps' folder as an absolute path, here and to build-species.py's --maps: it reads and writes images relative to a folder of its own,
# and a relative one is not found, nor are the maps it bakes written where they should be)
# normal: the baked tangent-space normals of the high head; diffuse: a PALE map (the vertex colour, the skin, multiplies it): the baked colour
# (mottling, the grooves between scales, darker lips, a paler throat) times the baked occlusion, mean about 0.88 like the other sets.
# (2026-12-28: `--only keldor[,...]` puts those heads' cells into the maps as they are, for when the other heads' bakes are not on this PC)
# A cell's v counts up from the bottom of the atlas (Blender's), so its rows in the picture start at (1 - v0 - dv) from the top.
import json, os, sys
import numpy as np

try:
    from PIL import Image
except ImportError:
    Image = None

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
ONLY = ARGS.pop(ARGS.index("--only") + 1).split(",") if "--only" in ARGS else []
ARGS = [a for a in ARGS if a != "--only"]
MAPS = os.path.abspath(ARGS[0]) if ARGS else os.path.join(ROOT, "tools", "refs", "cache", "species")
OUT = os.path.join(ROOT, "client", "public", "textures", "figure", "species")
A = 2048


def load(path, n, grey):
    """a map as an n by n array (rows from the top), RGB 0..255, or one channel 0..1 if grey"""
    if Image:
        im = Image.open(path).convert("L" if grey else "RGB").resize((n, n), Image.BICUBIC)
        a = np.asarray(im, np.float32)
        return a / 255 if grey else a
    import bpy
    im = bpy.data.images.load(path, check_existing=False)
    im.colorspace_settings.name = "Non-Color"
    im.scale(n, n)
    a = np.array(im.pixels[:], np.float32).reshape(n, n, im.channels)[::-1, :, :3]
    bpy.data.images.remove(im)
    return a.mean(axis=2) if grey else a * 255


def save(a, path):
    """an RGB array (rows from the top, 0..255) as a JPEG"""
    if Image:
        Image.fromarray(a.astype(np.uint8)).save(path, quality=88)
        return
    import bpy
    h, w = a.shape[:2]
    # (a byte image: its pixels are written as they are, no colour transform)
    im = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    im.colorspace_settings.name = "Non-Color"
    px = np.ones((h, w, 4), np.float32)
    px[:, :, :3] = a[::-1] / 255
    im.pixels.foreach_set(px.ravel())
    im.file_format = "JPEG"
    im.save(filepath=path, quality=88)
    bpy.data.images.remove(im)


heads = json.load(open(os.path.join(ROOT, "shared", "art", "speciesHeads.json")))
nor = np.zeros((A, A, 3), np.float32)
nor[:] = (128, 128, 255)
dif = np.full((A, A, 3), 230, np.float32)
if ONLY:
    nor = load(os.path.join(OUT, "normal.jpg"), A, False).copy()
    dif = load(os.path.join(OUT, "diffuse.jpg"), A, False).copy()
for key, h in heads.items():
    if ONLY and key not in ONLY:
        continue
    u0, v0, du, dv = h["cell"]
    x0, y0, n = int(round(u0 * A)), int(round((1 - v0 - dv) * A)), int(du * A)
    N = load(os.path.join(MAPS, f"species_{key}_normal.png"), n, False)
    C = load(os.path.join(MAPS, f"species_{key}_color.png"), n, True)
    AO = load(os.path.join(MAPS, f"species_{key}_ao.png"), n, True)
    nor[y0:y0 + n, x0:x0 + n] = N
    dif[y0:y0 + n, x0:x0 + n] = (np.clip(C * (0.35 + 0.65 * AO), 0, 1) * 255)[..., None]
os.makedirs(OUT, exist_ok=True)
save(nor, os.path.join(OUT, "normal.jpg"))
save(dif, os.path.join(OUT, "diffuse.jpg"))
print("species textures", OUT, len(heads), "heads")
