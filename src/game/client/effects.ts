import * as THREE from "three";
import type { Flag, Grenade, Smoke, Tag } from "../sim/match";
import { rng, type V3 } from "../sim/math";
import { add, canvasTexture, cyl, rbox, std } from "./geo";

type Particle = { s: THREE.Sprite; v: THREE.Vector3; life: number; max: number; size: number; grow: number; gravity: number; opacity: number };

const puff = (seed: number) => canvasTexture(128, (c, s) => {
  const r = rng(seed);
  c.clearRect(0, 0, s, s);
  for (let i = 0; i < 28; i++) {
    const x = s / 2 + (r() - 0.5) * s * 0.5, y = s / 2 + (r() - 0.5) * s * 0.5, rad = 10 + r() * 24;
    const g = c.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, "rgba(255,255,255,0.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, s, s);
  }
});
const dot = () => canvasTexture(64, (c, s) => {
  const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.4, "rgba(255,220,150,0.8)"); g.addColorStop(1, "rgba(255,120,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, s, s);
});

export class Effects {
  root = new THREE.Group();
  quality: "low" | "medium" | "high" = "high";
  private smokeTex = [puff(1), puff(2), puff(3)];
  private dotTex = dot();
  private particles: Particle[] = [];
  private tracers: { m: THREE.Mesh; from: THREE.Vector3; dir: THREE.Vector3; len: number; d: number }[] = [];
  private tracerGeo: THREE.BufferGeometry;
  private tracerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.6, 1), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  private decals: THREE.Mesh[] = [];
  private decalGeo = new THREE.PlaneGeometry(0.09, 0.09);
  private decalMat: THREE.MeshStandardMaterial;
  private lights: { l: THREE.PointLight; life: number }[] = [];
  private lightIdx = 0;
  private grenades = new Map<number, THREE.Group>();
  private smokes = new Map<number, THREE.Group>();
  private tags = new Map<number, THREE.Group>();
  private flags: { g: THREE.Group; ring: THREE.MeshBasicMaterial; cloth: THREE.MeshStandardMaterial; label: string }[] = [];
  private motes: THREE.Points;

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.tracerGeo = cyl(0.006, 0.006, 1, 5, true);
    this.tracerGeo.rotateX(Math.PI / 2);
    this.decalMat = std(0xffffff, 0.8, 0.2, {
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
      map: canvasTexture(64, (c, s) => {
        const r = rng(4);
        c.clearRect(0, 0, s, s);
        const g = c.createRadialGradient(32, 32, 2, 32, 32, 26);
        g.addColorStop(0, "rgba(5,5,5,1)"); g.addColorStop(0.3, "rgba(15,12,10,0.95)"); g.addColorStop(0.45, "rgba(190,180,165,0.5)"); g.addColorStop(1, "rgba(60,50,40,0)");
        c.fillStyle = g; c.beginPath(); c.arc(32, 32, 26, 0, 7); c.fill();
        c.strokeStyle = "rgba(20,18,16,0.6)";
        for (let i = 0; i < 7; i++) { const a = r() * 7; c.beginPath(); c.moveTo(32, 32); c.lineTo(32 + Math.cos(a) * (12 + r() * 18), 32 + Math.sin(a) * (12 + r() * 18)); c.stroke(); }
      }),
    });
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffa850, 0, 14, 2);
      this.root.add(l);
      this.lights.push({ l, life: 0 });
    }
    const pos = new Float32Array(900 * 3), r = rng(11);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = (r() - 0.5) * 50; pos[i + 1] = r() * 6; pos[i + 2] = (r() - 0.5) * 36; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xfff1d0, size: 0.018, transparent: true, opacity: 0.45, depthWrite: false }));
    this.root.add(this.motes);
  }

  private particle(at: V3, v: THREE.Vector3, color: number, size: number, life: number, opts: { grow?: number; gravity?: number; opacity?: number; additive?: boolean; spark?: boolean } = {}) {
    const mat = new THREE.SpriteMaterial({
      map: opts.spark || opts.additive ? this.dotTex : this.smokeTex[Math.floor(Math.random() * 3)],
      color, transparent: true, depthWrite: false, rotation: Math.random() * 6.28,
      blending: opts.additive || opts.spark ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const s = new THREE.Sprite(mat);
    s.position.set(at.x, at.y, at.z);
    s.scale.setScalar(size);
    this.root.add(s);
    this.particles.push({ s, v, life, max: life, size, grow: opts.grow ?? 0, gravity: opts.gravity ?? 0, opacity: opts.opacity ?? 1 });
    if (this.particles.length > 420) { const p = this.particles.shift()!; p.s.removeFromParent(); p.s.material.dispose(); }
  }

  private n(base: number) { return Math.ceil(base * { low: 0.35, medium: 0.65, high: 1 }[this.quality]); }

  flashLight(at: V3, intensity: number, life = 0.06) {
    const e = this.lights[this.lightIdx++ % this.lights.length];
    e.l.position.set(at.x, at.y, at.z);
    e.l.intensity = intensity;
    e.life = life;
  }

  muzzle(at: V3, silent: boolean) {
    if (!silent) {
      this.particle(at, new THREE.Vector3(), 0xffb060, 0.4, 0.05, { additive: true });
      this.flashLight(at, 12);
    }
    this.particle(at, new THREE.Vector3(0, 0.35, 0), 0x9a9a9a, 0.12, 0.6, { grow: 0.6, opacity: 0.3 });
  }

  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    const len = from.distanceTo(to);
    if (len < 2) return;
    const m = new THREE.Mesh(this.tracerGeo, this.tracerMat);
    const dir = to.clone().sub(from).normalize();
    m.position.copy(from);
    m.lookAt(to);
    m.scale.z = Math.min(3, len * 0.5);
    this.root.add(m);
    this.tracers.push({ m, from: from.clone(), dir, len, d: 1 });
  }

  impact(x: number, y: number, z: number, surface: string, nx: number, ny: number, nz: number) {
    if (surface === "none") return;
    const at = { x: x + nx * 0.02, y: y + ny * 0.02, z: z + nz * 0.02 };
    const spread = () => new THREE.Vector3(nx + (Math.random() - 0.5) * 1.2, ny + Math.random() * 0.8, nz + (Math.random() - 0.5) * 1.2);
    if (surface === "flesh") {
      for (let i = 0; i < this.n(5); i++) this.particle(at, spread().multiplyScalar(0.7), 0x7c0d0d, 0.09, 0.35, { grow: 0.4, gravity: 2, opacity: 0.85 });
      return;
    }
    const colour = surface === "grass" || surface === "dirt" ? 0x6a5a3c : surface === "wood" ? 0x9b7650 : surface === "metal" ? 0x666a70 : 0xb7b2a8;
    for (let i = 0; i < this.n(4); i++) this.particle(at, spread().multiplyScalar(0.6 + Math.random()), colour, 0.08, 0.5 + Math.random() * 0.5, { grow: 0.5, gravity: 0.8, opacity: 0.7 });
    const sparks = surface === "metal" ? 9 : surface === "concrete" || surface === "asphalt" ? 4 : 0;
    for (let i = 0; i < this.n(sparks); i++) this.particle(at, spread().multiplyScalar(2 + Math.random() * 3), 0xffc060, 0.035, 0.18 + Math.random() * 0.2, { gravity: 9, spark: true });
    const d = new THREE.Mesh(this.decalGeo, this.decalMat);
    d.position.set(x + nx * 0.004, y + ny * 0.004, z + nz * 0.004);
    d.lookAt(x + nx, y + ny, z + nz);
    d.rotateZ(Math.random() * 6.28);
    d.receiveShadow = true;
    this.root.add(d);
    this.decals.push(d);
    const max = { low: 30, medium: 80, high: 160 }[this.quality];
    while (this.decals.length > max) this.decals.shift()!.removeFromParent();
  }

  explosion(p: V3) {
    this.flashLight({ x: p.x, y: p.y + 0.5, z: p.z }, 140, 0.18);
    this.particle(p, new THREE.Vector3(), 0xffd9a0, 3.2, 0.14, { additive: true, grow: 12 });
    for (let i = 0; i < this.n(22); i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(5);
      this.particle(p, v, i % 2 ? 0xff7a1e : 0xffb84a, 0.7, 0.25 + Math.random() * 0.25, { additive: true, grow: 2.4 });
    }
    for (let i = 0; i < this.n(18); i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(3);
      this.particle(p, v, 0x3b3733, 0.8, 1.6 + Math.random() * 1.4, { grow: 1.3, opacity: 0.75, gravity: -0.35 });
    }
    for (let i = 0; i < this.n(30); i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random(), Math.random() - 0.5).multiplyScalar(14);
      this.particle(p, v, 0xffa53a, 0.07, 0.4 + Math.random() * 0.6, { gravity: 13, spark: true });
    }
  }

  flashbang(p: V3) {
    this.flashLight(p, 220, 0.2);
    this.particle(p, new THREE.Vector3(), 0xffffff, 4, 0.2, { additive: true, grow: 14 });
  }

  syncGrenades(list: Grenade[], dt: number) {
    const seen = new Set<number>();
    for (const g of list) {
      seen.add(g.id);
      let m = this.grenades.get(g.id);
      if (!m) {
        m = new THREE.Group();
        const body = std(g.kind === "flash" ? 0x9aa0a8 : g.kind === "smoke" ? 0x55605a : 0x3f4a2b, 0.55, 0.5);
        const round = g.kind === "frag" || g.kind === "impact";
        add(m, round ? new THREE.SphereGeometry(0.055, 16, 12) : cyl(0.04, 0.04, 0.12, 16), body);
        add(m, cyl(0.018, 0.022, 0.035, 10), std(0x22252a, 0.4, 0.8), [0, round ? 0.062 : 0.075, 0]);
        add(m, rbox(0.014, 0.08, 0.008, 0.003), std(0xb9bcc0, 0.3, 0.9), [0.035, 0.035, 0], [0, 0, 0.5]);
        this.root.add(m);
        this.grenades.set(g.id, m);
      }
      m.position.set(g.x, g.y + 0.05, g.z);
      m.rotation.x += dt * 9; m.rotation.z += dt * 5;
    }
    for (const [id, m] of this.grenades) if (!seen.has(id)) { m.removeFromParent(); this.grenades.delete(id); }
  }

  syncSmokes(list: Smoke[], now: number, dt: number) {
    const seen = new Set<number>();
    for (const s of list) {
      seen.add(s.id);
      let g = this.smokes.get(s.id);
      if (!g) {
        g = new THREE.Group();
        for (let i = 0; i < 46; i++) {
          const mat = new THREE.SpriteMaterial({ map: this.smokeTex[i % 3], color: 0xa9adb2, transparent: true, opacity: 0, depthWrite: false, rotation: Math.random() * 6 });
          const sp = new THREE.Sprite(mat);
          const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 2;
          sp.position.set(Math.cos(a) * r, Math.random() * 1.8 - 0.7, Math.sin(a) * r);
          sp.scale.setScalar(2 + Math.random());
          g.add(sp);
        }
        g.position.set(s.x, s.y, s.z);
        g.userData.born = now;
        this.root.add(g);
        this.smokes.set(s.id, g);
      }
      const age = now - g.userData.born, left = s.until - now;
      const o = Math.max(0, Math.min(1, age / 1.2, left / 2)) * 0.9;
      g.scale.setScalar(0.4 + Math.min(1, age / 1.5) * 0.6);
      for (const c of g.children as THREE.Sprite[]) { c.material.opacity = o; c.material.rotation += dt * 0.12; }
    }
    for (const [id, g] of this.smokes) if (!seen.has(id)) { (g.children as THREE.Sprite[]).forEach((c) => c.material.dispose()); g.removeFromParent(); this.smokes.delete(id); }
  }

  syncTags(list: Tag[], myTeam: number, t: number) {
    const seen = new Set<number>();
    for (const tag of list) {
      seen.add(tag.id);
      let g = this.tags.get(tag.id);
      if (!g) {
        g = new THREE.Group();
        const col = tag.team === myTeam ? 0x3d9bff : 0xff4a2a;
        const m = std(col, 0.3, 0.8, { emissive: col, emissiveIntensity: 1.4 });
        for (const k of [-1, 1]) {
          add(g, rbox(0.12, 0.22, 0.02, 0.008), m, [k * 0.055, 0, k * 0.02], [0, 0, k * 0.25]);
          add(g, new THREE.TorusGeometry(0.022, 0.005, 6, 14), m, [k * 0.035, 0.13, k * 0.02]);
        }
        this.root.add(g);
        this.tags.set(tag.id, g);
      }
      g.position.set(tag.x, tag.y + 0.55 + Math.sin(t * 3 + tag.id) * 0.07, tag.z);
      g.rotation.y = t * 2;
    }
    for (const [id, g] of this.tags) if (!seen.has(id)) { g.removeFromParent(); this.tags.delete(id); }
  }

  syncFlags(list: Flag[], myTeam: number, t: number) {
    while (this.flags.length < list.length) {
      const f = list[this.flags.length];
      const g = new THREE.Group();
      const cloth = std(0xdddddd, 0.8, 0, { side: THREE.DoubleSide, emissive: 0x333333 });
      const ring = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
      add(g, cyl(0.03, 0.04, 3.4, 10), std(0x8a8f96, 0.35, 0.9), [0, 1.7, 0]);
      const banner = add(g, new THREE.PlaneGeometry(0.9, 0.55, 12, 4), cloth, [0.48, 3.05, 0]);
      banner.name = "banner";
      const r = new THREE.Mesh(new THREE.RingGeometry(2.48, 2.6, 64), ring);
      r.rotation.x = -Math.PI / 2; r.position.y = 0.04;
      g.add(r);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true, map: canvasTexture(128, (c) => {
        c.clearRect(0, 0, 128, 128);
        c.fillStyle = "rgba(0,0,0,0.55)"; c.beginPath(); c.moveTo(64, 6); c.lineTo(122, 64); c.lineTo(64, 122); c.lineTo(6, 64); c.fill();
        c.fillStyle = "#fff"; c.font = "900 62px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(f.name, 64, 68);
      }) }));
      label.scale.setScalar(0.055);
      label.material.sizeAttenuation = false;
      label.position.y = 3.7;
      g.add(label);
      g.position.set(f.x, f.y, f.z);
      this.root.add(g);
      this.flags.push({ g, ring, cloth, label: f.name });
    }
    list.forEach((f, i) => {
      const e = this.flags[i];
      const col = f.owner < 0 ? 0xd8d8d8 : f.owner === myTeam ? 0x2f8cff : 0xff4a2a;
      e.cloth.color.setHex(col); e.cloth.emissive.setHex(col).multiplyScalar(0.3);
      e.ring.color.setHex(f.cap >= 0 ? (f.cap === myTeam ? 0x7cc0ff : 0xff8a6a) : col);
      e.ring.opacity = f.cap >= 0 ? 0.5 + Math.sin(t * 9) * 0.3 : 0.4;
      const banner = e.g.getObjectByName("banner") as THREE.Mesh;
      const p = banner.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * 6 - t * 5) * 0.06 * (p.getX(k) + 0.45));
      p.needsUpdate = true;
    });
  }

  update(dt: number) {
    for (const p of this.particles) {
      p.life -= dt;
      p.v.y -= p.gravity * dt;
      p.v.multiplyScalar(Math.exp(-dt * 2.2));
      p.s.position.addScaledVector(p.v, dt);
      if (p.s.position.y < 0.02 && p.gravity > 0) { p.s.position.y = 0.02; p.v.y *= -0.3; }
      p.size += p.grow * dt;
      p.s.scale.setScalar(p.size);
      p.s.material.opacity = Math.max(0, Math.min(1, (p.life / p.max) * 1.6)) * p.opacity;
      if (p.life <= 0) { p.s.removeFromParent(); p.s.material.dispose(); }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const t of this.tracers) {
      t.d += dt * 260;
      t.m.position.copy(t.from).addScaledVector(t.dir, Math.min(t.d, t.len - t.m.scale.z / 2));
      if (t.d >= t.len) t.m.removeFromParent();
    }
    this.tracers = this.tracers.filter((t) => t.d < t.len);
    for (const e of this.lights) { e.life -= dt; if (e.life <= 0) e.l.intensity *= Math.exp(-dt * 40); }
    this.motes.visible = this.quality !== "low";
    const pos = this.motes.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 0.05;
      if (y < 0) y = 6;
      pos.setXYZ(i, pos.getX(i) + Math.sin(y * 3 + i) * dt * 0.08, y, pos.getZ(i) + dt * 0.04);
    }
    pos.needsUpdate = true;
  }
}
