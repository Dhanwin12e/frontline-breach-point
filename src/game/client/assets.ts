import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { patchProbes } from "./probes";

const gltfLoader = new GLTFLoader();
const cache = new Map<string, Promise<unknown>>();
function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = fn();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

export let textureSize = 2048;
export let anisotropy = 8;
export function setTextureQuality(q: "low" | "medium" | "high") {
  const size = q === "low" ? 512 : q === "medium" ? 1024 : 2048;
  const an = q === "low" ? 2 : q === "medium" ? 4 : 16;
  if (size !== textureSize) {
    for (const k of [...cache.keys()]) if (k.startsWith("tex:")) cache.delete(k);
    for (const k of [...materials.keys()]) materials.delete(k);
  }
  textureSize = size;
  anisotropy = an;
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("Failed to load " + url));
    img.src = url;
  });
}

function texture(set: string, map: string, srgb: boolean): Promise<THREE.Texture | null> {
  return once(`tex:${set}/${map}`, async () => {
    let img: HTMLImageElement;
    try { img = await loadImage(`/assets/tex/${set}/${map}.jpg`); } catch { return null; }
    let src: TexImageSource = img;
    if (img.width > textureSize) {
      const c = document.createElement("canvas");
      c.width = textureSize;
      c.height = Math.round((img.height * textureSize) / img.width);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      src = c;
    }
    const t = new THREE.Texture(src as HTMLImageElement);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.needsUpdate = true;
    return t;
  });
}

export type PBR = { map: THREE.Texture | null; normalMap: THREE.Texture | null; roughnessMap: THREE.Texture | null; metalnessMap: THREE.Texture | null; aoMap: THREE.Texture | null };
const sets = new Map<string, PBR>();
export async function loadSet(name: string) {
  const [map, normalMap, roughnessMap, metalnessMap, aoMap] = await Promise.all([
    texture(name, "color", true), texture(name, "normal", false), texture(name, "rough", false),
    ["gunmetal", "paintmetal", "plate", "rust", "corrugated"].includes(name) ? texture(name, "metal", false) : Promise.resolve(null),
    ["asphalt", "grass", "brick", "paving", "roof", "woodfloor", "fabric"].includes(name) ? texture(name, "ao", false) : Promise.resolve(null),
  ]);
  sets.set(name, { map, normalMap, roughnessMap, metalnessMap, aoMap });
}
export const ALL_SETS = ["asphalt", "concrete", "paving", "grass", "brick", "siding", "roof", "plaster", "woodfloor", "wood", "corrugated", "paintmetal", "gunmetal", "rust", "fabric", "plate", "tiles"];
export const pbr = (name: string) => sets.get(name)!;

/** Metres covered by one texture repeat, per material. */
export const TILE: Record<string, number> = { asphalt: 5, yard: 5, grass: 3, paving: 2, concrete: 3, woodfloor: 2.2, wood: 1.4, siding: 2, plaster: 3, roof: 2.4, paint: 1.5, brick: 2 };

const materials = new Map<string, THREE.MeshStandardMaterial>();
export function surface(key: string, tint = 0xffffff): THREE.MeshStandardMaterial {
  const id = `${key}:${tint}`;
  let m = materials.get(id);
  if (m) return m;
  const set = key === "yard" ? "concrete" : key === "paint" ? "wood" : key;
  const t = pbr(set);
  m = new THREE.MeshStandardMaterial({ color: tint, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, aoMap: t.aoMap, metalness: 0 });
  if (key === "paint") { m.map = null; m.roughness = 0.85; }
  if (key === "yard") m.color.setHex(0x6a6c72);
  if (key === "asphalt") { m.color.setHex(0xdcdce0); m.normalScale.set(1.3, 1.3); }
  if (key === "grass") m.color.setHex(0xc6d4b0);
  if (key === "siding") {
    // Neutral albedo so each house can take its own paint colour.
    m.map = null; m.roughness = 0.9; m.metalness = 0;
  }
  if (key === "woodfloor") m.roughness = 0.7;
  patchProbes(m);
  if (["asphalt", "yard", "grass", "concrete"].includes(key)) addMacroVariation(m);
  materials.set(id, m);
  return m;
}

/** Large-scale world-space grime so tiled ground never looks repetitive. */
function addMacroVariation(m: THREE.MeshStandardMaterial) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        float mh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float mn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mh(i),mh(i+vec2(1,0)),f.x),mix(mh(i+vec2(0,1)),mh(i+vec2(1,1)),f.x),f.y);}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        float gr = mn(vProbePos.xz*0.23)*0.6 + mn(vProbePos.xz*0.9)*0.3 + mn(vProbePos.xz*3.1)*0.1;
        diffuseColor.rgb *= 0.68 + gr*0.62;
        roughnessFactor *= 0.75 + mn(vProbePos.xz*0.5+7.)*0.4;`);
  };
  m.customProgramCacheKey = () => "probe-macro";
}

export function loadGLTF(url: string): Promise<GLTF> {
  return once("gltf:" + url, () => gltfLoader.loadAsync(url));
}

/** A Poly Haven prop, re-centred on its base and scaled to `height` metres. */
export async function loadProp(id: string, height: number): Promise<THREE.Object3D> {
  const g = await loadGLTF(`/assets/models/${id}/model.gltf`);
  const inner = g.scene.clone(true);
  // Several files ship alternate (aged/rusted) copies side by side; keep the first variant.
  inner.children.filter((c) => /_(aged|rust|rusted)($|_)/.test(c.name)).forEach((c) => c.removeFromParent());
  if (id === "old_military_crate") inner.children.filter((c) => /_b($|_)/.test(c.name)).forEach((c) => c.removeFromParent());
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  inner.position.set(-center.x, -box.min.y, -center.z);
  const wrap = new THREE.Group();
  wrap.add(inner);
  wrap.scale.setScalar(height / size.y);
  wrap.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = o.receiveShadow = true;
      patchProbes(o.material as THREE.MeshStandardMaterial);
    }
  });
  return wrap;
}

export function loadSky(url: string) {
  return once("hdr:" + url, async () => {
    const t = await new HDRLoader().loadAsync(url);
    t.mapping = THREE.EquirectangularReflectionMapping;
    // Cap the sun disc: its extreme values would otherwise bloom over the whole screen.
    // (Positive half floats sort like integers, so an integer min is a valid clamp.)
    const data = t.image.data as Uint16Array, cap = THREE.DataUtils.toHalfFloat(7);
    for (let i = 0; i < data.length; i++) if (data[i] > cap) data[i] = cap;
    return t;
  });
}
