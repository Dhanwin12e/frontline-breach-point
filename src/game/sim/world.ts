import type { MapDef, Solid } from "./mapbuilder";
import { clamp, type V3 } from "./math";

const CELL = 2;
export type Hit = { t: number; solid: Solid; nx: number; ny: number; nz: number };

export class World {
  private grid = new Map<number, number[]>();
  private stamp: Uint32Array;
  private tick = 0;
  constructor(public map: MapDef) {
    this.stamp = new Uint32Array(map.solids.length);
    map.solids.forEach((s, i) => {
      for (let cx = Math.floor(Math.max(s.x0, -48) / CELL); cx <= Math.floor(Math.min(s.x1, 48) / CELL); cx++)
        for (let cz = Math.floor(Math.max(s.z0, -48) / CELL); cz <= Math.floor(Math.min(s.z1, 48) / CELL); cz++) {
          const k = this.key(cx, cz);
          let l = this.grid.get(k);
          if (!l) this.grid.set(k, (l = []));
          l.push(i);
        }
    });
  }
  private key(cx: number, cz: number) { return (cx + 512) * 1024 + (cz + 512); }

  query(x0: number, z0: number, x1: number, z1: number, fn: (s: Solid) => void) {
    const t = ++this.tick;
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++)
        for (const i of this.grid.get(this.key(cx, cz)) ?? []) {
          if (this.stamp[i] === t) continue;
          this.stamp[i] = t;
          fn(this.map.solids[i]);
        }
  }

  overlaps(x: number, y: number, z: number, r: number, h: number): Solid | null {
    let found: Solid | null = null;
    this.query(x - r, z - r, x + r, z + r, (s) => {
      if (x + r > s.x0 && x - r < s.x1 && z + r > s.z0 && z - r < s.z1 && y + h > s.y0 && y < s.y1) {
        if (!found || s.y1 > found.y1) found = s;
      }
    });
    return found;
  }

  /** Nearest hit along a unit ray, walking the grid cell by cell. */
  raycast(o: V3, d: V3, max: number, skip?: (s: Solid) => boolean): Hit | null {
    const t = ++this.tick;
    let best: Hit | null = null, bestT = max;
    let cx = Math.floor(o.x / CELL), cz = Math.floor(o.z / CELL);
    const sx = d.x >= 0 ? 1 : -1, sz = d.z >= 0 ? 1 : -1;
    const dx = d.x === 0 ? Infinity : Math.abs(CELL / d.x), dz = d.z === 0 ? Infinity : Math.abs(CELL / d.z);
    let tx = d.x === 0 ? Infinity : ((cx + (sx > 0 ? 1 : 0)) * CELL - o.x) / d.x;
    let tz = d.z === 0 ? Infinity : ((cz + (sz > 0 ? 1 : 0)) * CELL - o.z) / d.z;
    const ix = 1 / (d.x || 1e-9), iy = 1 / (d.y || 1e-9), iz = 1 / (d.z || 1e-9);
    let entry = 0;
    while (entry <= bestT) {
      const list = this.grid.get(this.key(cx, cz));
      if (list) for (const i of list) {
        if (this.stamp[i] === t) continue;
        this.stamp[i] = t;
        const s = this.map.solids[i];
        const ax = (s.x0 - o.x) * ix, bx = (s.x1 - o.x) * ix;
        const ay = (s.y0 - o.y) * iy, by = (s.y1 - o.y) * iy;
        const az = (s.z0 - o.z) * iz, bz = (s.z1 - o.z) * iz;
        const nx = Math.min(ax, bx), ny = Math.min(ay, by), nz = Math.min(az, bz);
        const near = Math.max(nx, ny, nz);
        const far = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
        if (near > far || far < 0 || near < 0 || near >= bestT || skip?.(s)) continue;
        bestT = near;
        best = { t: near, solid: s, nx: near === nx ? -sx : 0, ny: near === ny ? (d.y >= 0 ? -1 : 1) : 0, nz: near === nz && near !== nx ? -sz : 0 };
      }
      if (tx < tz) { entry = tx; tx += dx; cx += sx; }
      else { entry = tz; tz += dz; cz += sz; }
      if (!Number.isFinite(entry)) break;
    }
    return best;
  }

  /** Thickness of a solid along a ray, for bullet penetration. */
  thickness(s: Solid) { return Math.min(s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0); }

  visible(a: V3, b: V3) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.001) return true;
    return !this.raycast(a, { x: dx / len, y: dy / len, z: dz / len }, len);
  }
}

export const RADIUS = 0.32;
export const STAND_H = 1.8;
export const CROUCH_H = 1.25;
export const eyeHeight = (b: { crouch: boolean }) => (b.crouch ? 1.05 : 1.62);

export const BTN = { FIRE: 1, ADS: 2, JUMP: 4, CROUCH: 8, SPRINT: 16, RELOAD: 32, SWAP: 64, LETHAL: 128, TACTICAL: 256 } as const;
export type Cmd = { dt: number; mx: number; mz: number; yaw: number; pitch: number; b: number; seq?: number; vt?: number };

export type Body = {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  onGround: boolean; crouch: boolean; sprint: boolean; slide: number; jumpHeld: boolean; crouchHeld: boolean;
};

export const newBody = (x = 0, y = 0, z = 0): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false, sprint: false, slide: 0, jumpHeld: false, crouchHeld: false });

/** Character movement. Used by the authoritative sim and by client prediction. */
export function moveBody(world: World, p: Body, cmd: Cmd, speedMul: number) {
  const dt = cmd.dt;
  const wantCrouch = (cmd.b & BTN.CROUCH) !== 0;
  const ads = (cmd.b & BTN.ADS) !== 0;
  let mx = clamp(cmd.mx, -1, 1), mz = clamp(cmd.mz, -1, 1);
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  p.sprint = (cmd.b & BTN.SPRINT) !== 0 && mz > 0.4 && !ads && !(cmd.b & BTN.FIRE) && p.slide <= 0;
  const speedNow = Math.hypot(p.vx, p.vz);

  if (wantCrouch && !p.crouchHeld && p.onGround && speedNow > 5.6 && p.slide <= 0) {
    p.slide = 0.75;
    const k = (9 * speedMul) / (speedNow || 1);
    p.vx *= k; p.vz *= k;
  }
  p.crouchHeld = wantCrouch;

  const shouldCrouch = wantCrouch || p.slide > 0;
  if (shouldCrouch) p.crouch = true;
  else if (p.crouch && !world.overlaps(p.x, p.y + 0.001, p.z, RADIUS, STAND_H)) p.crouch = false;
  if (p.crouch && !shouldCrouch) p.sprint = false;

  const s = Math.sin(cmd.yaw), c = Math.cos(cmd.yaw);
  const wishX = -s * mz + c * mx, wishZ = -c * mz - s * mx;
  let speed = p.sprint ? 6.7 : 4.5;
  if (p.crouch) speed = 2.3;
  if (ads) speed = Math.min(speed, 2.8);
  speed *= speedMul;

  if (p.slide > 0) {
    p.slide -= dt;
    const f = Math.exp(-1.6 * dt);
    p.vx *= f; p.vz *= f;
    if (!wantCrouch) p.slide = 0;
  } else {
    const accel = p.onGround ? 55 : 9;
    const tx = wishX * speed, tz = wishZ * speed;
    const dx = tx - p.vx, dz = tz - p.vz, dl = Math.hypot(dx, dz);
    const step = accel * dt;
    if (dl <= step) { p.vx = tx; p.vz = tz; }
    else { p.vx += (dx / dl) * step; p.vz += (dz / dl) * step; }
  }

  const jump = (cmd.b & BTN.JUMP) !== 0;
  if (jump && !p.jumpHeld && p.onGround && !world.overlaps(p.x, p.y + 0.001, p.z, RADIUS, STAND_H)) {
    p.vy = 5.4; p.onGround = false; p.slide = 0;
  }
  p.jumpHeld = jump;
  p.vy -= 16 * dt;

  const h = p.crouch ? CROUCH_H : STAND_H;
  const moveAxis = (axis: "x" | "z", d: number) => {
    if (!d) return;
    const nx = axis === "x" ? p.x + d : p.x, nz = axis === "z" ? p.z + d : p.z;
    const hit = world.overlaps(nx, p.y + 0.001, nz, RADIUS, h);
    if (!hit) { p.x = nx; p.z = nz; return; }
    const rise = hit.y1 - p.y;
    if (p.onGround && rise > 0 && rise <= 0.45 && !world.overlaps(nx, hit.y1 + 0.001, nz, RADIUS, h)) {
      p.x = nx; p.z = nz; p.y = hit.y1 + 0.001;
      return;
    }
    if (axis === "x") { p.x = d > 0 ? Math.max(p.x, hit.x0 - RADIUS - 0.001) : Math.min(p.x, hit.x1 + RADIUS + 0.001); p.vx = 0; }
    else { p.z = d > 0 ? Math.max(p.z, hit.z0 - RADIUS - 0.001) : Math.min(p.z, hit.z1 + RADIUS + 0.001); p.vz = 0; }
    if (world.overlaps(p.x, p.y + 0.001, p.z, RADIUS, h)) { p.x -= axis === "x" ? d : 0; p.z -= axis === "z" ? d : 0; }
  };
  const steps = Math.max(1, Math.ceil((Math.hypot(p.vx, p.vz) * dt) / 0.2));
  for (let i = 0; i < steps; i++) {
    moveAxis("x", (p.vx * dt) / steps);
    moveAxis("z", (p.vz * dt) / steps);
  }

  const wasGround = p.onGround;
  p.onGround = false;
  let ny = p.y + p.vy * dt;
  const hit = world.overlaps(p.x, ny, p.z, RADIUS, h);
  if (hit) {
    if (p.vy <= 0) { ny = hit.y1 + 0.0005; p.onGround = true; }
    else ny = p.y;
    p.vy = 0;
  } else if (wasGround && p.vy <= 0) {
    // stick to stairs while walking down
    const below = world.overlaps(p.x, p.y - 0.3, p.z, RADIUS, 0.3);
    if (below && p.y - below.y1 <= 0.3 && p.y - below.y1 >= 0) { ny = below.y1 + 0.0005; p.onGround = true; p.vy = 0; }
  }
  p.y = ny;
  const bd = world.map.bounds;
  p.x = clamp(p.x, bd.x0 + RADIUS, bd.x1 - RADIUS);
  p.z = clamp(p.z, bd.z0 + RADIUS, bd.z1 - RADIUS);
  if (p.y < -3) { p.y = 0.1; p.vy = 0; }
}
