import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { MapDef } from "../sim/mapbuilder";
import { rng } from "../sim/math";
import type { World } from "../sim/world";
import { pbr, surface, TILE } from "./assets";
import { canvasTexture, std, tiledBox } from "./geo";
import { patchProbes } from "./probes";
import { buildObject } from "./props";

function merge(root: THREE.Group) {
  root.updateMatrixWorld(true);
  const groups = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
  const remove: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o.userData.noMerge) return;
    const mat = o.material as THREE.Material;
    if (Array.isArray(mat) || mat.transparent) return;
    let g = o.geometry as THREE.BufferGeometry;
    g = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    // de-interleave so attributes from glTF files can be merged with generated ones
    for (const [k, size] of [["position", 3], ["normal", 3], ["uv", 2]] as const) {
      const a = g.attributes[k];
      const out = new Float32Array(n * size);
      for (let i = 0; i < n; i++) {
        out[i * size] = a.getX(i);
        out[i * size + 1] = a.getY(i);
        if (size === 3) out[i * size + 2] = a.getZ(i);
      }
      g.setAttribute(k, new THREE.BufferAttribute(out, size));
    }
    g.morphAttributes = {};
    g.clearGroups();
    g.applyMatrix4(o.matrixWorld);
    // Spatial buckets keep frustum culling useful after merging.
    const c = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const key = `${mat.uuid}:${o.castShadow}:${Math.floor((c.x + 100) / 18)}:${Math.floor((c.z + 100) / 18)}`;
    let e = groups.get(key);
    if (!e) groups.set(key, (e = { mat, cast: o.castShadow, geos: [] }));
    e.geos.push(g);
    remove.push(o);
  });
  remove.forEach((m) => m.removeFromParent());
  for (const { mat, cast, geos } of groups.values()) {
    const g = mergeGeometries(geos);
    if (!g) continue;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    root.add(m);
  }
}

function decal(root: THREE.Group, w: number, d: number, x: number, z: number, mat: THREE.Material, ry = 0, y = 0.006) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  m.rotation.set(-Math.PI / 2, 0, ry);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  m.userData.noMerge = true;
  root.add(m);
  return m;
}

function paintMat(color: string, seed: number) {
  const m = std(0xffffff, 0.75, 0, {
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3,
    map: canvasTexture(256, (c, s) => {
      const r = rng(seed);
      c.fillStyle = color; c.fillRect(0, 0, s, s);
      c.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(0,0,0,${r() * 0.7})`; c.beginPath(); c.arc(r() * s, r() * s, r() * 4, 0, 7); c.fill(); }
    }),
  });
  patchProbes(m);
  return m;
}

function stainMat(inner: string, rough: number, metal = 0) {
  const m = std(0xffffff, rough, metal, {
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, envMapIntensity: 1.4,
    map: canvasTexture(256, (c, s) => {
      const r = rng(rough * 100 + 5);
      for (let i = 0; i < 38; i++) {
        const x = s / 2 + (r() - 0.5) * s * 0.55, y = s / 2 + (r() - 0.5) * s * 0.55, rad = 12 + r() * 48;
        const g = c.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, inner); g.addColorStop(0.75, inner); g.addColorStop(1, "rgba(0,0,0,0)");
        c.fillStyle = g; c.beginPath(); c.arc(x, y, rad, 0, 7); c.fill();
      }
    }),
  });
  patchProbes(m);
  return m;
}

function grassTufts(world: World, density: number) {
  const tex = canvasTexture(256, (c, s) => {
    const r = rng(21);
    for (let i = 0; i < 70; i++) {
      const x = s * 0.5 + (r() - 0.5) * s * 0.7, h = s * (0.35 + r() * 0.62), lean = (r() - 0.5) * 60;
      c.fillStyle = `hsl(${72 + r() * 35},${35 + r() * 25}%,${22 + r() * 24}%)`;
      c.beginPath(); c.moveTo(x - 3.5, s); c.quadraticCurveTo(x + lean * 0.3, s - h * 0.6, x + lean, s - h); c.quadraticCurveTo(x + lean * 0.4, s - h * 0.55, x + 3.5, s); c.fill();
    }
  });
  const quad = new THREE.PlaneGeometry(0.42, 0.2);
  quad.translate(0, 0.095, 0);
  const cross = mergeGeometries([quad, quad.clone().rotateY(Math.PI / 2)])!;
  const n = cross.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const mat = std(0xd6e0bd, 0.9, 0, { map: tex, alphaTest: 0.4, side: THREE.DoubleSide });
  patchProbes(mat);
  const inst = new THREE.InstancedMesh(cross, mat, density);
  const r = rng(8), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const b = world.map.bounds;
  let i = 0;
  for (let tries = 0; i < density && tries < density * 4; tries++) {
    const x = b.x0 - 3 + r() * (b.x1 - b.x0 + 6), z = b.z0 - 3 + r() * (b.z1 - b.z0 + 6);
    const onGrass = !world.map.solids.some((s) => s.y1 > -0.001 && x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && s.s !== "grass" && s.y0 < 0.3);
    if (!onGrass || Math.abs(x) < 8) continue;
    const k = 0.6 + r() * 0.8;
    inst.setMatrixAt(i++, m.compose(new THREE.Vector3(x, 0, z), q.setFromAxisAngle(up, r() * 6.28), new THREE.Vector3(k, k * (0.7 + r() * 0.7), k)));
  }
  inst.count = i;
  inst.receiveShadow = true;
  inst.name = "grass";
  inst.userData.max = i;
  return inst;
}

export async function buildScenery(map: MapDef, world: World, progress: (f: number) => void) {
  const root = new THREE.Group();
  for (const s of map.solids) {
    if (!s.m) continue;
    const w = s.x1 - s.x0, h = s.y1 - s.y0, d = s.z1 - s.z0;
    const cx = (s.x0 + s.x1) / 2, cy = (s.y0 + s.y1) / 2, cz = (s.z0 + s.z1) / 2;
    const mesh = new THREE.Mesh(tiledBox(w, h, d, TILE[s.m] ?? 2, [cx, cy, cz]), surface(s.m, s.tint));
    mesh.position.set(cx, cy, cz);
    mesh.receiveShadow = true;
    mesh.castShadow = s.y1 > 0.2;
    root.add(mesh);
  }
  let done = 0;
  const built = await Promise.all(map.objects.map(async (o) => {
    try {
      const g = await buildObject(o);
      progress(++done / map.objects.length);
      return g;
    } catch (e) {
      console.warn("object failed", o.t, e);
      return null;
    }
  }));
  built.forEach((g) => g && root.add(g));

  if (map.id === "maple") {
    const yellow = paintMat("rgba(214,165,40,0.92)", 4), white = paintMat("rgba(222,222,214,0.85)", 6);
    for (const x of [-0.14, 0.14]) for (let z = -16; z <= 16; z += 4) decal(root, 0.11, 3.9, x, z, yellow);
    for (const z of [-14, 14]) for (let x = -5; x <= 5; x += 1.25) decal(root, 0.6, 2.6, x, z, white);
    for (const x of [-5.65, 5.65]) decal(root, 0.12, 60, x, 0, white);
    const oil = stainMat("rgba(8,8,10,0.4)", 0.25), crack = stainMat("rgba(25,22,18,0.22)", 0.95);
    const r = rng(12);
    for (let i = 0; i < 26; i++) decal(root, 1 + r() * 2.6, 1 + r() * 2.6, (r() - 0.5) * 10, (r() - 0.5) * 32, i % 3 ? crack : oil, r() * 6, 0.004 + i * 0.0001);
    const lid = std(0x3b3733, 0.55, 0.85, { normalMap: pbr("plate").normalMap });
    patchProbes(lid);
    for (const [x, z] of [[2.5, -8], [-2.5, 9]]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.012, 32), lid); m.position.set(x, 0.006, z); m.receiveShadow = true; root.add(m); }
  } else {
    const hazard = paintMat("rgba(220,170,30,0.85)", 11), white = paintMat("rgba(200,200,195,0.6)", 13);
    for (let k = -13; k <= 13; k += 1.3) {
      decal(root, 0.75, 0.2, k, -13.8, hazard); decal(root, 0.75, 0.2, k, 13.8, hazard);
      decal(root, 0.2, 0.75, -13.8, k, hazard); decal(root, 0.2, 0.75, 13.8, k, hazard);
    }
    for (const k of [-2.7, 2.7]) { decal(root, 5.5, 0.1, 0, k, white); decal(root, 0.1, 5.5, k, 0, white); }
    const water = stainMat("rgba(16,20,26,0.82)", 0.03, 0.35), oil = stainMat("rgba(5,5,6,0.5)", 0.3);
    const r = rng(31);
    for (let i = 0; i < 34; i++) decal(root, 1.2 + r() * 3.2, 1.2 + r() * 2.6, (r() - 0.5) * 27, (r() - 0.5) * 27, i % 2 ? water : oil, r() * 6, 0.004 + i * 0.0001);
  }

  // ceiling fixtures and point lights
  const glow = std(0xfff2d8, 0.4, 0, { emissive: 0xffd9a0, emissiveIntensity: 1.3 });
  for (const l of map.lights) {
    const p = new THREE.PointLight(l.color, l.intensity, l.range, 1.8);
    p.position.set(l.x, l.y, l.z);
    root.add(p);
    if (map.id === "maple") {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), glow);
      lamp.position.set(l.x, l.y + 0.39, l.z);
      root.add(lamp);
    }
  }
  merge(root);
  if (map.id === "maple") root.add(grassTufts(world, 5200));
  root.traverse((o) => { o.matrixAutoUpdate = false; o.updateMatrix(); });
  return root;
}
