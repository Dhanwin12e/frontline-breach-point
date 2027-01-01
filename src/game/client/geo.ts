import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type V = [number, number, number];

/** Adds a mesh to a group with position/rotation and shadows enabled. */
export function add(g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, pos: V = [0, 0, 0], rot: V = [0, 0, 0]) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  return m;
}

/** Box with UVs expressed in metres / tile so textures keep a constant density. */
export function tiledBox(w: number, h: number, d: number, tile = 1, off: V = [0, 0, 0]) {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + off[0], y = p.getY(i) + off[1], z = p.getZ(i) + off[2];
    if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, z / tile, y / tile);
    else if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, x / tile, z / tile);
    else uv.setXY(i, x / tile, y / tile);
  }
  return g;
}

export const box = (w: number, h: number, d: number) => tiledBox(w, h, d);
export const rbox = (w: number, h: number, d: number, r = 0.02, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export const cyl = (r1: number, r2: number, len: number, seg = 16, open = false) => new THREE.CylinderGeometry(r1, r2, len, seg, 1, open);

/**
 * Extrudes a side profile. Points are [forward, up]; the result is oriented with
 * forward = -Z and is `width` thick along X, with bevelled edges.
 */
export function profile(points: [number, number][], width: number, bevel = 0.004, holes: [number, number][][] = []) {
  const shape = new THREE.Shape(points.map(([f, u]) => new THREE.Vector2(f, u)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([f, u]) => new THREE.Vector2(f, u))));
  const depth = Math.max(0.001, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -depth / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

export function std(color: number, roughness = 0.6, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

/** Deterministic canvas texture helper. */
export function canvasTexture(size: number, draw: (c: CanvasRenderingContext2D, s: number) => void, srgb = true) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
