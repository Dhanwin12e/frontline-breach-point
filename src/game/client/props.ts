import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Obj } from "../sim/mapbuilder";
import { rng } from "../sim/math";
import { loadProp, pbr, surface } from "./assets";
import { add, box, canvasTexture, cyl, profile, rbox, std, tiledBox, type V } from "./geo";
import { patchProbes } from "./probes";

type Mats = ReturnType<typeof makeMats>;
let M: Mats;

function makeMats() {
  const metal = pbr("paintmetal"), fab = pbr("fabric"), rust = pbr("rust"), gm = pbr("gunmetal"), wood = pbr("wood");
  const m = {
    paintWhite: std(0xe8e6e0, 0.55, 0.05, { normalMap: metal.normalMap, normalScale: new THREE.Vector2(0.3, 0.3) }),
    steel: std(0x9aa0a6, 0.42, 0.85, { roughnessMap: gm.roughnessMap, normalMap: gm.normalMap }),
    darkSteel: std(0x33363a, 0.55, 0.7, { roughnessMap: gm.roughnessMap, normalMap: gm.normalMap }),
    rust: std(0xffffff, 0.9, 0.35, { map: rust.map, normalMap: rust.normalMap, roughnessMap: rust.roughnessMap }),
    rubber: std(0x121213, 0.93),
    plasticBlack: std(0x1a1b1d, 0.55),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x8fb3c4, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.28, envMapIntensity: 2.2, depthWrite: false }),
    tinted: new THREE.MeshPhysicalMaterial({ color: 0x1c2c36, metalness: 0.6, roughness: 0.04, transparent: true, opacity: 0.62, envMapIntensity: 2, depthWrite: false }),
    chrome: std(0xdfe3e8, 0.12, 1),
    headlight: std(0xfff6dc, 0.2, 0, { emissive: 0xfff1c4, emissiveIntensity: 0.5 }),
    taillight: std(0x7a0b0b, 0.25, 0, { emissive: 0xaa1010, emissiveIntensity: 0.5 }),
    seat: std(0x4a4038, 0.95, 0, { normalMap: fab.normalMap }),
    wood: std(0xb08a63, 0.72, 0, { map: wood.map, normalMap: wood.normalMap, roughnessMap: wood.roughnessMap }),
    darkWood: std(0x6b4a31, 0.6, 0, { map: wood.map, normalMap: wood.normalMap }),
    cloth: std(0xffffff, 0.95, 0, { map: fab.map, normalMap: fab.normalMap }),
    linen: std(0xe8e2d4, 0.95, 0, { normalMap: fab.normalMap }),
    stone: surface("concrete", 0xcfc8bb),
    brick: surface("brick"),
    roof: surface("roof", 0x8a8f99),
    warmGlow: std(0xffe2b0, 0.5, 0, { emissive: 0xffca7a, emissiveIntensity: 2.6 }),
    coolGlow: std(0xeaf3ff, 0.5, 0, { emissive: 0xcfe4ff, emissiveIntensity: 3 }),
  };
  for (const v of Object.values(m)) if (v !== m.glass && v !== m.tinted) patchProbes(v);
  return m;
}

const tintCache = new Map<string, THREE.MeshStandardMaterial>();
function cached(key: string, make: () => THREE.MeshStandardMaterial) {
  let m = tintCache.get(key);
  if (!m) { m = make(); patchProbes(m); tintCache.set(key, m); }
  return m;
}

const carPaint = (c: number) => cached("car" + c, () => new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3 }));

/** Weathered container paint: tinted albedo with streaks, scratches and rust blooms. */
const containerPaint = (color: number) => cached("cont" + color, () => {
  const rustImg = pbr("rust").map!.image as CanvasImageSource;
  const tex = canvasTexture(1024, (c, s) => {
    const r = rng(color);
    c.fillStyle = "#" + color.toString(16).padStart(6, "0");
    c.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},${r() * 0.035})`;
      c.beginPath(); c.arc(r() * s, r() * s, 4 + r() * 60, 0, 7); c.fill();
    }
    for (let i = 0; i < 90; i++) { // drip streaks
      const x = r() * s, y = r() * s * 0.6, h = 40 + r() * 320;
      const gr = c.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, `rgba(70,35,15,${0.1 + r() * 0.35})`); gr.addColorStop(1, "rgba(70,35,15,0)");
      c.fillStyle = gr; c.fillRect(x, y, 1 + r() * 5, h);
    }
    const pat = c.createPattern(rustImg, "repeat")!;
    c.fillStyle = pat;
    for (let i = 0; i < 150; i++) { // rust chips, heavier near the bottom
      const x = r() * s, y = r() > 0.55 ? s - r() * 90 : r() * s, rad = 2 + r() * r() * 22;
      c.globalAlpha = 0.55 + r() * 0.45;
      c.beginPath();
      for (let a = 0; a < 7; a += 0.7) c.lineTo(x + Math.cos(a) * rad * (0.4 + r()), y + Math.sin(a) * rad * (0.4 + r()) * 0.7);
      c.fill();
    }
    c.globalAlpha = 1;
    for (let i = 0; i < 260; i++) { // scratches
      c.strokeStyle = `rgba(215,215,205,${r() * 0.3})`; c.lineWidth = r() * 1.4;
      const x = r() * s, y = r() * s;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 70, y + (r() - 0.5) * 16); c.stroke();
    }
    const dirt = c.createLinearGradient(0, s * 0.72, 0, s);
    dirt.addColorStop(0, "rgba(40,30,20,0)"); dirt.addColorStop(1, "rgba(40,30,20,0.55)");
    c.fillStyle = dirt; c.fillRect(0, 0, s, s);
  });
  const p = pbr("paintmetal");
  return new THREE.MeshStandardMaterial({ map: tex, normalMap: p.normalMap, roughnessMap: p.roughnessMap, roughness: 1, metalness: 0.35, envMapIntensity: 1.1 });
});

/** Vertical-ribbed steel wall of width w, height h, facing +Z. */
function corrugated(w: number, h: number, depth = 0.05) {
  const pitch = 0.28;
  const n = Math.max(1, Math.round(w / pitch));
  const p = w / n;
  const pts: [number, number][] = [[-w / 2, 0]];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + i * p;
    pts.push([x + p * 0.18, 0], [x + p * 0.32, depth], [x + p * 0.68, depth], [x + p * 0.82, 0]);
  }
  pts.push([w / 2, 0]);
  const pos: number[] = [], uv: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const u0 = (ax + w / 2) / 6.1, u1 = (bx + w / 2) / 6.1;
    pos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function container(o: Obj) {
  const g = new THREE.Group();
  const len = o.w ?? 6.1, W = 2.44, H = 2.6, open = o.v === 1;
  const paint = containerPaint(o.color ?? 0x8a8f94);
  for (const k of [-1, 1]) {
    add(g, corrugated(len - 0.2, H - 0.24), paint, [0, 0.12, k * (W / 2 - 0.06)], [0, k > 0 ? 0 : Math.PI, 0]);
    if (open) add(g, corrugated(len - 0.2, H - 0.24, 0.035), paint, [0, 0.12, k * (W / 2 - 0.09)], [0, k > 0 ? Math.PI : 0, 0]);
    // rails, posts and corner castings
    add(g, tiledBox(len, 0.13, 0.11, 2), paint, [0, 0.065, k * (W / 2 - 0.055)]);
    add(g, tiledBox(len, 0.13, 0.11, 2), paint, [0, H - 0.065, k * (W / 2 - 0.055)]);
    for (const e of [-1, 1]) {
      add(g, tiledBox(0.12, H, 0.12, 2), paint, [e * (len / 2 - 0.06), H / 2, k * (W / 2 - 0.06)]);
      for (const y of [0.08, H - 0.08]) add(g, rbox(0.17, 0.16, 0.16, 0.02), M.darkSteel, [e * (len / 2 - 0.08), y, k * (W / 2 - 0.07)]);
    }
  }
  add(g, tiledBox(len - 0.1, 0.08, W - 0.12, 2), paint, [0, H - 0.06, 0]);
  for (let x = -len / 2 + 0.4; x < len / 2 - 0.3; x += 0.5) add(g, box(0.22, 0.025, W - 0.25), paint, [x, H - 0.005, 0]);
  add(g, tiledBox(len - 0.1, 0.06, W - 0.14, 1.4), open ? M.darkWood : M.darkSteel, [0, 0.07, 0]);
  for (const e of [-1, 1]) {
    add(g, box(0.1, 0.14, W), paint, [e * (len / 2 - 0.05), H - 0.07, 0]);
    add(g, box(0.1, open ? 0.1 : 0.14, W), paint, [e * (len / 2 - 0.05), open ? 0.05 : 0.07, 0]);
  }
  if (!open) {
    add(g, corrugated(W - 0.24, H - 0.24), paint, [-len / 2 + 0.06, 0.12, 0], [0, -Math.PI / 2, 0]);
    // cargo doors with locking bars
    for (const z of [-W / 4 + 0.03, W / 4 - 0.03]) {
      add(g, tiledBox(0.05, H - 0.26, W / 2 - 0.14, 2), paint, [len / 2 - 0.08, H / 2, z]);
      for (const dz of [-0.2, 0.2]) {
        add(g, cyl(0.02, 0.02, H - 0.2, 8), M.steel, [len / 2 - 0.03, H / 2, z + dz]);
        for (const y of [0.22, H - 0.22]) add(g, box(0.05, 0.08, 0.09), M.darkSteel, [len / 2 - 0.035, y, z + dz]);
        add(g, box(0.03, 0.04, 0.28), M.darkSteel, [len / 2 - 0.02, 1.15, z + dz * 0.4]);
      }
    }
  }
  const label = cached("label", () => {
    const t = canvasTexture(512, (c, s) => {
      c.clearRect(0, 0, s, s);
      c.fillStyle = "rgba(240,240,232,0.9)";
      c.font = "bold 74px monospace"; c.fillText("IRNU 482013", 20, 200);
      c.font = "bold 46px monospace"; c.fillText("45G1  MAX 30480 KG", 20, 280); c.fillText("IRONYARD LOGISTICS", 20, 345);
      c.strokeStyle = "rgba(240,240,232,0.9)"; c.lineWidth = 8; c.strokeRect(420, 135, 70, 80);
    });
    return std(0xffffff, 0.7, 0, { map: t, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
  });
  for (const k of [-1, 1]) add(g, new THREE.PlaneGeometry(1.5, 1.5), label, [len / 2 - 1.2, 1.55, k * (W / 2 + 0.006)], [0, k > 0 ? 0 : Math.PI, 0]).castShadow = false;
  return g;
}

function wheel(r = 0.36, w = 0.26) {
  const g = new THREE.Group();
  const tyre = new THREE.LatheGeometry(
    [[r * 0.62, -w / 2], [r * 0.9, -w / 2], [r, -w * 0.3], [r, w * 0.3], [r * 0.9, w / 2], [r * 0.62, w / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
  add(g, tyre, M.rubber, [0, 0, 0], [0, 0, Math.PI / 2]);
  for (const k of [-0.07, 0, 0.07]) add(g, new THREE.TorusGeometry(r * 0.995, 0.008, 4, 28), M.plasticBlack, [k * (w / 0.26), 0, 0], [0, Math.PI / 2, 0]);
  add(g, cyl(r * 0.63, r * 0.63, w * 0.7, 24), M.darkSteel, [0, 0, 0], [0, 0, Math.PI / 2]);
  for (const k of [-1, 1]) {
    add(g, new THREE.TorusGeometry(r * 0.56, 0.022, 8, 28), M.chrome, [k * w * 0.37, 0, 0], [0, Math.PI / 2, 0]);
    add(g, cyl(r * 0.16, r * 0.16, 0.05, 12), M.chrome, [k * w * 0.4, 0, 0], [0, 0, Math.PI / 2]);
    for (let i = 0; i < 6; i++) add(g, box(0.025, r * 0.48, 0.055), M.steel, [k * w * 0.36, Math.cos((i * Math.PI) / 3) * r * 0.32, Math.sin((i * Math.PI) / 3) * r * 0.32], [(i * Math.PI) / 3, 0, 0]);
  }
  return g;
}

const addWheels = (g: THREE.Group, track: number, zs: number[], r: number) => {
  for (const z of zs) for (const x of [-track, track]) { const w = wheel(r); w.position.set(x, r, z); g.add(w); }
};

/** Side profile car, forward = -Z. */
function sedan(color: number) {
  const g = new THREE.Group();
  const paint = carPaint(color);
  const arch = (cx: number): [number, number][] => [[cx - 0.45, 0.28], [cx - 0.38, 0.62], [cx - 0.2, 0.76], [cx + 0.2, 0.76], [cx + 0.38, 0.62], [cx + 0.45, 0.28]];
  add(g, profile([[-2.2, 0.35], [-1.9, 0.28], ...arch(-1.38), ...arch(1.38), [2.05, 0.3], [2.22, 0.45], [2.2, 0.72], [1.95, 0.84], [0.95, 0.98], [-1.5, 1.0], [-2.17, 0.92], [-2.24, 0.62]], 1.84, 0.09), paint);
  // greenhouse: glass volume plus painted pillars and roof
  add(g, profile([[-1.38, 0.98], [-0.86, 1.44], [0.3, 1.46], [1.02, 0.98]], 1.6, 0.04), M.tinted).castShadow = false;
  add(g, profile([[-0.94, 1.39], [-0.82, 1.5], [0.28, 1.52], [0.42, 1.41]], 1.62, 0.05), paint);
  for (const x of [-0.79, 0.79]) {
    const pillar = (a: [number, number], b: [number, number], t = 0.07) => {
      const dz = -(b[0] - a[0]), dy = b[1] - a[1];
      add(g, rbox(0.05, Math.hypot(dz, dy), t, 0.015), paint, [x, (a[1] + b[1]) / 2, -(a[0] + b[0]) / 2], [Math.atan2(dz, dy), 0, 0]);
    };
    pillar([-1.36, 0.98], [-0.85, 1.44], 0.1); pillar([1.0, 0.98], [0.3, 1.45]); pillar([-0.18, 0.98], [-0.18, 1.46], 0.09);
  }
  // interior
  for (const [x, z] of [[-0.4, -0.15], [0.4, -0.15], [-0.4, 0.75], [0.4, 0.75]] as const) {
    add(g, rbox(0.5, 0.16, 0.5, 0.06), M.seat, [x, 0.82, z]);
    add(g, rbox(0.48, 0.5, 0.13, 0.06), M.seat, [x, 1.05, z + 0.25], [-0.15, 0, 0]);
  }
  add(g, rbox(1.55, 0.14, 0.36, 0.05), M.plasticBlack, [0, 0.98, -0.82]);
  add(g, new THREE.TorusGeometry(0.17, 0.022, 8, 24), M.plasticBlack, [-0.4, 1.08, -0.62], [-0.35, 0, 0]);
  // trim, lights, mirrors, plates
  add(g, rbox(1.9, 0.18, 0.14, 0.05), M.plasticBlack, [0, 0.42, -2.18]);
  add(g, rbox(1.9, 0.18, 0.14, 0.05), M.plasticBlack, [0, 0.42, 2.18]);
  add(g, box(0.75, 0.2, 0.03), M.darkSteel, [0, 0.64, -2.245]);
  for (let i = 0; i < 4; i++) add(g, box(0.72, 0.012, 0.012), M.chrome, [0, 0.57 + i * 0.048, -2.265]);
  for (const x of [-0.64, 0.64]) {
    add(g, rbox(0.38, 0.13, 0.08, 0.04), M.headlight, [x, 0.7, -2.2]);
    add(g, rbox(0.42, 0.13, 0.07, 0.03), M.taillight, [x, 0.74, 2.19]);
    add(g, rbox(0.14, 0.12, 0.2, 0.04), paint, [x * 1.58, 1.08, -0.92]);
    add(g, box(0.01, 0.42, 0.008), M.plasticBlack, [x * 1.445, 0.68, 0.18]);
    for (const z of [-0.05, 0.9]) add(g, rbox(0.03, 0.035, 0.16, 0.012), M.chrome, [x * 1.445, 0.9, z]);
  }
  for (const z of [-2.27, 2.265]) add(g, box(0.5, 0.12, 0.01), M.paintWhite, [0, 0.46, z]);
  addWheels(g, 0.8, [-1.38, 1.38], 0.36);
  return g;
}

/** Delivery truck (v=0) or shuttle bus (v=1); ~7 m long, forward = -Z, centred between z=-2 and z=+2. */
function boxtruck(v: number) {
  const g = new THREE.Group();
  const cabPaint = carPaint(v ? 0xd9a021 : 0x2d5a78);
  const body = v ? carPaint(0xd9a021) : M.paintWhite;
  // cab (front, toward +Z in map space: z 1.8..3.9)
  const cab = new THREE.Group();
  add(cab, profile([[-1.05, 0.55], [1.05, 0.55], [1.12, 0.9], [1.05, 1.35], [-1.05, 1.35]], 2.4, 0.08), cabPaint);
  add(cab, profile([[-1.0, 1.35], [0.98, 1.35], [0.62, 2.12], [-1.0, 2.12]], 2.26, 0.03), M.glass).castShadow = false;
  add(cab, profile([[-1.05, 2.08], [0.64, 2.08], [0.5, 2.3], [-1.05, 2.3]], 2.4, 0.08), cabPaint);
  for (const x of [-1.15, 1.15]) {
    add(cab, rbox(0.09, 0.8, 0.14, 0.03), cabPaint, [x, 1.72, -0.8], [-0.43, 0, 0]);
    add(cab, rbox(0.09, 0.8, 0.22, 0.03), cabPaint, [x, 1.72, 0.9]);
    add(cab, rbox(0.09, 0.8, 0.1, 0.03), cabPaint, [x, 1.72, 0.05]);
    add(cab, rbox(0.1, 0.34, 0.2, 0.03), M.plasticBlack, [x * 1.14, 1.65, -0.75]);
    add(cab, rbox(0.38, 0.16, 0.06, 0.03), M.headlight, [x * 0.68, 0.95, -1.13]);
    add(cab, rbox(0.5, 0.18, 0.5, 0.06), M.seat, [x * 0.45, 1.3, 0.25]);
    add(cab, rbox(0.5, 0.6, 0.14, 0.06), M.seat, [x * 0.45, 1.65, 0.52]);
  }
  add(cab, rbox(2.5, 0.24, 0.2, 0.07), M.chrome, [0, 0.62, -1.14]);
  add(cab, box(1.1, 0.26, 0.03), M.plasticBlack, [0, 0.95, -1.125]);
  add(cab, rbox(2.1, 0.16, 0.4, 0.05), M.plasticBlack, [0, 1.38, -0.62]);
  cab.position.z = -3.05;
  g.add(cab);
  // cargo body z -1.9..2.2
  add(g, tiledBox(2.52, 2.5, 4.35, 2.2), body, [0, 1.95, 0.2]);
  for (let z = -1.85; z <= 2.3; z += 0.51) for (const x of [-1.27, 1.27]) add(g, box(0.025, 2.4, 0.045), v ? M.chrome : M.steel, [x, 1.95, z]);
  for (const y of [0.74, 3.16]) add(g, box(2.6, 0.12, 4.42), M.darkSteel, [0, y, 0.2]);
  if (v) for (let z = -1.4; z < 2.1; z += 0.85) for (const x of [-1.285, 1.285]) add(g, rbox(0.02, 0.6, 0.66, 0.01), M.plasticBlack, [x, 2.4, z]);
  const sign = cached("truck" + v, () => std(0xffffff, 0.6, 0.1, { transparent: true, map: canvasTexture(512, (c) => {
    c.clearRect(0, 0, 512, 512);
    c.fillStyle = v ? "#1c1c1c" : "#1f4e6e"; c.font = "900 78px sans-serif"; c.textAlign = "center";
    c.fillText(v ? "MAPLE COURT" : "HARBOR", 256, 240); c.font = "700 46px sans-serif"; c.fillText(v ? "TRANSIT 14" : "MOVING & CO.", 256, 310);
  }) }));
  for (const k of [-1, 1]) add(g, new THREE.PlaneGeometry(3.2, 3.2), sign, [k * 1.295, v ? 1.35 : 1.95, 0.2], [0, (k * Math.PI) / 2, 0]).castShadow = false;
  add(g, box(0.03, 2.3, 0.02), M.darkSteel, [0, 1.95, 2.39]);
  for (const x of [-0.16, 0.16]) add(g, cyl(0.018, 0.018, 2.2, 8), M.chrome, [x, 1.95, 2.4]);
  for (const x of [-1.05, 1.05]) add(g, rbox(0.28, 0.16, 0.06, 0.02), M.taillight, [x, 0.72, 2.42]);
  add(g, box(2.3, 0.1, 0.25), M.darkSteel, [0, 0.52, 2.35]);
  for (const x of [-0.6, 0.6]) add(g, box(0.14, 0.22, 5.9), M.darkSteel, [x, 0.62, -0.75]);
  add(g, cyl(0.24, 0.24, 0.9, 18), M.steel, [0.95, 0.55, -0.55], [Math.PI / 2, 0, 0]);
  addWheels(g, 1.08, [-3.25, 0.95, 1.75], 0.48);
  g.rotation.y = Math.PI; // cab faces +Z locally so colliders match the map layout
  const wrap = new THREE.Group();
  g.position.z = 0;
  wrap.add(g);
  return wrap;
}

function frame(o: Obj) {
  const g = new THREE.Group();
  const w = o.w!, h = o.h!, d = o.d!, t = 0.07;
  const trim = M.paintWhite;
  for (const x of [-w / 2 - t / 2 + 0.01, w / 2 + t / 2 - 0.01]) add(g, rbox(t, h + t, d, 0.012), trim, [x, h / 2, 0]);
  add(g, rbox(w + t * 2.6, t * 1.4, d + 0.04, 0.012), trim, [0, h + t / 2, 0]);
  if (o.v === 1) {
    add(g, rbox(w + t * 3, t, d + 0.12, 0.015), trim, [0, -t / 2, 0]);
    // mullions and broken glass corners; the opening itself stays shootable
    add(g, box(0.035, h, 0.04), trim, [0, h / 2, 0]);
    add(g, box(w, 0.03, 0.035), trim, [0, h * 0.78, 0]);
    add(g, box(w, h * 0.2, 0.008), M.glass, [0, h * 0.89, 0]).castShadow = false;
    for (const s of [-1, 1]) {
      const shard = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(s * -w * 0.22, 0), new THREE.Vector2(0, h * 0.35)]);
      add(g, new THREE.ShapeGeometry(shard), M.glass, [(s * w) / 2, 0, 0]).castShadow = false;
    }
  }
  return g;
}

function shutter(o: Obj) {
  const g = new THREE.Group();
  const w = o.w!, h = o.h!;
  for (const x of [-w / 2 - 0.04, w / 2 + 0.04]) add(g, box(0.09, h, o.d!), M.darkSteel, [x, h / 2, 0]);
  add(g, rbox(w + 0.25, 0.34, 0.34, 0.08), M.paintWhite, [0, h + 0.1, 0]);
  for (let i = 0; i < 3; i++) add(g, rbox(w, 0.1, 0.035, 0.012), M.paintWhite, [0, h - 0.08 - i * 0.1, 0]);
  return g;
}

function roof(o: Obj) {
  const g = new THREE.Group();
  const w = o.w!, d = o.d!, h = o.h!;
  const slope = Math.atan2(h, w / 2), len = Math.hypot(h, w / 2) + 0.35;
  const mat = surface("roof", o.color);
  for (const k of [-1, 1]) {
    add(g, tiledBox(len, 0.12, d + 0.5, 2.4), mat, [(k * w) / 4 + k * 0.12 * Math.cos(slope), h / 2 - 0.02, 0], [0, 0, -k * slope]);
    add(g, cyl(0.07, 0.07, d + 0.5, 10), M.paintWhite, [k * (w / 2 + 0.24), -0.14, 0], [Math.PI / 2, 0, 0]);
  }
  add(g, cyl(0.1, 0.1, d + 0.55, 10), M.darkSteel, [0, h + 0.04, 0], [Math.PI / 2, 0, 0]);
  const gable = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const wallMat = surface("concrete", 0xd8d2c4);
  for (const k of [-1, 1]) add(g, new THREE.ExtrudeGeometry(gable, { depth: 0.12, bevelEnabled: false }), wallMat, [0, 0, k * (d / 2 - 0.08) - 0.06]);
  for (const k of [-1, 1]) add(g, cyl(0.32, 0.32, 0.06, 20), M.darkSteel, [0, h * 0.42, k * (d / 2 - 0.01)], [Math.PI / 2, 0, 0]);
  return g;
}

let leafTex: THREE.Texture | null = null;
function leafMat(tint: number) {
  leafTex ??= canvasTexture(512, (c, s) => {
    const r = rng(9);
    c.clearRect(0, 0, s, s);
    for (let i = 0; i < 520; i++) {
      const a = r() * 6.28, rad = Math.sqrt(r()) * s * 0.44;
      const x = s / 2 + Math.cos(a) * rad, y = s / 2 + Math.sin(a) * rad;
      c.save(); c.translate(x, y); c.rotate(r() * 6.28);
      c.fillStyle = `hsl(${78 + r() * 40},${38 + r() * 25}%,${18 + r() * 26}%)`;
      c.beginPath(); c.ellipse(0, 0, 9 + r() * 11, 4 + r() * 5, 0, 0, 6.28); c.fill();
      c.strokeStyle = "rgba(200,220,120,0.35)"; c.lineWidth = 1; c.beginPath(); c.moveTo(-12, 0); c.lineTo(12, 0); c.stroke();
      c.restore();
    }
  });
  return cached("leaf" + tint, () => std(tint, 0.8, 0, { map: leafTex!, alphaTest: 0.45, side: THREE.DoubleSide }));
}

/** Cloud of alpha-cut leaf cards merged into one geometry. */
function foliage(count: number, size: number, spread: V, seed: number) {
  const r = rng(seed);
  const geos: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < count; i++) {
    let x = 0, y = 0, z = 0;
    do { x = r() * 2 - 1; y = r() * 2 - 1; z = r() * 2 - 1; } while (x * x + y * y + z * z > 1);
    const g = new THREE.PlaneGeometry(size * (0.7 + r() * 0.6), size * (0.7 + r() * 0.6));
    q.setFromEuler(e.set((r() - 0.5) * 2.2, r() * 6.28, r() * 6.28));
    g.applyMatrix4(m.compose(new THREE.Vector3(x * spread[0], y * spread[1], z * spread[2]), q, new THREE.Vector3(1, 1, 1)));
    // bend normals outward for soft canopy shading
    const n = g.attributes.normal;
    const out = new THREE.Vector3(x, y + 0.5, z).normalize();
    for (let k = 0; k < n.count; k++) n.setXYZ(k, out.x, out.y, out.z);
    geos.push(g);
  }
  return mergeGeometries(geos)!;
}

function tree(o: Obj) {
  const g = new THREE.Group();
  const h = o.h ?? 6, v = o.v ?? 1;
  const bark = cached("bark", () => std(0x5a4332, 0.95, 0, { map: pbr("wood").map, normalMap: pbr("wood").normalMap, normalScale: new THREE.Vector2(2, 2) }));
  add(g, cyl(h * 0.022, h * 0.045, h * 0.6, 10), bark, [0, h * 0.3, 0]);
  const r = rng(Math.floor(v * 31) + 2);
  const leaves = leafMat([0xffffff, 0xdfe8b8, 0xc4dcae][v % 3]);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + r(), y = h * (0.62 + r() * 0.25), rad = i === 0 ? 0 : h * 0.17;
    const p = new THREE.Vector3(Math.cos(a) * rad, i === 0 ? h * 0.85 : y, Math.sin(a) * rad);
    const from = new THREE.Vector3(0, h * 0.45, 0), dir = p.clone().sub(from);
    const branch = add(g, cyl(h * 0.006, h * 0.016, dir.length(), 6), bark, [0, 0, 0]);
    branch.position.copy(from).addScaledVector(dir, 0.5);
    branch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    add(g, foliage(70, h * 0.13, [h * 0.19, h * 0.15, h * 0.19], v * 7 + i), leaves, [p.x, p.y, p.z]);
  }
  return g;
}

function hedge(o: Obj) {
  const g = new THREE.Group();
  const w = o.w!, h = o.h!, d = o.d!;
  add(g, box(w - 0.25, h - 0.25, d - 0.3), cached("hedgecore", () => std(0x25381a, 1)), [0, h / 2 - 0.1, 0]);
  add(g, foliage(Math.round(w * 90), 0.3, [w / 2 - 0.05, h / 2 - 0.05, d / 2], Math.round(w * 10)), leafMat(0xcfe0b0), [0, h / 2, 0]);
  return g;
}

function fence(w: number, h: number, picket: boolean) {
  const g = new THREE.Group();
  const mat = picket ? M.paintWhite : M.wood;
  const pw = picket ? 0.08 : 0.19, gap = picket ? 0.09 : 0.012;
  const height = picket ? 0.95 : h;
  const n = Math.floor(w / (pw + gap));
  const shape: [number, number][] = [[-pw / 2, 0], [pw / 2, 0], [pw / 2, height - 0.06], [0, height], [-pw / 2, height - 0.06]];
  const plank = new THREE.ExtrudeGeometry(new THREE.Shape(shape.map(([a, b]) => new THREE.Vector2(a, b))), { depth: 0.022, bevelEnabled: false });
  const uv = plank.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.2 + 0.5, uv.getY(i) * 0.5);
  const inst = new THREE.InstancedMesh(plank, mat, n);
  const m = new THREE.Matrix4(), c = new THREE.Color(), r = rng(Math.round(w * 13));
  for (let i = 0; i < n; i++) {
    inst.setMatrixAt(i, m.makeTranslation(-w / 2 + (i + 0.5) * (w / n), 0, -0.011 + (r() - 0.5) * 0.008));
    const k = 0.82 + r() * 0.24;
    inst.setColorAt(i, c.setRGB(k, k * 0.98, k * 0.95));
  }
  inst.castShadow = inst.receiveShadow = true;
  g.add(inst);
  for (const y of [0.25, height - 0.28]) add(g, tiledBox(w, 0.08, 0.04, 1.4), mat, [0, y, -0.04]);
  for (let x = -w / 2; x <= w / 2; x += 2.4) add(g, rbox(0.11, height + 0.04, 0.11, 0.015), mat, [x, (height + 0.04) / 2, -0.07]);
  return g;
}

function backdrop(v: number) {
  const g = new THREE.Group();
  const col = [0xb7c4b0, 0xc9a58c, 0xaab4c6][v % 3];
  const wall = surface("concrete", col);
  add(g, tiledBox(9, 5.6, 7, 3), wall, [0, 2.8, 0]);
  const r = roof({ t: "roof", x: 0, y: 0, z: 0, ry: 0, w: 9.2, d: 7, h: 2.4, color: 0x585d66 });
  r.position.y = 5.6;
  g.add(r);
  for (const x of [-3, 0, 3]) for (const y of [1.6, 4.1]) {
    add(g, box(1.3, 1.2, 0.08), M.paintWhite, [x, y, 3.53]);
    add(g, box(1.12, 1.02, 0.1), x === 0 && y < 2 ? M.darkWood : M.plasticBlack, [x, y, 3.545]);
    add(g, box(0.05, 1.02, 0.12), M.paintWhite, [x, y, 3.55]);
  }
  return g;
}

function floodlight(h: number) {
  const g = new THREE.Group();
  add(g, cyl(0.09, 0.16, h, 10), M.darkSteel, [0, h / 2, 0]);
  add(g, box(1.5, 0.08, 0.08), M.darkSteel, [0, h, 0]);
  for (const x of [-0.55, 0, 0.55]) {
    add(g, rbox(0.46, 0.34, 0.22, 0.04), M.plasticBlack, [x, h - 0.05, -0.1], [-0.5, 0, 0]);
    add(g, box(0.38, 0.26, 0.02), M.coolGlow, [x, h - 0.105, -0.205], [-0.5, 0, 0]);
  }
  // volumetric shaft
  const beam = new THREE.Mesh(new THREE.ConeGeometry(3.4, h * 1.15, 28, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: "varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=-mv.xyz; gl_Position=projectionMatrix*mv;}",
    fragmentShader: "varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){float edge=pow(abs(dot(normalize(vN),normalize(vV))),2.); float a=edge*pow(vUv.y,2.2)*0.16; gl_FragColor=vec4(vec3(0.75,0.85,1.0)*a,1.);}",
  }));
  beam.position.set(0, h - (h * 1.15) / 2 * Math.cos(0.5), -(h * 1.15) / 2 * Math.sin(0.5));
  beam.rotation.x = 0.5;
  beam.userData.noMerge = true;
  g.add(beam);
  return g;
}

function gantry(h: number) {
  const g = new THREE.Group();
  const paint = containerPaint(0xd27a1e);
  const beam = (a: THREE.Vector3, b: THREE.Vector3, t: number) => {
    const d = b.clone().sub(a);
    const m = add(g, box(t, d.length(), t), paint);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  const p = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const x of [-7, 7]) for (const z of [-3, 3]) beam(p(x * 1.15, 0, z * 1.4), p(x, h, z), 0.55);
  for (const z of [-3, 3]) {
    beam(p(-13, h, z), p(20, h, z), 0.7);
    beam(p(-13, h + 2, z), p(20, h + 2, z), 0.25);
    for (let x = -13; x < 19; x += 3) { beam(p(x, h, z), p(x + 1.5, h + 2, z), 0.16); beam(p(x + 1.5, h + 2, z), p(x + 3, h, z), 0.16); }
  }
  add(g, box(2.6, 1.6, 3), M.paintWhite, [8, h - 1.2, 0]);
  add(g, box(2.62, 0.8, 2.4), M.glass, [8, h - 1.1, 0]);
  for (const z of [-0.6, 0.6]) beam(p(14, h, z), p(14, h - 7, z), 0.05);
  add(g, box(2.5, 0.3, 6.1), M.darkSteel, [14, h - 7.1, 0]);
  return g;
}

function counter(w: number) {
  const g = new THREE.Group();
  add(g, rbox(w, 0.84, 0.62, 0.01), M.paintWhite, [0, 0.44, 0]);
  add(g, rbox(w + 0.06, 0.05, 0.68, 0.015), surface("concrete", 0x55585c), [0, 0.885, 0]);
  for (let x = -w / 2 + 0.33; x < w / 2; x += 0.65) {
    add(g, rbox(0.6, 0.68, 0.025, 0.008), M.paintWhite, [x, 0.42, 0.315]);
    add(g, box(0.22, 0.02, 0.03), M.chrome, [x, 0.72, 0.34]);
  }
  add(g, box(0.62, 0.012, 0.42), M.steel, [-0.55, 0.915, 0]);
  add(g, cyl(0.018, 0.018, 0.28, 8), M.chrome, [-0.55, 1.05, -0.22]);
  add(g, box(0.03, 0.03, 0.2), M.chrome, [-0.55, 1.19, -0.13]);
  for (const x of [0.35, 0.62]) add(g, new THREE.TorusGeometry(0.1, 0.012, 6, 20), M.plasticBlack, [x, 0.915, 0], [Math.PI / 2, 0, 0]);
  add(g, cyl(0.09, 0.08, 0.14, 16), M.chrome, [0.35, 0.99, 0]);
  add(g, tiledBox(w, 0.7, 0.34, 1.4), M.wood, [0, 1.9, -0.14]);
  return g;
}

function bed(color: number) {
  const g = new THREE.Group();
  const sheet = cached("sheet" + color, () => std(color, 0.95, 0, { normalMap: pbr("fabric").normalMap, normalScale: new THREE.Vector2(1.5, 1.5) }));
  add(g, rbox(1.7, 0.28, 2.5, 0.03), M.darkWood, [0, 0.22, 0]);
  add(g, rbox(1.62, 0.22, 2.4, 0.08), M.linen, [0, 0.45, 0]);
  add(g, rbox(1.68, 0.12, 1.6, 0.05), sheet, [0, 0.55, 0.42]);
  for (const x of [-0.4, 0.4]) add(g, rbox(0.62, 0.15, 0.4, 0.07), M.linen, [x, 0.62, -0.9], [0.15, 0, 0]);
  add(g, rbox(1.76, 0.95, 0.09, 0.03), M.darkWood, [0, 0.55, -1.27]);
  return g;
}

export async function buildObject(o: Obj): Promise<THREE.Object3D | null> {
  M ??= makeMats();
  let g: THREE.Object3D | null = null;
  if (/^(Sofa|CoffeeTable|Television|painted_|steel_frame|metal_|old_|portable_|covered_|concrete_road|street_lamp|fire_hydrant|shrub_|wooden_|exterior_|utility_|barrel|Barrel|cardboard|overhead)/.test(o.t)) {
    if (o.t === "overhead_crane") {
      g = await loadProp(o.t, 4.2);
      g.scale.x *= 2.5; g.scale.z *= 1.2;
    } else g = await loadProp(o.t, o.h ?? 1);
    if (o.t === "street_lamp_01") {
      const wrap = new THREE.Group();
      wrap.add(g);
      g = wrap;
    }
  } else if (o.t === "container") g = container(o);
  else if (o.t === "sedan") g = sedan(o.color!);
  else if (o.t === "boxtruck") g = boxtruck(o.v ?? 0);
  else if (o.t === "frame") g = frame(o);
  else if (o.t === "shutter") g = shutter(o);
  else if (o.t === "roof") g = roof(o);
  else if (o.t === "tree") g = tree(o);
  else if (o.t === "hedge") g = hedge(o);
  else if (o.t === "fence") g = fence(o.w!, o.h!, false);
  else if (o.t === "picket") g = fence(o.w!, 1, true);
  else if (o.t === "backdrop") g = backdrop(o.v ?? 0);
  else if (o.t === "floodlight") g = floodlight(o.h!);
  else if (o.t === "gantry") g = gantry(o.h!);
  else if (o.t === "counter") g = counter(o.w!);
  else if (o.t === "bed") g = bed(o.color!);
  else {
    const n = new THREE.Group();
    g = n;
    if (o.t === "chimney") {
      add(n, tiledBox(0.8, 2.6, 0.6, 1.5), M.brick, [0, 1.3, 0]);
      add(n, box(0.95, 0.12, 0.75), M.stone, [0, 2.65, 0]);
      for (const x of [-0.18, 0.18]) add(n, cyl(0.09, 0.1, 0.3, 10), M.rust, [x, 2.85, 0]);
    } else if (o.t === "rug") {
      const mat = cached("rug" + o.color, () => std(o.color!, 1, 0, { normalMap: pbr("fabric").normalMap }));
      add(n, rbox(o.w!, 0.02, o.d!, 0.008), mat, [0, 0.005, 0]);
      add(n, box(o.w! - 0.3, 0.004, o.d! - 0.3), M.linen, [0, 0.016, 0]);
      add(n, box(o.w! - 0.42, 0.005, o.d! - 0.42), mat, [0, 0.017, 0]);
    } else if (o.t === "picture") {
      const art = cached("art" + o.x, () => std(0xffffff, 0.5, 0, { map: canvasTexture(256, (c, s) => {
        const r = rng(Math.round(o.x * 10) + 400);
        const gr = c.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, "#d99a6c"); gr.addColorStop(1, "#33506b"); c.fillStyle = gr; c.fillRect(0, 0, s, s);
        for (let i = 0; i < 4; i++) { c.fillStyle = `hsl(${200 + r() * 40},30%,${30 - i * 5}%)`; c.beginPath(); c.moveTo(0, s); for (let x = 0; x <= s; x += 32) c.lineTo(x, s * (0.45 + i * 0.12) + r() * 40); c.lineTo(s, s); c.fill(); }
      }) }));
      add(n, rbox(o.w! + 0.1, o.h! + 0.1, 0.05, 0.015), M.darkWood);
      add(n, new THREE.PlaneGeometry(o.w!, o.h!), art, [0, 0, 0.028]);
    } else if (o.t === "fridge") {
      add(n, rbox(0.75, 1.9, 0.72, 0.05), M.steel, [0, 0.95, 0]);
      add(n, box(0.76, 0.012, 0.73), M.plasticBlack, [0, 1.22, 0]);
      for (const y of [0.85, 1.5]) add(n, rbox(0.035, 0.4, 0.04, 0.012), M.chrome, [-0.28, y, 0.385]);
    } else if (o.t === "table") {
      add(n, rbox(1.3, 0.05, 1, 0.015), M.wood, [0, 0.75, 0]);
      for (const x of [-0.56, 0.56]) for (const z of [-0.41, 0.41]) add(n, rbox(0.07, 0.74, 0.07, 0.012), M.wood, [x, 0.37, z]);
      add(n, cyl(0.13, 0.08, 0.07, 18), M.paintWhite, [0.2, 0.81, 0]);
      add(n, cyl(0.04, 0.035, 0.1, 12), M.taillight, [-0.3, 0.825, 0.15]);
    } else if (o.t === "mailbox") {
      add(n, box(0.09, 1.05, 0.09), M.darkWood, [0, 0.52, 0]);
      const mat = cached("mb" + o.color, () => std(o.color!, 0.35, 0.6));
      add(n, box(0.26, 0.15, 0.46), mat, [0, 1.12, 0]);
      add(n, cyl(0.13, 0.13, 0.46, 18), mat, [0, 1.195, 0], [Math.PI / 2, 0, 0]);
      add(n, box(0.015, 0.18, 0.04), M.taillight, [0.145, 1.27, 0.08]);
      add(n, box(0.015, 0.06, 0.1), M.taillight, [0.145, 1.34, 0.11]);
    } else if (o.t === "shed") {
      const mat = surface("paint", o.color);
      add(n, tiledBox(3, 2.3, 3.2, 1.4), M.wood, [0, 1.15, 0]);
      for (let y = 0.15; y < 2.3; y += 0.22) add(n, box(3.04, 0.012, 3.24), M.darkWood, [0, y, 0]);
      add(n, tiledBox(3.4, 0.1, 3.6, 2), surface("roof", 0x666a72), [0, 2.38, 0], [0.06, 0, 0]);
      add(n, rbox(1.1, 2, 0.06, 0.01), mat, [0, 1.02, 1.62]);
      add(n, box(0.05, 0.18, 0.05), M.chrome, [0.38, 1.05, 1.67]);
    } else if (o.t === "swing") {
      const mat = cached("swingpaint", () => std(0xb8452f, 0.5, 0.4));
      for (const x of [-1.25, 1.25]) for (const k of [-1, 1]) add(n, cyl(0.045, 0.045, 2.35, 8), mat, [x, 1.1, k * 0.35], [-k * 0.3, 0, 0]);
      add(n, cyl(0.055, 0.055, 2.65, 10), mat, [0, 2.2, 0], [0, 0, Math.PI / 2]);
      for (const x of [-0.55, 0.55]) {
        for (const e of [-0.2, 0.2]) add(n, cyl(0.008, 0.008, 1.7, 5), M.steel, [x + e, 1.35, 0]);
        add(n, rbox(0.46, 0.04, 0.2, 0.012), M.plasticBlack, [x, 0.5, 0]);
      }
    } else return null;
  }
  if (g) {
    g.position.set(o.x, o.y, o.z);
    g.rotation.y = o.ry;
  }
  return g;
}
