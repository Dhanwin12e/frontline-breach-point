import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { WEAPONS, type Build, type WeaponId } from "../sim/weapons";
import { pbr } from "./assets";
import { add, canvasTexture, cyl, profile, rbox, std } from "./geo";

type P = [number, number];
export type GunModel = {
  root: THREE.Group;
  /** animated sub-assemblies */
  mag: THREE.Group; bolt: THREE.Group; pump: THREE.Group | null; cylinder: THREE.Group | null;
  muzzle: THREE.Vector3; grip: THREE.Vector3; fore: THREE.Vector3; eject: THREE.Vector3;
  sightY: number; sightZ: number; scoped: boolean; laser: THREE.Mesh | null; boltTravel: number;
};

type Mats = ReturnType<typeof makeMats>;
let M: Mats | null = null;

function noiseNormal(seed: number) {
  return canvasTexture(256, (c, s) => {
    const img = c.createImageData(s, s);
    let x = seed;
    for (let i = 0; i < img.data.length; i += 4) {
      x = (x * 16807) % 2147483647;
      img.data[i] = 128 + (x % 40) - 20; img.data[i + 1] = 128 + ((x >> 8) % 40) - 20;
      img.data[i + 2] = 255; img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, false);
}

function makeMats() {
  const gm = pbr("gunmetal"), wood = pbr("wood"), fab = pbr("fabric");
  const grain = noiseNormal(12345);
  grain.repeat.set(9, 9);
  const rep = (t: THREE.Texture | null, k: number) => { if (!t) return null; const c = t.clone(); c.repeat.set(k, k); c.needsUpdate = true; return c; };
  const steelRough = rep(gm.roughnessMap, 3), steelNorm = rep(gm.normalMap, 3);
  const metal = (color: number, rough: number, m = 0.85) => std(color, rough * 1.35, m, { roughnessMap: steelRough, normalMap: steelNorm, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.25 });
  const poly = (color: number, rough = 0.62) => std(color, rough, 0.05, { normalMap: grain, normalScale: new THREE.Vector2(0.45, 0.45) });
  return {
    steel: metal(0x3a3d42, 0.38), dark: metal(0x202225, 0.46), worn: metal(0x74777c, 0.34, 0.95), bright: metal(0xc6c9cd, 0.22, 1),
    polymer: poly(0x1c1d20), tan: metal(0x8d7650, 0.5, 0.55), olive: poly(0x4a5136), grey: metal(0x585d63, 0.44, 0.7),
    rubber: poly(0x101011, 0.9), tape: std(0x5c5a42, 0.9, 0, { normalMap: rep(fab.normalMap, 14), normalScale: new THREE.Vector2(2, 2) }),
    walnut: std(0x9a5a32, 0.42, 0, { map: rep(wood.map, 4), normalMap: rep(wood.normalMap, 4), roughnessMap: rep(wood.roughnessMap, 4) }),
    brass: std(0xc99a3c, 0.28, 1), red: std(0xb3261e, 0.5), orange: std(0xd9731a, 0.5), blue: std(0x245b9e, 0.5), gold: std(0xd7b046, 0.3, 0.9),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x5c86a8, metalness: 0.4, roughness: 0.02, transparent: true, opacity: 0.16, envMapIntensity: 3, depthWrite: false }),
    coated: std(0x14243a, 0.04, 0.9, { envMapIntensity: 3 }),
    white: std(0xe8eef0, 0.4, 0, { emissive: 0x9ad0ff, emissiveIntensity: 0.35 }),
  };
}

function reticle(kind: string) {
  return canvasTexture(128, (c, s) => {
    c.clearRect(0, 0, s, s);
    c.strokeStyle = c.fillStyle = kind === "reddot" ? "#ff2a1f" : kind === "holo" ? "#ff4030" : "#ff3b30";
    c.shadowColor = c.fillStyle as string; c.shadowBlur = 7;
    if (kind === "holo") {
      c.lineWidth = 3; c.beginPath(); c.arc(s / 2, s / 2, 34, 0, 7); c.stroke();
      for (let a = 0; a < 4; a++) { c.beginPath(); c.moveTo(s / 2 + Math.cos(a * 1.571) * 28, s / 2 + Math.sin(a * 1.571) * 28); c.lineTo(s / 2 + Math.cos(a * 1.571) * 44, s / 2 + Math.sin(a * 1.571) * 44); c.stroke(); }
    }
    if (kind === "acog") { c.lineWidth = 3; c.beginPath(); c.moveTo(s / 2 - 14, s / 2 + 16); c.lineTo(s / 2, s / 2); c.lineTo(s / 2 + 14, s / 2 + 16); c.stroke(); c.fillRect(s / 2 - 1, s / 2 + 18, 2, 34); }
    else { c.beginPath(); c.arc(s / 2, s / 2, kind === "holo" ? 3.5 : 6, 0, 7); c.fill(); }
  });
}

/** Merge the static meshes of a part by material to keep draw calls low. */
function flatten(g: THREE.Group) {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert();
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const meshes: THREE.Mesh[] = [];
  g.traverse((o) => { if (o instanceof THREE.Mesh && !o.userData.keep) meshes.push(o); });
  for (const m of meshes) {
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.clearGroups();
    geo.applyMatrix4(inv.clone().multiply(m.matrixWorld));
    const mat = m.material as THREE.Material;
    (by.get(mat) ?? by.set(mat, []).get(mat)!).push(geo);
    m.removeFromParent();
  }
  for (const [mat, geos] of by) {
    const merged = mergeGeometries(geos);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
}

export function buildGun(id: WeaponId, build: Build = {}): GunModel {
  M ??= makeMats();
  const m = M;
  const root = new THREE.Group(), body = new THREE.Group(), mag = new THREE.Group(), bolt = new THREE.Group();
  root.add(body, mag, bolt);
  let pump: THREE.Group | null = null, cylinder: THREE.Group | null = null, laser: THREE.Mesh | null = null;

  const ext = (pts: P[], w: number, mat: THREE.Material, parent: THREE.Object3D = body, bev = 0.004, holes: P[][] = []) => add(parent, profile(pts, w, bev, holes), mat);
  const bx = (w: number, h: number, d: number, mat: THREE.Material, f: number, y: number, x = 0, parent: THREE.Object3D = body, r = 0.0025) => add(parent, rbox(w, h, d, r, 1), mat, [x, y, -f]);
  /** cylinder along the bore axis between forward positions a and b */
  const tube = (r: number, a: number, b: number, y: number, mat: THREE.Material, x = 0, parent: THREE.Object3D = body, seg = 20, r2 = r) =>
    add(parent, cyl(r2, r, Math.abs(b - a), seg), mat, [x, y, -(a + b) / 2], [-Math.PI / 2, 0, 0]);
  const pin = (f: number, y: number, w: number, r = 0.0045, mat = m.worn) => add(body, cyl(r, r, w, 10), mat, [0, y, -f], [0, 0, Math.PI / 2]);
  const rail = (a: number, b: number, y: number, mat = m.dark, parent: THREE.Object3D = body) => {
    bx(0.019, 0.007, b - a, mat, (a + b) / 2, y, 0, parent, 0.001);
    for (let f = a + 0.006; f < b - 0.004; f += 0.0105) bx(0.023, 0.005, 0.0055, mat, f, y + 0.005, 0, parent, 0.001);
  };

  const barrelMod = build.barrel;
  const long = barrelMod === "longbarrel" ? 0.1 : barrelMod === "shortbarrel" ? -0.07 : 0;
  const heavy = barrelMod === "heavybarrel" ? 1.35 : 1;
  const magMod = build.magazine;
  const stockMod = build.stock;

  let muzzleF = 0.5, boreY = 0.052, railY = 0.083, ironY = 0.115, foreF = 0.27, foreY = 0.015, boltTravel = 0.06;
  let ejectF = 0.03, ejectY = 0.05, laserF = 0.3, laserY = 0.045, laserX = 0.032, magX = 0, magW = 0.026;
  let irons = true, frontF = 0.4, rearF = -0.06;
  let gripPts: P[] = [[-0.072, 0.004], [-0.022, 0.004], [-0.036, -0.045], [-0.055, -0.108], [-0.097, -0.104], [-0.083, -0.04]];
  let gripMat: THREE.Material = m.polymer, gripW = 0.03;

  const magazine = (pts: P[], mat: THREE.Material, w = magW, ribs = true) => {
    let p = pts;
    const topY = Math.max(...pts.map((q) => q[1]));
    if (magMod === "extmag") p = pts.map(([f, u]) => [f + (u < topY - 0.05 ? (u - topY) * 0.04 : 0), topY + (u - topY) * 1.38]);
    const cf = p.reduce((s, q) => s + q[0], 0) / p.length;
    const low = Math.min(...p.map((q) => q[1]));
    if (magMod === "drum") {
      ext([[cf - 0.028, topY], [cf + 0.028, topY], [cf + 0.022, topY - 0.07], [cf - 0.022, topY - 0.07]], w, mat, mag);
      const cy = topY - 0.118;
      add(mag, cyl(0.07, 0.07, 0.062, 36), m.dark, [magX, cy, -cf], [0, 0, Math.PI / 2]);
      add(mag, cyl(0.052, 0.052, 0.07, 36), mat, [magX, cy, -cf], [0, 0, Math.PI / 2]);
      for (const x of [-0.037, 0.037]) {
        add(mag, new THREE.TorusGeometry(0.044, 0.0035, 8, 36), m.worn, [magX + x, cy, -cf], [0, Math.PI / 2, 0]);
        add(mag, cyl(0.014, 0.014, 0.008, 16), m.bright, [magX + x, cy, -cf], [0, 0, Math.PI / 2]);
      }
    } else {
      ext(p, w, mat, mag);
      if (ribs) for (const x of [-w / 2, w / 2]) for (const k of [0.3, 0.62]) {
        const y = topY - (topY - low) * k;
        bx(0.002, 0.007, 0.032, m.dark, cf + (y - (topY - (topY - low) / 2)) * 0.12, y, magX + x, mag, 0.001);
      }
      bx(w + 0.006, 0.01, Math.abs(p[p.length - 2][0] - p[p.length - 1][0]) + 0.012, m.dark, (p[p.length - 2][0] + p[p.length - 1][0]) / 2, low, magX, mag);
      if (magMod === "fastmag") {
        const twin = ext(p.map(([f, u]) => [f, u - 0.028] as P), w, mat, mag);
        twin.position.x += w + 0.006;
        bx(w * 2 + 0.014, 0.022, 0.056, m.tape, cf, topY - (topY - low) * 0.5, magX + w / 2 + 0.003, mag);
      }
    }
    if (build.ammo) {
      const c = build.ammo === "hollow" ? m.orange : build.ammo === "ap" ? m.blue : m.gold;
      const y = magMod === "drum" ? topY - 0.035 : topY - (topY - low) * 0.75;
      bx(w + 0.004, 0.008, magMod === "drum" ? 0.052 : 0.044, c, cf + (y - (topY + low) / 2) * 0.12, y, magX, mag, 0.001);
    }
  };

  const triggerGuard = (f: number) => {
    ext([[f - 0.005, -0.004], [f + 0.07, -0.004], [f + 0.066, -0.044], [f + 0.05, -0.052], [f - 0.005, -0.048]], 0.01, m.dark, body, 0.0015,
      [[[f + 0.002, -0.009], [f + 0.062, -0.009], [f + 0.059, -0.039], [f + 0.047, -0.045], [f + 0.002, -0.041]]]);
    ext([[f + 0.022, -0.005], [f + 0.032, -0.005], [f + 0.027, -0.022], [f + 0.033, -0.036], [f + 0.025, -0.037], [f + 0.018, -0.022]], 0.007, m.worn, body, 0.001);
  };

  const skeletonStock = (a: number, b: number, mat: THREE.Material) => {
    tube(0.009, a - 0.01, b, 0.055, m.worn);
    ext([[a - 0.02, 0.07], [a + 0.02, 0.066], [a + 0.02, -0.03], [a - 0.02, -0.04]], 0.03, mat);
    ext([[a, -0.012], [b, 0.02], [b, 0.032], [a, 0.002]], 0.012, mat, body, 0.002);
    bx(0.036, 0.115, 0.012, m.rubber, a - 0.026, 0.014);
  };

  switch (id) {
    case "halberd": {
      muzzleF = 0.54 + long; frontF = 0.4 + Math.min(0, long);
      ext([[-0.11, 0.03], [0.17, 0.03], [0.17, 0.074], [0.15, 0.08], [-0.095, 0.08], [-0.11, 0.06]], 0.042, m.dark);
      ext([[-0.105, -0.002], [0.035, -0.002], [0.04, -0.03], [0.105, -0.034], [0.11, 0.0], [0.14, 0.012], [0.14, 0.03], [-0.105, 0.03]], 0.038, m.grey);
      const hg = 0.43 + long;
      ext([[0.17, 0.026], [hg - 0.01, 0.028], [hg, 0.04], [hg, 0.072], [hg - 0.012, 0.08], [0.17, 0.08]], 0.048, m.tan, body, 0.007,
        Array.from({ length: Math.floor((hg - 0.2) / 0.055) }, (_, i) => { const f = 0.195 + i * 0.055; return [[f, 0.044], [f + 0.038, 0.044], [f + 0.038, 0.058], [f, 0.058]] as P[]; }));
      tube(0.0105 * heavy, 0.15, muzzleF, boreY, m.steel);
      rail(-0.09, hg - 0.015, 0.083);
      bx(0.044, 0.016, 0.06, m.polymer, 0.06, 0.052, 0.003); // ejection port cover
      bx(0.05, 0.012, 0.022, m.worn, -0.1, 0.082, 0, bolt); // charging handle
      pin(-0.08, 0.018, 0.046); pin(0.12, 0.022, 0.046); pin(-0.01, 0.012, 0.044, 0.007, m.dark);
      triggerGuard(-0.03);
      magazine([[0.04, 0.0], [0.102, 0.0], [0.114, -0.075], [0.135, -0.15], [0.074, -0.163], [0.054, -0.085]], m.polymer);
      if (!stockMod) {
        tube(0.015, -0.2, -0.1, 0.052, m.steel);
        ext([[-0.31, 0.078], [-0.17, 0.07], [-0.16, 0.035], [-0.22, 0.02], [-0.27, -0.035], [-0.315, -0.038]], 0.038, m.tan, body, 0.007, [[[-0.285, 0.035], [-0.235, 0.035], [-0.275, -0.012], [-0.29, -0.012]]]);
        bx(0.042, 0.122, 0.014, m.rubber, -0.322, 0.019);
      } else if (stockMod === "lightstock") skeletonStock(-0.29, -0.1, m.dark);
      break;
    }
    case "warden": {
      muzzleF = 0.58 + long; ironY = 0.117; rearF = 0.14; frontF = 0.47 + long * 0.8; boreY = 0.048;
      ext([[-0.12, -0.002], [0.16, -0.002], [0.16, 0.056], [-0.1, 0.056], [-0.12, 0.04]], 0.038, m.steel);
      ext([[-0.11, 0.056], [0.13, 0.056], [0.13, 0.068], [0.1, 0.082], [-0.08, 0.082], [-0.11, 0.066]], 0.032, m.dark, body, 0.009);
      for (let f = -0.06; f < 0.09; f += 0.03) bx(0.034, 0.004, 0.006, m.worn, f, 0.08);
      bx(0.006, 0.008, 0.05, m.worn, 0.02, 0.05, 0.021);
      ext([[0.165, 0.0], [0.33, 0.01], [0.34, 0.022], [0.34, 0.044], [0.165, 0.044]], 0.046, m.walnut, body, 0.011);
      ext([[0.175, 0.057], [0.32, 0.057], [0.32, 0.084], [0.175, 0.086]], 0.034, m.walnut, body, 0.012);
      tube(0.009, 0.16, 0.37 + long * 0.6, 0.07, m.steel);
      tube(0.011 * heavy, 0.16, muzzleF, boreY, m.steel);
      tube(0.015, 0.338, 0.352, boreY, m.dark); tube(0.014, 0.16, 0.172, boreY, m.dark);
      ext([[frontF - 0.02, 0.042], [frontF + 0.022, 0.042], [frontF + 0.01, 0.105], [frontF - 0.004, 0.105]], 0.016, m.dark, body, 0.002);
      pin(-0.08, 0.02, 0.043); pin(0.01, 0.012, 0.043); pin(0.1, 0.03, 0.043, 0.006);
      bx(0.03, 0.008, 0.012, m.worn, 0.03, 0.052, 0.028, bolt); // charging handle
      triggerGuard(-0.028);
      gripMat = m.walnut;
      magazine([[0.045, 0.0], [0.108, 0.0], [0.13, -0.065], [0.17, -0.125], [0.21, -0.165], [0.165, -0.2], [0.115, -0.148], [0.078, -0.082]], m.dark);
      if (!stockMod) {
        ext([[-0.115, 0.05], [-0.2, 0.045], [-0.34, 0.035], [-0.345, -0.08], [-0.31, -0.083], [-0.2, -0.018], [-0.115, 0.0]], 0.036, m.walnut, body, 0.012);
        bx(0.04, 0.12, 0.012, m.dark, -0.347, -0.022);
      } else if (stockMod === "lightstock") skeletonStock(-0.31, -0.11, m.steel);
      break;
    }
    case "viper": {
      muzzleF = 0.31 + long; boreY = 0.05; railY = 0.087; ironY = 0.117; rearF = -0.07; frontF = 0.18; foreF = 0.15; foreY = 0.0; laserF = 0.17; laserY = 0.04; ejectF = 0.02;
      ext([[-0.11, 0.0], [0.18, 0.0], [0.22, 0.022], [0.22, 0.07], [0.2, 0.084], [-0.095, 0.084], [-0.11, 0.07]], 0.044, m.polymer, body, 0.009);
      ext([[-0.09, 0.036], [0.19, 0.036], [0.19, 0.068], [-0.09, 0.068]], 0.047, m.grey, body, 0.003);
      for (let f = 0.11; f < 0.18; f += 0.018) bx(0.05, 0.02, 0.007, m.dark, f, 0.052);
      tube(0.012 * heavy, 0.21, muzzleF, boreY, m.steel);
      tube(0.019, 0.215, 0.235, boreY, m.dark);
      rail(-0.085, 0.19, railY);
      bx(0.014, 0.012, 0.026, m.worn, 0.09, 0.056, -0.03, bolt);
      ext([[0.13, 0.0], [0.18, 0.0], [0.172, -0.055], [0.142, -0.06]], 0.028, m.polymer);
      pin(-0.07, 0.018, 0.048); pin(0.09, 0.018, 0.048);
      triggerGuard(-0.03);
      magazine([[0.04, 0.002], [0.08, 0.002], [0.086, -0.11], [0.094, -0.175], [0.056, -0.178], [0.045, -0.11]], m.steel, 0.024);
      if (!stockMod) {
        for (const y of [0.066, 0.012]) tube(0.0055, -0.27, -0.1, y, m.worn, 0.016);
        for (const y of [0.066, 0.012]) tube(0.0055, -0.27, -0.1, y, m.worn, -0.016);
        bx(0.046, 0.1, 0.02, m.rubber, -0.275, 0.036);
      } else if (stockMod === "lightstock") skeletonStock(-0.25, -0.11, m.polymer);
      break;
    }
    case "hornet": {
      muzzleF = 0.36 + long; boreY = 0.056; railY = 0.108; ironY = 0.138; rearF = -0.1; frontF = 0.21; foreF = 0.16; foreY = 0.0; laserF = 0.18; ejectF = -0.15; magX = 0;
      ext([[-0.27, -0.055], [-0.12, -0.045], [-0.09, 0.0], [0.1, 0.0], [0.16, -0.012], [0.25, 0.02], [0.25, 0.082], [0.2, 0.1], [-0.25, 0.1], [-0.28, 0.08]], 0.05, m.olive, body, 0.012);
      ext([[-0.23, 0.04], [0.21, 0.04], [0.21, 0.074], [-0.23, 0.074]], 0.054, m.dark, body, 0.003);
      bx(0.054, 0.155, 0.018, m.rubber, -0.282, 0.012);
      for (let f = 0.12; f < 0.2; f += 0.022) bx(0.056, 0.022, 0.009, m.polymer, f, 0.056);
      rail(-0.17, 0.19, railY - 0.003);
      tube(0.013 * heavy, 0.23, muzzleF, boreY, m.steel);
      tube(0.021, 0.245, 0.27, boreY, m.dark);
      bx(0.014, 0.012, 0.03, m.worn, 0.12, 0.088, -0.03, bolt);
      ext([[0.085, 0.0], [0.135, -0.005], [0.125, -0.06], [0.095, -0.062]], 0.028, m.polymer);
      triggerGuard(-0.03);
      magazine([[-0.185, -0.03], [-0.13, -0.03], [-0.125, -0.12], [-0.115, -0.165], [-0.168, -0.17], [-0.183, -0.12]], m.polymer, 0.029);
      break;
    }
    case "longbow": {
      muzzleF = 0.82 + long; boreY = 0.056; railY = 0.09; foreF = 0.32; foreY = 0.0; laserF = 0.38; irons = false; boltTravel = 0.085;
      ext([[-0.14, 0.01], [0.14, 0.01], [0.14, 0.072], [-0.12, 0.076], [-0.14, 0.06]], 0.042, m.dark);
      ext([[-0.36, -0.095], [-0.31, -0.105], [-0.15, -0.022], [-0.1, -0.002], [0.05, -0.005], [0.43, 0.012], [0.44, 0.04], [-0.13, 0.042], [-0.2, 0.062], [-0.35, 0.058], [-0.37, 0.045]], 0.044, m.olive, body, 0.012,
        stockMod === "lightstock" ? [[[-0.33, 0.028], [-0.22, 0.028], [-0.31, -0.06]]] : []);
      bx(0.048, 0.165, 0.02, m.rubber, -0.378, -0.022);
      if (stockMod !== "lightstock") ext([[-0.33, 0.058], [-0.2, 0.06], [-0.22, 0.08], [-0.32, 0.08]], 0.036, m.polymer, body, 0.008);
      tube(0.0145 * heavy, 0.13, muzzleF, boreY, m.steel, 0, body, 20, 0.0105 * heavy);
      for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; tube(0.0025, 0.2, 0.52, boreY + Math.sin(a) * 0.0125, m.dark, Math.cos(a) * 0.0125); }
      tube(0.0195, 0.14, 0.16, boreY, m.dark);
      rail(-0.11, 0.13, railY - 0.01);
      // bolt handle
      tube(0.011, -0.15, -0.09, 0.062, m.bright, 0, bolt);
      add(bolt, cyl(0.0055, 0.0055, 0.05, 10), m.bright, [0.04, 0.048, 0.1], [0, 0, 1.15]);
      add(bolt, new THREE.SphereGeometry(0.012, 16, 12), m.polymer, [0.064, 0.036, 0.1]);
      pin(-0.05, 0.02, 0.048, 0.006); pin(0.09, 0.02, 0.048, 0.006);
      triggerGuard(-0.032);
      gripPts = [[-0.07, 0.0], [-0.022, 0.0], [-0.04, -0.05], [-0.056, -0.1], [-0.1, -0.082], [-0.086, -0.04]];
      gripMat = m.olive;
      magazine([[0.04, 0.012], [0.112, 0.012], [0.114, -0.062], [0.045, -0.068]], m.dark, 0.03, false);
      break;
    }
    case "sentinel": {
      muzzleF = 0.66 + long; frontF = 0.5; foreF = 0.32;
      ext([[-0.12, 0.028], [0.18, 0.028], [0.18, 0.078], [-0.1, 0.08], [-0.12, 0.06]], 0.045, m.tan);
      ext([[-0.115, -0.004], [0.032, -0.004], [0.036, -0.026], [0.115, -0.028], [0.12, 0.0], [0.15, 0.012], [0.15, 0.028], [-0.115, 0.028]], 0.04, m.tan);
      const hg = 0.5 + long * 0.7;
      ext([[0.18, 0.026], [hg, 0.034], [hg + 0.012, 0.05], [hg, 0.08], [0.18, 0.08]], 0.044, m.tan, body, 0.007,
        Array.from({ length: 5 }, (_, i) => { const f = 0.2 + i * 0.057; return [[f, 0.046], [f + 0.042, 0.046], [f + 0.032, 0.062], [f + 0.01, 0.062]] as P[]; }));
      tube(0.0115 * heavy, 0.17, muzzleF, boreY, m.steel);
      rail(-0.095, hg - 0.01, railY);
      bx(0.047, 0.016, 0.065, m.dark, 0.06, 0.05, 0.002);
      bx(0.052, 0.012, 0.022, m.dark, -0.105, 0.082, 0, bolt);
      pin(-0.085, 0.016, 0.048); pin(0.13, 0.022, 0.048); pin(-0.015, 0.012, 0.046, 0.007, m.dark);
      triggerGuard(-0.032);
      magazine([[0.036, 0.0], [0.11, 0.0], [0.115, -0.105], [0.044, -0.112]], m.dark, 0.028);
      if (!stockMod) {
        tube(0.014, -0.23, -0.11, 0.05, m.steel);
        ext([[-0.35, 0.08], [-0.17, 0.072], [-0.16, 0.032], [-0.25, 0.02], [-0.29, -0.05], [-0.355, -0.055]], 0.04, m.dark, body, 0.008);
        bx(0.044, 0.142, 0.016, m.rubber, -0.362, 0.012);
      } else if (stockMod === "lightstock") skeletonStock(-0.32, -0.11, m.dark);
      break;
    }
    case "breaker": {
      muzzleF = 0.6 + long; boreY = 0.06; railY = 0.09; ironY = 0.104; frontF = muzzleF - 0.03; rearF = -0.05; foreF = 0.3; foreY = 0.015; laserF = 0.42; laserY = 0.06; boltTravel = 0.09;
      ext([[-0.12, -0.004], [0.13, -0.004], [0.15, 0.015], [0.15, 0.078], [-0.08, 0.082], [-0.12, 0.05]], 0.042, m.dark, body, 0.007);
      bx(0.044, 0.026, 0.085, m.worn, 0.035, 0.054, 0.002);
      tube(0.0135 * heavy, 0.14, muzzleF, boreY, m.steel);
      tube(0.012, 0.14, muzzleF - 0.07, 0.027, m.dark);
      tube(0.015, muzzleF - 0.075, muzzleF - 0.05, 0.027, m.worn);
      bx(0.03, 0.06, 0.016, m.dark, muzzleF - 0.1, 0.044);
      pump = new THREE.Group(); root.add(pump);
      ext([[0.23, 0.004], [0.39, 0.004], [0.4, 0.018], [0.39, 0.052], [0.23, 0.052]], 0.05, m.olive, pump, 0.012);
      for (let f = 0.255; f < 0.38; f += 0.02) bx(0.054, 0.034, 0.007, m.polymer, f, 0.027, 0, pump);
      for (let i = 0; i < 4; i++) { // side saddle shells
        add(body, cyl(0.0095, 0.0095, 0.05, 12), m.red, [-0.031, 0.044, 0.05 - i * 0.024]);
        add(body, cyl(0.01, 0.01, 0.013, 12), m.brass, [-0.031, 0.016, 0.05 - i * 0.024]);
      }
      pin(-0.08, 0.02, 0.047); pin(0.09, 0.02, 0.047);
      triggerGuard(-0.028);
      if (magMod === "extmag") { tube(0.012, muzzleF - 0.07, muzzleF + 0.01, 0.027, m.dark, 0, mag); tube(0.015, muzzleF + 0.01, muzzleF + 0.025, 0.027, m.orange, 0, mag); }
      if (build.ammo) bx(0.046, 0.007, 0.06, build.ammo === "hollow" ? m.orange : build.ammo === "ap" ? m.blue : m.gold, -0.02, 0.014);
      if (!stockMod) ext([[-0.115, 0.055], [-0.21, 0.04], [-0.34, 0.035], [-0.345, -0.085], [-0.3, -0.09], [-0.21, -0.025], [-0.115, 0.0]], 0.038, m.olive, body, 0.012), bx(0.042, 0.13, 0.016, m.rubber, -0.35, -0.025);
      else if (stockMod === "lightstock") skeletonStock(-0.3, -0.11, m.dark);
      break;
    }
    case "bulwark": {
      muzzleF = 0.66 + long; boreY = 0.06; railY = 0.108; ironY = 0.14; rearF = -0.07; frontF = muzzleF - 0.07; foreF = 0.28; foreY = 0.005; laserF = 0.33; laserX = 0.044; magX = -0.012;
      ext([[-0.14, -0.005], [0.16, -0.005], [0.18, 0.03], [0.18, 0.092], [0.13, 0.1], [-0.13, 0.1], [-0.14, 0.08]], 0.062, m.grey, body, 0.008);
      ext([[-0.07, 0.088], [0.11, 0.088], [0.1, 0.108], [-0.06, 0.108]], 0.056, m.dark, body, 0.008);
      rail(-0.06, 0.1, railY);
      ext([[0.18, 0.0], [0.36, 0.01], [0.36, 0.052], [0.18, 0.05]], 0.06, m.olive, body, 0.012);
      tube(0.017 * heavy, 0.17, muzzleF, boreY, m.steel, 0, body, 20, 0.0135 * heavy);
      for (let f = 0.2; f < 0.36; f += 0.022) tube(0.023, f, f + 0.008, boreY, m.dark);
      tube(0.009, 0.18, muzzleF - 0.07, 0.035, m.dark);
      bx(0.012, 0.05, 0.02, m.dark, muzzleF - 0.07, 0.085);
      // carry handle
      for (const f of [0.2, 0.29]) bx(0.009, 0.05, 0.009, m.dark, f, 0.1, 0.018);
      tube(0.009, 0.19, 0.3, 0.128, m.polymer, 0.018);
      bx(0.04, 0.012, 0.02, m.worn, -0.01, 0.045, 0.048, bolt);
      pin(-0.1, 0.02, 0.068, 0.007); pin(0.13, 0.04, 0.068, 0.007);
      triggerGuard(-0.035);
      if (!build.underbarrel) for (const x of [-0.02, 0.02]) tube(0.005, 0.38, 0.55, 0.026, m.dark, x);
      // ammo box and belt
      magazine([[0.015, -0.005], [0.135, -0.005], [0.135, -0.125], [0.015, -0.125]], m.olive, 0.09, false);
      bx(0.096, 0.014, 0.128, m.dark, 0.075, -0.012, magX, mag);
      for (let i = 0; i < 7; i++) {
        const y = -0.004 + i * 0.011, x = -0.052 + i * i * 0.0006;
        tube(0.0045, 0.045, 0.095, y, m.brass, x, mag, 8); tube(0.003, 0.095, 0.108, y, m.worn, x, mag, 8);
        bx(0.008, 0.007, 0.012, m.dark, 0.06, y, x, mag);
      }
      if (!stockMod) { ext([[-0.135, 0.09], [-0.34, 0.08], [-0.35, -0.06], [-0.31, -0.062], [-0.22, 0.01], [-0.135, 0.015]], 0.046, m.olive, body, 0.012, [[[-0.3, 0.05], [-0.2, 0.05], [-0.22, 0.035], [-0.3, -0.015]]]); bx(0.052, 0.15, 0.016, m.rubber, -0.354, 0.01); }
      else if (stockMod === "lightstock") skeletonStock(-0.31, -0.13, m.dark);
      break;
    }
    case "talon": {
      muzzleF = 0.15 + long * 0.5; boreY = 0.036; railY = 0.06; ironY = 0.07; rearF = -0.052; frontF = muzzleF - 0.012; foreF = -0.03; foreY = -0.055; laserF = 0.085; laserY = -0.002; laserX = 0; boltTravel = 0.04; ejectF = 0.01; ejectY = 0.045;
      ext([[-0.075, 0.018], [muzzleF, 0.018], [muzzleF, 0.052], [muzzleF - 0.015, 0.06], [-0.07, 0.06], [-0.078, 0.048]], 0.028, build.barrel === "heavybarrel" ? m.grey : m.steel, bolt, 0.004);
      for (let f = -0.065; f < -0.025; f += 0.008) bx(0.03, 0.034, 0.0028, m.dark, f, 0.037, 0, bolt, 0.0005);
      bx(0.018, 0.006, 0.05, m.worn, 0.02, 0.059, 0.004, bolt);
      tube(0.007, muzzleF - 0.02, muzzleF + 0.012, boreY, m.dark);
      ext([[-0.07, -0.004], [muzzleF - 0.02, -0.004], [muzzleF - 0.012, 0.018], [-0.08, 0.018], [-0.086, 0.004]], 0.027, m.polymer);
      for (let f = 0.07; f < muzzleF - 0.03; f += 0.014) bx(0.022, 0.004, 0.006, m.dark, f, -0.006);
      pin(-0.03, 0.007, 0.031, 0.0035); pin(0.03, 0.008, 0.031, 0.003);
      triggerGuard(-0.028);
      gripPts = [[-0.08, 0.004], [-0.022, 0.004], [-0.042, -0.06], [-0.052, -0.098], [-0.104, -0.094], [-0.092, -0.045]];
      magazine([[-0.07, -0.004], [-0.038, -0.004], [-0.06, -0.108], [-0.094, -0.106]], m.dark, 0.022, false);
      break;
    }
    case "marshal": {
      muzzleF = 0.2 + long; boreY = 0.045; railY = 0.075; ironY = 0.083; rearF = -0.05; frontF = muzzleF - 0.015; foreF = -0.035; foreY = -0.05; laserF = 0.12; laserY = 0.006; laserX = 0;
      ext([[-0.085, 0.002], [0.0, -0.004], [0.065, 0.006], [0.065, 0.028], [0.005, 0.02], [-0.005, 0.07], [0.065, 0.068], [0.065, 0.074], [-0.055, 0.074], [-0.09, 0.04]], 0.026, m.bright, body, 0.003);
      bx(0.024, 0.05, 0.014, m.bright, 0.064, 0.046);
      tube(0.011 * heavy, 0.065, muzzleF, boreY, m.bright);
      ext([[0.065, 0.018], [muzzleF - 0.02, 0.028], [muzzleF - 0.008, 0.042], [0.065, 0.042]], 0.016 * heavy, m.bright, body, 0.002);
      for (let f = 0.08; f < muzzleF - 0.015; f += 0.018) bx(0.01, 0.012, 0.009, m.bright, f, 0.059);
      cylinder = new THREE.Group(); cylinder.position.set(0, 0.043, -0.03); mag.add(cylinder);
      add(cylinder, cyl(0.025, 0.025, 0.056, 30), m.grey, [0, 0, 0], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        add(cylinder, cyl(0.0065, 0.0065, 0.04, 10), m.dark, [Math.cos(a) * 0.022, Math.sin(a) * 0.022, -0.009], [Math.PI / 2, 0, 0]);
        add(cylinder, cyl(0.0062, 0.0062, 0.004, 10), build.ammo === "hollow" ? m.orange : build.ammo === "ap" ? m.blue : m.brass, [Math.cos(a) * 0.0155, Math.sin(a) * 0.0155, 0.029], [Math.PI / 2, 0, 0]);
      }
      ext([[-0.082, 0.06], [-0.098, 0.082], [-0.09, 0.086], [-0.07, 0.07]], 0.01, m.worn, bolt, 0.002);
      pin(-0.06, 0.02, 0.03, 0.004, m.dark);
      triggerGuard(-0.03);
      gripPts = [[-0.08, 0.012], [-0.03, 0.0], [-0.048, -0.05], [-0.05, -0.09], [-0.065, -0.102], [-0.112, -0.09], [-0.095, -0.03]];
      gripMat = m.walnut; gripW = 0.034;
      break;
    }
  }

  // rear grip + grip attachment
  if (build.grip === "rubber") { gripMat = m.rubber; gripW += 0.006; }
  ext(gripPts, gripW, gripMat, body, 0.009);
  if (build.grip === "stipple") ext(gripPts.map(([f, u]) => [f, u * 0.72 - 0.012] as P), gripW + 0.005, m.tape, body, 0.004);
  else for (let i = 0; i < 5; i++) bx(gripW + 0.001, 0.003, 0.022, m.dark, -0.062 - i * 0.0045, -0.028 - i * 0.015, 0, body, 0.001);

  // sights / optics
  const optic = build.optic ?? (id === "longbow" ? "sniper" : undefined);
  let sightY = ironY, sightZ = -rearF, scoped = false;
  if (!optic && irons) {
    const h = ironY - (id === "talon" ? 0.062 : id === "marshal" ? 0.074 : railY);
    for (const x of [-0.0065, 0.0065]) bx(0.005, 0.014, 0.008, m.dark, rearF, ironY - 0.004, x);
    bx(0.02, Math.max(0.004, h - 0.008), 0.014, m.dark, rearF, ironY - 0.008 - (h - 0.008) / 2);
    bx(0.003, Math.max(0.008, ironY - boreY - 0.005), 0.004, m.dark, frontF, (ironY + boreY) / 2 - 0.0025);
    add(body, new THREE.SphereGeometry(0.0022, 8, 8), m.white, [0, ironY - 0.001, -frontF + 0.003]);
    for (const x of [-0.009, 0.009]) bx(0.003, 0.02, 0.008, m.dark, frontF, ironY - 0.006, x);
    bx(0.022, 0.006, 0.02, m.dark, frontF, ironY - 0.022);
  } else if (optic) {
    const onSlide = id === "talon" ? bolt : body;
    const y0 = railY + 0.008;
    const glass = (w: number, h: number, f: number, y: number, kind?: string, size = 0.02) => {
      const g = add(onSlide, new THREE.CircleGeometry(1, 24), m.lens, [0, y, -f]);
      g.scale.set(w / 2, h / 2, 1); g.castShadow = false; g.userData.keep = true;
      if (kind) {
        const r = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: reticle(kind), transparent: true, depthWrite: false, toneMapped: false, depthTest: false }));
        r.position.set(0, y, -f - 0.001); r.renderOrder = 5; r.userData.keep = true; onSlide.add(r);
      }
    };
    const opticF = id === "talon" || id === "marshal" ? 0.0 : 0.02;
    if (optic === "reddot") {
      sightY = y0 + 0.026;
      bx(0.03, 0.012, 0.055, m.dark, opticF, y0 + 0.002, 0, onSlide);
      add(onSlide, new THREE.TorusGeometry(0.019, 0.0042, 12, 32), m.dark, [0, sightY, -opticF - 0.012]);
      add(onSlide, new THREE.TorusGeometry(0.019, 0.002, 10, 32), m.grey, [0, sightY, -opticF - 0.02]);
      bx(0.008, 0.014, 0.018, m.dark, opticF, sightY - 0.012, 0.018, onSlide);
      add(onSlide, cyl(0.006, 0.006, 0.01, 12), m.worn, [0.025, sightY - 0.008, -opticF], [0, 0, Math.PI / 2]);
      glass(0.036, 0.036, opticF + 0.014, sightY, "reddot", 0.012);
    } else if (optic === "holo") {
      sightY = y0 + 0.034;
      bx(0.04, 0.016, 0.085, m.dark, opticF, y0 + 0.004, 0, onSlide);
      for (const x of [-0.022, 0.022]) bx(0.005, 0.042, 0.032, m.dark, opticF + 0.016, sightY - 0.002, x, onSlide);
      bx(0.05, 0.007, 0.036, m.dark, opticF + 0.016, sightY + 0.022, 0, onSlide);
      bx(0.03, 0.012, 0.022, m.polymer, opticF - 0.028, y0 + 0.018, 0, onSlide);
      bx(0.006, 0.006, 0.004, m.red, opticF - 0.041, y0 + 0.016, 0.01, onSlide);
      glass(0.04, 0.04, opticF + 0.016, sightY, "holo", 0.026);
    } else {
      const sniper = optic === "scope8" || optic === "sniper";
      sightY = y0 + 0.032;
      const a = sniper ? -0.09 : -0.045, b = sniper ? 0.16 : 0.08;
      const r = sniper ? 0.017 : 0.019;
      const shell = (r1: number, f0: number, f1: number, r2: number, mat: THREE.Material = m.dark) => add(body, cyl(r2, r1, f1 - f0, 28, true), mat, [0, sightY, -(f0 + f1) / 2], [-Math.PI / 2, 0, 0]);
      const inner = cachedInner();
      shell(r, a + 0.04, b - 0.05, r); shell(r, a + 0.04, b - 0.05, r, inner);
      shell(0.023, a, a + 0.035, 0.023); shell(0.023, a + 0.035, a + 0.045, r);
      shell(r, b - 0.052, b - 0.038, sniper ? 0.029 : 0.026); shell(sniper ? 0.029 : 0.026, b - 0.038, b, sniper ? 0.029 : 0.026);
      for (const f of [a, a + 0.03, b, b - 0.03]) add(body, new THREE.TorusGeometry(f > 0 ? (sniper ? 0.029 : 0.026) : 0.023, 0.0022, 8, 32), m.grey, [0, sightY, -f]);
      for (const f of [-0.02, 0.06]) { bx(0.016, 0.03, 0.018, m.grey, f, y0 + 0.006); add(body, new THREE.TorusGeometry(r + 0.002, 0.004, 8, 28), m.grey, [0, sightY, -f]); }
      add(body, cyl(0.01, 0.01, 0.022, 16), m.grey, [0, sightY + r + 0.008, -0.025]);
      add(body, cyl(0.01, 0.01, 0.022, 16), m.grey, [r + 0.008, sightY, -0.025], [0, 0, Math.PI / 2]);
      add(body, new THREE.CircleGeometry(sniper ? 0.027 : 0.024, 28), m.coated, [0, sightY, -b + 0.006], [0, Math.PI, 0]);
      glass(0.044, 0.044, a + 0.006, sightY, sniper ? undefined : "acog", 0.034);
      scoped = sniper;
      sightZ = -a + 0.02;
    }
    if (!scoped) sightZ = -(opticF - 0.02);
  }

  // muzzle devices
  const muz = build.muzzle;
  const mr = id === "breaker" ? 1.25 : id === "longbow" || id === "bulwark" ? 1.12 : 1;
  let tip = muzzleF;
  if (muz === "suppressor") {
    const len = id === "talon" ? 0.13 : 0.19;
    tube(0.022 * mr, muzzleF - 0.005, muzzleF + len, boreY, m.dark);
    for (let i = 0; i < 4; i++) tube(0.0235 * mr, muzzleF + 0.015 + i * 0.012, muzzleF + 0.02 + i * 0.012, boreY, m.steel);
    tube(0.018 * mr, muzzleF + len, muzzleF + len + 0.012, boreY, m.grey);
    tip = muzzleF + len + 0.012;
  } else if (muz === "compensator") {
    tube(0.017 * mr, muzzleF, muzzleF + 0.062, boreY, m.grey, 0, body, 8);
    for (let i = 0; i < 3; i++) bx(0.037 * mr, 0.007, 0.007, m.rubber, muzzleF + 0.014 + i * 0.017, boreY + 0.006);
    tip = muzzleF + 0.062;
  } else if (muz === "flashhider") {
    tube(0.014 * mr, muzzleF, muzzleF + 0.02, boreY, m.dark);
    for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2 + 0.78; tube(0.004, muzzleF + 0.018, muzzleF + 0.06, boreY + Math.sin(a) * 0.01, m.dark, Math.cos(a) * 0.01); }
    tip = muzzleF + 0.06;
  } else if (!["talon", "marshal"].includes(id)) {
    tube(0.0145 * mr, muzzleF - 0.01, muzzleF + 0.026, boreY, m.dark, 0, body, id === "breaker" ? 20 : 10);
    tip = muzzleF + 0.026;
  }
  tube(0.0062 * mr, tip - 0.002, tip + 0.001, boreY, m.rubber);

  // underbarrel
  const grip = new THREE.Vector3(0, -0.04, 0.062);
  const fore = new THREE.Vector3(0, foreY, -foreF);
  if (build.underbarrel === "vgrip") {
    bx(0.03, 0.014, 0.05, m.dark, foreF, foreY - 0.006);
    ext([[foreF - 0.018, foreY - 0.012], [foreF + 0.018, foreY - 0.012], [foreF + 0.012, foreY - 0.1], [foreF - 0.022, foreY - 0.1]], 0.03, m.polymer, body, 0.011);
    fore.y -= 0.055;
  } else if (build.underbarrel === "agrip") {
    ext([[foreF - 0.055, foreY - 0.004], [foreF + 0.055, foreY - 0.004], [foreF + 0.028, foreY - 0.05], [foreF + 0.008, foreY - 0.048]], 0.034, m.polymer, body, 0.008);
    fore.y -= 0.022;
  } else if (build.underbarrel === "bipod") {
    bx(0.04, 0.018, 0.04, m.dark, foreF + 0.06, foreY - 0.004);
    for (const x of [-0.018, 0.018]) {
      add(body, cyl(0.005, 0.005, 0.15, 8), m.dark, [x * 2.4, foreY - 0.075, -foreF - 0.06], [0, 0, x * 16]);
      add(body, new THREE.SphereGeometry(0.009, 10, 8), m.rubber, [x * 3.65, foreY - 0.148, -foreF - 0.06]);
    }
  }

  // laser module and beam
  if (build.laser) {
    const colour = build.laser === "redlaser" ? 0xff2515 : 0x28ff4c;
    const ly = laserX ? laserY : laserY - 0.012;
    bx(0.018, 0.022, 0.055, m.dark, laserF, ly, laserX);
    add(body, new THREE.CircleGeometry(0.004, 12), std(0x000000, 1, 0, { emissive: colour, emissiveIntensity: 4 }), [laserX, ly, -laserF - 0.029], [0, Math.PI, 0]);
    const beamGeo = cyl(0.0009, 0.0009, 1, 6, true);
    beamGeo.rotateX(Math.PI / 2); beamGeo.translate(0, 0, -0.5);
    laser = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    laser.position.set(laserX, ly, -laserF - 0.03);
    laser.scale.z = 3;
    laser.userData.keep = true;
    root.add(laser);
  }

  for (const part of [body, bolt, pump]) if (part) flatten(part);
  if (!cylinder) flatten(mag); else flatten(cylinder);

  return {
    root, mag, bolt, pump, cylinder, laser, scoped, boltTravel,
    muzzle: new THREE.Vector3(0, boreY, -tip), grip, fore,
    eject: new THREE.Vector3(0.03, ejectY, -ejectF), sightY, sightZ,
  };
}

let innerMat: THREE.MeshBasicMaterial | null = null;
function cachedInner() { return (innerMat ??= new THREE.MeshBasicMaterial({ color: 0x030303, side: THREE.BackSide })); }

export function disposeGun(g: GunModel) {
  g.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  g.root.removeFromParent();
}

export const weaponLabel = (id: WeaponId) => WEAPONS[id].name;
