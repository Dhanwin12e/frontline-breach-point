import { Builder, emptyMap, type MapDef } from "../mapbuilder";
import { rng } from "../math";

const COLORS = [0x9b2d20, 0x1f5673, 0x3c6e47, 0xc9822b, 0x8a8f94, 0x6d2f4f, 0xb7a23a, 0x24415f];
export const CONTAINER = { w: 2.44, h: 2.6 };

/** "Ironyard": an original pinwheel of shipping containers for point-blank fights. */
export function ironyard(): MapDef {
  const map = emptyMap({
    id: "ironyard", name: "Ironyard", tagline: "Container terminal at dusk. No room to breathe.",
    bounds: { x0: -14, x1: 14, z0: -14, z1: 14 },
    sky: "/assets/sky/dusk.hdr",
    sun: { x: 20, y: 15, z: -12, color: 0xff9a55, intensity: 3.1 },
    fog: { color: 0x3d4659, density: 0.011 }, exposure: 0.85, envIntensity: 0.45,
  });
  const b = new Builder(map);
  const rand = rng(77);
  const color = () => COLORS[Math.floor(rand() * COLORS.length)];
  const { w: W, h: H } = CONTAINER;

  /** Container of length `len` along X (alongX) or Z. Open ones can be run through. */
  const container = (x: number, z: number, len: number, alongX: boolean, y = 0, open = false, col = color()) => {
    b.obj("container", x, y, z, alongX ? 0 : Math.PI / 2, { w: len, color: col, v: open ? 1 : 0 });
    const sx = alongX ? len : W, sz = alongX ? W : len;
    if (!open) return b.block(x, y, z, sx, H, sz, { s: "metal" });
    b.block(x, y, z, sx, 0.1, sz, { s: "metal" });
    b.block(x, y + H - 0.12, z, sx, 0.12, sz, { s: "metal" });
    const t = 0.09;
    for (const k of [-1, 1]) {
      if (alongX) b.block(x, y, z + k * (W / 2 - t / 2), len, H, t, { s: "metal", thin: true });
      else b.block(x + k * (W / 2 - t / 2), y, z, t, H, len, { s: "metal", thin: true });
    }
  };

  b.box(-40, -0.6, -40, 40, 0, 40, { m: "yard", s: "concrete" });

  // Four-fold pinwheel
  for (let k = 0; k < 4; k++) {
    const rot = (x: number, z: number): [number, number] => (k === 0 ? [x, z] : k === 1 ? [-z, x] : k === 2 ? [-x, -z] : [z, -x]);
    const odd = k % 2 === 1;
    const [ax, az] = rot(6.05, 4.25);
    container(ax, az, 6.1, !odd, 0, true);
    const [sx, sz] = rot(11.05, 0);
    container(sx, sz, 6.1, odd);
    if (k % 2 === 0) container(sx, sz, 6.1, odd, H);

    const prop = (t: string, x: number, z: number, w: number, h: number, d: number, ry = 0, y = 0, s: "wood" | "metal" | "concrete" = "wood") => {
      const [px, pz] = rot(x, z);
      b.obj(t, px, y, pz, ry - (k * Math.PI) / 2, { h });
      b.block(px, y, pz, odd ? d : w, h, odd ? w : d, { s, thin: s === "wood" });
    };
    prop("wooden_crate_02", 7.9, 9.6, 1.5, 1.05, 0.95);
    prop("wooden_crate_02", 7.9, 9.6, 1.3, 0.8, 0.85, 0.3, 1.05);
    prop("concrete_road_barrier", 2.5, 0.2, 0.55, 0.95, 1.7, Math.PI / 2, 0, "concrete");
    prop("barrel_03", 2.7, 11.4, 0.65, 0.98, 0.65, 0, 0, "metal");
    prop("Barrel_01", 3.4, 11.6, 0.65, 0.98, 0.65, 1, 0, "metal");
    prop("old_military_crate", -6.6, 11.9, 1.9, 0.62, 1.0);
    const [cx, cz] = rot(6.4, 6.2);
    b.obj("old_tyre", cx, 0, cz, k, { h: 0.6 });
    const [px, pz] = rot(13.6, 13.6);
    b.obj("floodlight", px, 0, pz, Math.atan2(px, pz), { h: 10 });
    map.lights.push({ x: px * 0.72, y: 6.5, z: pz * 0.72, color: k % 2 ? 0xffd29a : 0xbfd8ff, intensity: 70, range: 20 });
  }
  // centre cover stack
  b.obj("wooden_crate_02", 0, 0, 0, 0.78, { h: 1.15 });
  b.block(0, 0, 0, 1.25, 1.15, 1.25, { s: "wood", thin: true });

  // perimeter wall of stacked containers
  for (const edge of [-15.22, 15.22]) {
    for (let i = -2; i <= 2; i++) {
      const p = i * 6.12;
      for (const alongX of [true, false]) {
        const x = alongX ? p : edge, z = alongX ? edge : p;
        container(x, z, 6.1, alongX);
        container(x, z, 6.1, alongX, H);
        if (rand() > 0.55) container(x + (alongX ? 0 : Math.sign(edge) * 0.3), z + (alongX ? Math.sign(edge) * 0.3 : 0), 6.1, alongX, H * 2);
      }
    }
  }
  for (const k of [-1, 1]) {
    b.box(k * 14, 0, -16, k * 17, 12, 16);
    b.box(-16, 0, k * 14, 16, 12, k * 17);
  }
  // distant stacks and cranes
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2, r = 24 + rand() * 9;
    const n = 1 + Math.floor(rand() * 4);
    for (let j = 0; j < n; j++) b.obj("container", Math.cos(a) * r, j * H, Math.sin(a) * r, -a + Math.PI / 2, { w: 6.1, color: color(), v: 0 });
  }
  b.obj("gantry", -27, 0, -6, Math.PI / 2, { h: 20 });
  b.obj("gantry", 29, 0, 12, -Math.PI / 2, { h: 23 });
  b.obj("overhead_crane", 0, 7.4, -1.5, 0, { w: 30 });

  const yawIn = (x: number, z: number) => Math.atan2(x, z);
  const sp = (team: 0 | 1, x: number, z: number) => map.spawns[team].push({ x, y: 0.12, z, yaw: yawIn(x, z) });
  for (const [x, z] of [[-12, -12], [-12.9, -5], [-13, 0], [-12.9, 5], [-12, 12], [-5, 12.8]]) sp(0, x, z);
  for (const [x, z] of [[12, 12], [12.9, 5], [13, 0], [12.9, -5], [12, -12], [5, -12.8]]) sp(1, x, z);
  map.flags = [
    { name: "A", x: -10, y: 0, z: -10 },
    { name: "B", x: 0, y: 0, z: 2.1 },
    { name: "C", x: 10, y: 0, z: 10 },
  ];
  return map;
}
