import * as THREE from "three";
import { OPERATORS } from "../sim/loadout";
import { rng } from "../sim/math";
import { WEAPONS, type Build, type WeaponId } from "../sim/weapons";
import { pbr } from "./assets";
import { add, canvasTexture, cyl, rbox, std } from "./geo";
import { buildGun, disposeGun, type GunModel } from "./guns";

type V = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

function segment(parent: THREE.Object3D, a: V, b: V, r: number, mat: THREE.Material) {
  const va = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(va);
  const m = add(parent, new THREE.CapsuleGeometry(r, d.length(), 4, 10), mat);
  m.position.copy(va).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}
const chain = (p: THREE.Object3D, pts: V[], r: number, mat: THREE.Material) => { for (let i = 0; i < pts.length - 1; i++) segment(p, pts[i], pts[i + 1], r * (1 - i * 0.08), mat); };

function camo(base: number) {
  return canvasTexture(256, (c, s) => {
    const r = rng(base + 5), col = new THREE.Color(base);
    c.fillStyle = "#" + col.getHexString(); c.fillRect(0, 0, s, s);
    for (let i = 0; i < 170; i++) {
      const k = col.clone().offsetHSL((r() - 0.5) * 0.06, (r() - 0.5) * 0.15, (r() - 0.5) * 0.2);
      c.fillStyle = "#" + k.getHexString();
      const x = r() * s, y = r() * s;
      c.beginPath(); c.moveTo(x, y);
      for (let a = 0; a < 6.28; a += 0.8) c.lineTo(x + Math.cos(a) * (8 + r() * 22), y + Math.sin(a) * (5 + r() * 14));
      c.fill();
    }
  });
}

export type ViewState = {
  w: WeaponId; build: Build; ads: number; sprint: boolean; crouch: boolean; slide: boolean; ground: boolean; speed: number;
  reload: number; reloadTotal: number; swap: number; swapTotal: number; lookX: number; lookY: number; operator: string; alive: boolean;
};

export class ViewModel {
  root = new THREE.Group();
  private holder = new THREE.Group();
  gun: GunModel | null = null;
  private key = "";
  private right = new THREE.Group();
  private left = new THREE.Group();
  private arms: { mesh: THREE.Group; hand: THREE.Group; elbow: THREE.Vector3 }[] = [];
  private flash: THREE.Group;
  private flashLight = new THREE.PointLight(0xffc56b, 0, 6, 2);
  private casings: { m: THREE.Mesh; v: THREE.Vector3; r: THREE.Vector3; life: number }[] = [];
  private casingGeo = cyl(0.0048, 0.0048, 0.022, 8);
  private casingMat = std(0xc99a3c, 0.3, 1);
  private shellMat = std(0xa3261e, 0.5, 0.2);
  private kick = 0;
  private kickV = 0;
  private sprintT = 0;
  private bob = 0;
  private sway = new THREE.Vector2();
  private shotAge = 10;
  private inspect = 0;
  private land = 0;
  private wasGround = true;
  private operator = "";
  private sleeve = std(0xffffff, 0.92);
  private glove = std(0x24262a, 0.75, 0.05);
  private pad = std(0x0f1012, 0.55, 0.1);

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
    this.root.add(this.holder);
    this.glove.normalScale.set(1.5, 1.5);
    this.sleeve.normalScale.set(2, 2);

    const flashTex = canvasTexture(128, (c, s) => {
      const r = rng(2);
      c.clearRect(0, 0, s, s);
      c.translate(s / 2, s / 2);
      for (let i = 0; i < 11; i++) {
        c.rotate((Math.PI * 2) / 11);
        const len = 24 + r() * 38;
        const g = c.createLinearGradient(0, 0, len, 0); g.addColorStop(0, "rgba(255,240,190,1)"); g.addColorStop(1, "rgba(255,120,20,0)");
        c.fillStyle = g; c.beginPath(); c.moveTo(0, -7); c.lineTo(len, 0); c.lineTo(0, 7); c.fill();
      }
      const g = c.createRadialGradient(0, 0, 0, 0, 0, 22); g.addColorStop(0, "rgba(255,255,240,1)"); g.addColorStop(1, "rgba(255,170,60,0)");
      c.fillStyle = g; c.fillRect(-22, -22, 44, 44);
    });
    const fm = new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(3, 2.4, 1.8) });
    this.flash = new THREE.Group();
    this.flash.add(new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), fm));
    for (const a of [0, Math.PI / 2]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.07), fm);
      side.rotation.set(a, Math.PI / 2, 0, "ZYX");
      side.position.z = -0.07;
      this.flash.add(side);
    }
    this.flash.visible = false;
    this.holder.add(this.flash, this.flashLight);

    for (const elbow of [new THREE.Vector3(0.27, -0.38, -0.02), new THREE.Vector3(-0.28, -0.4, -0.08)]) {
      const mesh = new THREE.Group();
      add(mesh, cyl(0.056, 0.031, 1, 16), this.sleeve, [0, 0.5, 0]);
      this.root.add(mesh);
      this.arms.push({ mesh, hand: elbow.x > 0 ? this.right : this.left, elbow });
    }
    this.holder.add(this.right, this.left);
  }

  private buildHands(vertical: boolean, pistol: boolean) {
    for (const h of [this.right, this.left]) { h.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); h.clear(); }
    const g = this.glove;
    const wrist = (h: THREE.Group, p: V) => {
      add(h, cyl(0.029, 0.033, 0.035, 14), this.pad, p, [Math.PI / 2 - 0.5, 0, 0]);
    };
    const gripHand = (h: THREE.Group, s: 1 | -1, trigger: boolean) => {
      const m = new THREE.Group();
      h.add(m);
      m.rotation.x = 0.3;
      add(m, rbox(0.032, 0.088, 0.064, 0.015, 3), g, [0.028 * s, -0.004, 0.008]);
      add(m, rbox(0.012, 0.07, 0.03, 0.005), this.pad, [0.043 * s, 0.002, -0.006]);
      for (let i = trigger ? 1 : 0; i < 4; i++) {
        const y = 0.022 - i * 0.022;
        chain(m, [[0.03 * s, y, -0.016], [0.012 * s, y - 0.002, -0.037], [-0.016 * s, y - 0.004, -0.034], [-0.027 * s, y - 0.006, -0.014]], 0.0112, g);
      }
      if (trigger) chain(m, [[0.028 * s, 0.032, -0.012], [0.022 * s, 0.035, -0.045], [0.008 * s, 0.028, -0.064], [-0.004 * s, 0.022, -0.062]], 0.0108, g);
      chain(m, [[0.024 * s, 0.036, 0.026], [-0.004 * s, 0.046, 0.022], [-0.024 * s, 0.038, -0.002], [-0.026 * s, 0.034, -0.026]], 0.0118, g);
      wrist(h, [0.03 * s, -0.038, 0.05]);
    };
    gripHand(this.right, 1, true);
    if (pistol || vertical) gripHand(this.left, -1, false);
    else {
      add(this.left, rbox(0.066, 0.03, 0.09, 0.014, 3), g, [-0.012, -0.026, 0.004]);
      for (let i = 0; i < 4; i++) {
        const z = -0.032 + i * 0.022;
        chain(this.left, [[0.012, -0.03, z], [0.034, -0.014, z], [0.039, 0.012, z - 0.002], [0.032, 0.03, z - 0.004]], 0.011, g);
      }
      chain(this.left, [[-0.036, -0.022, 0.028], [-0.044, 0.0, 0.004], [-0.039, 0.016, -0.022], [-0.033, 0.022, -0.048]], 0.012, g);
      wrist(this.left, [-0.034, -0.044, 0.048]);
    }
  }

  private setGun(w: WeaponId, build: Build) {
    const key = w + JSON.stringify(build);
    if (key === this.key) return;
    this.key = key;
    if (this.gun) disposeGun(this.gun);
    this.gun = buildGun(w, build);
    this.holder.add(this.gun.root);
    this.flash.position.copy(this.gun.muzzle);
    this.flashLight.position.copy(this.gun.muzzle).add(new THREE.Vector3(0, 0.05, -0.1));
    this.buildHands(build.underbarrel === "vgrip", WEAPONS[w].category === "Pistol");
    this.inspect = 0;
  }

  startInspect() { if (this.inspect <= 0) this.inspect = 3.4; }

  shoot(silent: boolean) {
    const s = this.gun;
    if (!s) return;
    const id = this.key;
    this.shotAge = 0;
    this.inspect = 0;
    this.kickV += /longbow|breaker|marshal/.test(id) ? 2.6 : /bulwark|warden/.test(id) ? 1.5 : 1.1;
    this.flash.visible = true;
    this.flash.rotation.z = Math.random() * 6.28;
    const k = (silent ? 0.25 : 1) * (id.includes("flashhider") ? 0.5 : 1) * (0.7 + Math.random() * 0.5);
    this.flash.scale.setScalar(k);
    this.flashLight.intensity = silent ? 0.3 : 2.5;
    if (!/longbow|breaker|marshal/.test(id)) this.eject(false);
  }

  private eject(shell: boolean) {
    if (!this.gun) return;
    const m = new THREE.Mesh(this.casingGeo, shell ? this.shellMat : this.casingMat);
    if (shell) m.scale.set(2, 2.2, 2);
    this.gun.root.localToWorld(m.position.copy(this.gun.eject));
    m.rotation.set(Math.PI / 2, 0, 0);
    this.root.parent!.add(m);
    this.casings.push({ m, v: new THREE.Vector3(0.7 + Math.random() * 0.5, 0.5 + Math.random() * 0.4, 0.15), r: new THREE.Vector3(Math.random() * 14, Math.random() * 14, 0), life: 0.6 });
  }

  /** World-space muzzle position in view space (for tracers). */
  muzzleLocal(out: THREE.Vector3) { return this.gun ? this.gun.root.localToWorld(out.copy(this.gun.muzzle)) : out.set(0, -0.1, -0.5); }

  update(dt: number, s: ViewState) {
    this.setGun(s.w, s.build);
    const gun = this.gun!;
    const wp = WEAPONS[s.w], pistol = wp.category === "Pistol";
    if (s.operator !== this.operator) {
      this.operator = s.operator;
      const op = OPERATORS.find((o) => o.id === s.operator) ?? OPERATORS[0];
      this.glove.normalMap = this.sleeve.normalMap = pbr("fabric").normalMap;
      this.glove.needsUpdate = true;
      this.sleeve.map = camo(op.gear);
      this.sleeve.map.repeat.set(2, 3);
      this.sleeve.needsUpdate = true;
    }
    this.shotAge += dt;
    this.sprintT += ((s.sprint && s.reload <= 0 ? 1 : 0) - this.sprintT) * Math.min(1, dt * 9);
    this.kickV += (-this.kick * 260 - this.kickV * 24) * dt;
    this.kick += this.kickV * dt;
    const a = THREE.MathUtils.smoothstep(s.ads, 0, 1);
    this.bob += dt * s.speed * (s.sprint ? 1.75 : 1.9);
    const bobAmt = (s.ground && !s.slide ? Math.min(1, s.speed / 5) : 0) * (1 - a * 0.88);
    this.sway.x += (THREE.MathUtils.clamp(-s.lookX * 0.5, -0.05, 0.05) - this.sway.x) * Math.min(1, dt * 10);
    this.sway.y += (THREE.MathUtils.clamp(s.lookY * 0.5, -0.05, 0.05) - this.sway.y) * Math.min(1, dt * 10);
    if (s.ground && !this.wasGround) this.land = 1;
    this.wasGround = s.ground;
    this.land = Math.max(0, this.land - dt * 4);

    const hip = new THREE.Vector3(pistol ? 0.11 : 0.125, pistol ? -0.125 : -0.14, pistol ? -0.42 : -0.385);
    const eyeDist = s.build.optic === "acog" ? 0.12 : s.build.optic ? 0.17 : 0.2;
    const adsPos = new THREE.Vector3(0, -gun.sightY, -eyeDist - gun.sightZ - (pistol ? 0.14 : 0));
    const pos = hip.lerp(adsPos, a);
    const rot = new THREE.Euler(0.015 * (1 - a), 0.035 * (1 - a), 0, "YXZ");

    const sp = this.sprintT * (1 - a);
    if (pistol) { pos.y += sp * 0.03; rot.x += sp * 0.75; rot.y += sp * 0.2; }
    else { pos.x -= sp * 0.06; pos.y -= sp * 0.035; rot.y += sp * 0.75; rot.x -= sp * 0.22; rot.z += sp * 0.15; }
    pos.x += Math.cos(this.bob) * 0.009 * bobAmt * (1 + sp * 1.5);
    pos.y += -Math.abs(Math.sin(this.bob)) * 0.01 * bobAmt * (1 + sp) - this.land * Math.sin(this.land * Math.PI) * 0.03;
    const breathe = Math.sin(performance.now() * 0.0015) * 0.0018 * (1 - a * 0.7);
    pos.y += breathe;
    pos.x += this.sway.x * (1 - a * 0.75) * 0.5;
    pos.y += this.sway.y * (1 - a * 0.75) * 0.4;
    rot.y += this.sway.x * (1 - a * 0.7);
    rot.x += this.sway.y * (1 - a * 0.7);
    if (s.crouch && a < 0.5) { pos.y += 0.008; rot.z += 0.05; }
    if (s.slide) { rot.z += 0.35; pos.x -= 0.03; }

    // recoil
    pos.z += this.kick * (0.55 - a * 0.25);
    rot.x += this.kick * (1.5 - a * 1.2);
    rot.z += this.kick * Math.sin(this.bob * 7) * 0.4 * (1 - a);

    // equip
    if (s.swap > 0) { const t = s.swap / s.swapTotal; pos.y -= t * 0.28; rot.x -= t * 0.9; rot.z += t * 0.3; }

    // base hand anchors
    const rp = gun.grip.clone(), lp = gun.fore.clone();
    if (pistol) lp.copy(gun.grip).add(new THREE.Vector3(-0.004, -0.016, -0.008));
    gun.mag.position.set(0, 0, 0); gun.mag.rotation.set(0, 0, 0);
    gun.bolt.position.set(0, 0, 0); gun.bolt.rotation.set(0, 0, 0);
    if (gun.pump) gun.pump.position.z = 0;

    const pulse = (p: number, x0: number, x1: number) => THREE.MathUtils.smoothstep(p, x0, x1);
    if (s.reload > 0) {
      const p = 1 - s.reload / s.reloadTotal;
      const tilt = pulse(p, 0, 0.15) * (1 - pulse(p, 0.85, 1));
      if (wp.action === "pump") {
        rot.z += 0.55 * Math.min(1, tilt + 0.75); rot.x += 0.12; pos.y += 0.01;
        const k = Math.sin(p * Math.PI);
        lp.lerp(new THREE.Vector3(-0.01, -0.06 + k * 0.045, -0.06), 0.9);
      } else {
        rot.z += (pistol ? -0.35 : 0.5) * tilt; rot.x += 0.18 * tilt; rot.y -= 0.1 * tilt; pos.x -= 0.02 * tilt; pos.y += 0.02 * tilt;
        const out = pulse(p, 0.18, 0.36) - pulse(p, 0.44, 0.62);
        const magHand = new THREE.Vector3(pistol ? 0 : -0.01, -0.13, pistol ? 0.075 : s.w === "hornet" ? 0.15 : -0.075);
        const reach = pulse(p, 0.05, 0.2) * (1 - pulse(p, 0.66, 0.74));
        if (s.w === "marshal") {
          const open = pulse(p, 0.1, 0.22) * (1 - pulse(p, 0.75, 0.88));
          gun.mag.position.set(-0.04 * open, -0.008 * open, 0);
          gun.cylinder!.rotation.z = pulse(p, 0.3, 0.7) * 6.28;
          lp.lerp(new THREE.Vector3(-0.07, -0.02, 0.02), open);
          rot.x += 0.35 * pulse(p, 0.22, 0.3) * (1 - pulse(p, 0.4, 0.5));
        } else {
          gun.mag.position.y = -out * 0.34;
          gun.mag.rotation.x = out * 0.35;
          lp.lerp(magHand, reach);
          lp.y -= out * 0.3;
        }
        // rack the charging handle / slide
        const rack = pulse(p, 0.76, 0.84) - pulse(p, 0.86, 0.9);
        if (p > 0.7 && s.w !== "marshal") {
          const toBolt = pulse(p, 0.7, 0.78) * (1 - pulse(p, 0.9, 1));
          lp.lerp(new THREE.Vector3(-0.02, s.w === "talon" ? 0.05 : 0.075, s.w === "talon" ? 0.04 : s.w === "hornet" ? -0.12 : 0.08), toBolt);
          gun.bolt.position.z = rack * gun.boltTravel;
        }
      }
    }

    // cycle after each shot
    const cycle = 60 / wp.stats.rpm;
    if (wp.action === "auto" || wp.action === "semi") {
      if (this.shotAge < 0.07) gun.bolt.position.z = Math.sin((this.shotAge / 0.07) * Math.PI) * gun.boltTravel * 0.7;
      if (gun.cylinder && this.shotAge < 0.15) gun.cylinder.rotation.z = (this.shotAge / 0.15) * 1.047;
    } else if (this.shotAge < cycle && s.reload <= 0) {
      const t = this.shotAge / cycle;
      const back = pulse(t, 0.3, 0.52) - pulse(t, 0.58, 0.8);
      if (wp.action === "pump") {
        gun.pump!.position.z = back * gun.boltTravel;
        lp.z += back * gun.boltTravel;
        rot.x += back * 0.05;
      } else {
        const reach = pulse(t, 0.12, 0.28) * (1 - pulse(t, 0.82, 0.97));
        gun.bolt.position.z = back * gun.boltTravel;
        rp.lerp(new THREE.Vector3(0.055, 0.04, 0.1 + back * gun.boltTravel), reach);
        rot.z += reach * 0.22 * (1 - a);
      }
      const ejectAt = wp.action === "pump" ? 0.48 : 0.5;
      if (this.shotAge - dt < cycle * ejectAt && this.shotAge >= cycle * ejectAt) this.eject(wp.action === "pump");
    }

    // inspect
    if (this.inspect > 0) {
      this.inspect -= dt;
      if (s.ads > 0.1 || s.reload > 0 || s.sprint || s.swap > 0) this.inspect = 0;
      const p = 1 - this.inspect / 3.4;
      const l = pulse(p, 0, 0.18) - pulse(p, 0.4, 0.6), r = pulse(p, 0.45, 0.65) - pulse(p, 0.82, 1);
      rot.y += l * 1.0 - r * 0.45; rot.z += l * 0.25 - r * 1.1; rot.x += l * 0.1 + r * 0.25;
      pos.x -= l * 0.05 + r * 0.04; pos.y += (l + r) * 0.02;
      lp.y -= r * 0.15;
    }

    this.holder.position.copy(pos);
    this.holder.rotation.copy(rot);
    this.right.position.copy(rp);
    this.left.position.copy(lp);
    this.holder.updateMatrix();
    for (const arm of this.arms) {
      const wrist = new THREE.Vector3((arm.elbow.x > 0 ? 0.03 : -0.034), -0.042, 0.055).add(arm.hand.position).applyMatrix4(this.holder.matrix);
      const d = arm.elbow.clone().sub(wrist);
      arm.mesh.position.copy(wrist);
      arm.mesh.scale.y = d.length();
      arm.mesh.quaternion.setFromUnitVectors(UP, d.normalize());
    }

    if (this.shotAge > 0.045) this.flash.visible = false;
    this.flashLight.intensity *= Math.exp(-dt * 30);
    for (const c of this.casings) {
      c.life -= dt;
      c.v.y -= 4.5 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += c.r.x * dt; c.m.rotation.z += c.r.y * dt;
      if (c.life <= 0) c.m.removeFromParent();
    }
    this.casings = this.casings.filter((c) => c.life > 0);
    this.root.visible = s.alive && !(gun.scoped && s.ads > 0.92);
  }

  dispose() {
    this.casings.forEach((c) => c.m.removeFromParent());
    if (this.gun) disposeGun(this.gun);
    this.root.removeFromParent();
  }
}
