#!/usr/bin/env python3
"""Downloads all third-party assets into public/assets. Every source is CC0 except
Soldier.glb (three.js example, a Mixamo character: usable inside a game, not for
redistribution on its own). Re-runnable: existing files are skipped."""
import io, json, os, sys, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.join(os.path.dirname(__file__), "..", "public", "assets")
UA = {"User-Agent": "frontline-asset-fetch/1.0"}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120).read()

def save(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(data)

# name -> (ambientCG id, resolution)
TEXTURES = {
    "asphalt": ("Asphalt026C", "2K"), "concrete": ("Concrete034", "2K"),
    "paving": ("PavingStones070", "1K"), "grass": ("Grass004", "2K"),
    "brick": ("Bricks075A", "1K"), "siding": ("WoodSiding008", "1K"),
    "roof": ("RoofingTiles012A", "1K"), "plaster": ("PaintedPlaster017", "1K"),
    "woodfloor": ("WoodFloor051", "1K"), "wood": ("Wood049", "1K"),
    "corrugated": ("CorrugatedSteel005", "1K"), "paintmetal": ("PaintedMetal004", "1K"),
    "gunmetal": ("Metal032", "1K"), "rust": ("Rust004", "1K"),
    "fabric": ("Fabric045", "1K"), "plate": ("DiamondPlate008C", "1K"),
    "tiles": ("Tiles074", "1K"),
}
SUFFIX = {"_Color.jpg": "color", "_NormalGL.jpg": "normal", "_Roughness.jpg": "rough",
          "_AmbientOcclusion.jpg": "ao", "_Metalness.jpg": "metal"}

def texture(item):
    name, (aid, res) = item
    out = os.path.join(ROOT, "tex", name)
    if os.path.exists(os.path.join(out, "color.jpg")):
        return
    try:
        z = zipfile.ZipFile(io.BytesIO(get(f"https://ambientcg.com/get?file={aid}_{res}-JPG.zip")))
    except Exception as e:
        print("FAIL texture", name, aid, e); return
    for n in z.namelist():
        for s, k in SUFFIX.items():
            if n.endswith(s):
                save(os.path.join(out, k + ".jpg"), z.read(n))
    print("texture", name)

MODELS = ["covered_car", "concrete_road_barrier", "street_lamp_01", "fire_hydrant",
          "metal_trash_can", "wooden_crate_02", "Barrel_01", "barrel_03", "Sofa_01",
          "CoffeeTable_01", "Television_01", "painted_wooden_cabinet", "steel_frame_shelves_01",
          "overhead_crane", "old_tyre", "portable_generator", "shrub_04", "exterior_aircon_unit",
          "utility_box_01", "propane_tank", "cardboard_box_01", "wooden_picnic_table",
          "metal_tool_chest", "old_military_crate"]

def model(mid):
    out = os.path.join(ROOT, "models", mid)
    if os.path.exists(os.path.join(out, "model.gltf")):
        return
    try:
        info = json.loads(get(f"https://api.polyhaven.com/files/{mid}"))
        g = info["gltf"]["1k"]["gltf"]
        for rel, inc in g.get("include", {}).items():
            save(os.path.join(out, rel), get(inc["url"]))
        save(os.path.join(out, "model.gltf"), get(g["url"]))
        print("model", mid)
    except Exception as e:
        print("FAIL model", mid, e)

def single(item):
    rel, url = item
    p = os.path.join(ROOT, rel)
    if not os.path.exists(p):
        save(p, get(url)); print("file", rel)

PH = "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/"
SINGLES = [
    ("sky/day.hdr", PH + "kloofendal_48d_partly_cloudy_puresky_2k.hdr"),
    ("sky/dusk.hdr", PH + "kloppenheim_06_puresky_2k.hdr"),
    ("soldier.glb", "https://threejs.org/examples/models/gltf/Soldier.glb"),
]

with ThreadPoolExecutor(6) as ex:
    list(ex.map(texture, TEXTURES.items()))
    list(ex.map(model, MODELS))
    list(ex.map(single, SINGLES))
