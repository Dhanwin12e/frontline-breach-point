import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { OPERATORS } from "../sim/loadout";
import type { Build, WeaponId } from "../sim/weapons";
import { loadGLTF, pbr } from "./assets";
import { add, cyl, rbox, std } from "./geo";
import { buildGun, disposeGun, type GunModel } from "./guns";
import { patchProbes } from "./probes";

const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), Q3 = new THREE.Quaternion();
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), vd = new THREE.Vector3();

/** Rotates a bone (in world space) so the direction `from` becomes `to`. */
function aim(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  Q.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(Q2);
  bone.parent!.getWorldQuaternion(Q3).invert();
  bone.quaternion.copy(Q3.multiply(Q.multiply(Q2)));
  bone.updateMatrixWorld(true);
}

/** Analytic two-bone IK with a pole direction for the middle joint. */
function solveIK(upper: THREE.Object3D, lower: THREE.Object3D, end: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3) {
  const a = upper.getWorldPosition(new THREE.Vector3()), b = lower.getWorldPosition(new THREE.Vector3()), c = end.getWorldPosition(new THREE.Vector3());
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
  const dir = target.clone().sub(a);
  const d = THREE.MathUtils.clamp(dir.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005);
  dir.normalize();
  const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  const p = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = a.clone().addScaledVector(dir, l1 * cos).addScaledVector(p, l1 * sin);
  aim(upper, va.copy(b).sub(a), vb.copy(elbow).sub(a));
  lower.getWorldPosition(vc); end.getWorldPosition(vd);
  aim(lower, vd.sub(vc), vb.copy(target).sub(vc));
}

export type CharState = {
  x: number; y: number; z: number; yaw: number; pitch: number; crouch: boolean; slide: boolean; sprint: boolean;
  ground: boolean; alive: boolean; w: WeaponId; build: Build; reload: number; shotAt: number;
};

const BONES = ["Hips", "Spine", "Spine1", "Spine2", "Head", "LeftArm", "LeftForeArm", "LeftHand", "RightArm", "RightForeArm", "RightHand",
  "LeftUpLeg", "LeftLeg", "LeftFoot", "RightUpLeg", "RightLeg", "RightFoot", "LeftHandMiddle1", "RightHandMiddle1"] as const;

export class CharacterView {
  root = new THREE.Group();
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions: Record<"Idle" | "Walk" | "Run", THREE.AnimationAction>;
  private bones = {} as Record<(typeof BONES)[number], THREE.Object3D>;
  private gun: GunModel | null = null;
  private gunKey = "";
  private crouchT = 0;
  private deadT = 0;
  private last = new THREE.Vector3();
  private speed = 0;
  private band: THREE.MeshStandardMaterial;
  private muzzleLight = 0;

  static async create(operator: string) {
    const g = await loadGLTF("/assets/soldier.glb");
    return new CharacterView(g.scene, g.animations, operator);
  }

  private constructor(source: THREE.Object3D, clips: THREE.AnimationClip[], operator: string) {
    const op = OPERATORS.find((o) => o.id === operator) ?? OPERATORS[0];
    this.model = clone(source);
    this.root.add(this.model);
    this.root.rotation.order = "YXZ";
    this.model.traverse((o) => {
      for (const n of BONES) if (o.name === "mixamorig" + n) this.bones[n] = o;
      if (o instanceof THREE.SkinnedMesh) {
        const m = (o.material as THREE.MeshStandardMaterial).clone();
        if (m.name === "VanguardBodyMat") { m.color.setHex(op.tint); m.roughness = Math.max(m.roughness, 0.7); m.envMapIntensity = 1.1; }
        o.material = m;
        patchProbes(m);
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
      }
    });
    this.root.updateMatrixWorld(true);
    const fab = pbr("fabric");
    const gear = std(op.gear, 0.92, 0, { normalMap: fab.normalMap, normalScale: new THREE.Vector2(2, 2) });
    const dark = std(op.accent, 0.75, 0.1, { normalMap: fab.normalMap });
    const lens = std(0x0d1620, 0.08, 0.8);
    this.band = std(0x2f8cff, 0.6, 0, { emissive: 0x2f8cff, emissiveIntensity: 0.6 });
    [gear, dark, lens].forEach(patchProbes);
    const attach = (bone: THREE.Object3D, dx: number, dy: number, dz: number, build: (g: THREE.Group) => void) => {
      const g = new THREE.Group();
      build(g);
      bone.getWorldPosition(g.position).add(new THREE.Vector3(dx, dy, dz));
      this.root.add(g);
      g.updateMatrixWorld(true);
      bone.attach(g);
    };
    const b = this.bones;
    attach(b.Spine2, 0, -0.04, 0.17, (g) => { // backpack
      add(g, rbox(0.3, 0.38, 0.15, 0.05, 3), gear);
      add(g, rbox(0.24, 0.16, 0.07, 0.03), dark, [0, -0.08, 0.09]);
      add(g, rbox(0.27, 0.07, 0.17, 0.03), dark, [0, 0.21, 0]);
      for (const x of [-0.17, 0.17]) add(g, rbox(0.06, 0.2, 0.1, 0.025), dark, [x, -0.08, 0]);
      add(g, cyl(0.004, 0.004, 0.28, 6), dark, [0.12, 0.33, 0.03]);
    });
    attach(b.Spine1, 0, -0.01, -0.13, (g) => { // plate carrier pouches
      add(g, rbox(0.3, 0.2, 0.05, 0.022), gear, [0, 0.07, 0]);
      for (const x of [-0.095, 0, 0.095]) { add(g, rbox(0.075, 0.13, 0.055, 0.016), dark, [x, -0.04, -0.025]); add(g, rbox(0.08, 0.035, 0.062, 0.012), gear, [x, 0.025, -0.027]); }
      add(g, rbox(0.06, 0.1, 0.04, 0.012), dark, [-0.11, 0.13, -0.025]);
    });
    attach(b.Head, 0, 0.09, 0, (g) => { // headset and goggles
      for (const x of [-0.105, 0.105]) add(g, cyl(0.045, 0.045, 0.035, 14), dark, [x, -0.02, 0], [0, 0, Math.PI / 2]);
      add(g, rbox(0.17, 0.045, 0.035, 0.016), dark, [0, 0.075, -0.115]);
      add(g, rbox(0.15, 0.03, 0.01, 0.005), lens, [0, 0.076, -0.134]);
      if (op.id === "nightowl") for (const x of [-0.035, 0.035]) add(g, cyl(0.022, 0.022, 0.07, 12), dark, [x, 0.13, -0.12], [Math.PI / 2, 0, 0]);
    });
    for (const leg of [b.LeftLeg, b.RightLeg]) attach(leg, 0, 0, -0.065, (g) => add(g, rbox(0.11, 0.13, 0.05, 0.025), dark));
    attach(b.LeftArm, -0.1, 0, 0, (g) => add(g, cyl(0.07, 0.068, 0.05, 16, true), this.band, [0, 0, 0], [0, 0, Math.PI / 2]));

    this.mixer = new THREE.AnimationMixer(this.model);
    const act = (n: string) => { const a = this.mixer.clipAction(clips.find((c) => c.name === n)!); a.play(); a.setEffectiveWeight(n === "Idle" ? 1 : 0); return a; };
    this.actions = { Idle: act("Idle"), Walk: act("Walk"), Run: act("Run") };
    this.mixer.update(Math.random() * 2);
  }

  setFriendly(friend: boolean) {
    this.band.color.setHex(friend ? 0x2f8cff : 0xff4a2a);
    this.band.emissive.setHex(friend ? 0x2f8cff : 0xff4a2a);
  }

  muzzleWorld(out: THREE.Vector3) {
    if (!this.gun) return out.copy(this.root.position).setY(this.root.position.y + 1.4);
    return this.gun.root.localToWorld(out.copy(this.gun.muzzle));
  }

  private setGun(w: WeaponId, build: Build) {
    const key = w + JSON.stringify(build);
    if (key === this.gunKey) return;
    this.gunKey = key;
    if (this.gun) disposeGun(this.gun);
    this.gun = buildGun(w, build);
    if (this.gun.laser) this.gun.laser.scale.z = 1.5;
    this.root.parent?.add(this.gun.root);
  }

  attachTo(scene: THREE.Object3D) {
    scene.add(this.root);
    if (this.gun) scene.add(this.gun.root);
  }

  update(dt: number, s: CharState, now: number) {
    this.setGun(s.w, s.build);
    const gun = this.gun!;
    if (!gun.root.parent) this.root.parent?.add(gun.root);

    const moved = Math.hypot(s.x - this.last.x, s.z - this.last.z);
    const inst = dt > 0 && moved < 2 ? moved / dt : 0;
    this.speed += (inst - this.speed) * Math.min(1, dt * 10);
    // animation direction: play backwards when retreating
    const fwd = -Math.sin(s.yaw) * (s.x - this.last.x) - Math.cos(s.yaw) * (s.z - this.last.z);
    const reverse = fwd < -0.004 ? -1 : 1;
    this.last.set(s.x, s.y, s.z);
    this.root.position.set(s.x, s.y, s.z);

    if (!s.alive) {
      this.deadT = Math.min(1, this.deadT + dt * 1.9);
      const e = this.deadT * this.deadT;
      this.root.rotation.set(e * 1.5, s.yaw, e * 0.12);
      this.root.position.y = s.y + e * 0.13;
      this.mixer.update(dt * (1 - this.deadT));
      gun.root.position.y = Math.max(s.y + 0.06, gun.root.position.y - dt * 3);
      gun.root.rotation.z = THREE.MathUtils.lerp(gun.root.rotation.z, 1.5, Math.min(1, dt * 6));
      return;
    }
    this.deadT = 0;
    this.root.rotation.set(s.slide ? 0.42 : 0, s.yaw, 0);

    const sp = this.speed;
    const run = THREE.MathUtils.clamp((sp - 2.8) / 2.2, 0, 1), walk = THREE.MathUtils.clamp(sp / 1.6, 0, 1) * (1 - run);
    const still = s.slide || !s.ground;
    this.actions.Idle.setEffectiveWeight(still ? 1 : Math.max(0, 1 - walk - run));
    this.actions.Walk.setEffectiveWeight(still ? 0 : walk);
    this.actions.Run.setEffectiveWeight(still ? 0 : run);
    this.actions.Walk.timeScale = reverse * THREE.MathUtils.clamp(sp / 1.7, 0.7, 1.8);
    this.actions.Run.timeScale = reverse * THREE.MathUtils.clamp(sp / 4.6, 0.8, 1.45);
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);

    const b = this.bones;
    const q = this.root.quaternion;
    const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw);
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw);

    const target = s.crouch || s.slide ? 1 : s.ground ? 0 : 0.45;
    this.crouchT += (target - this.crouchT) * Math.min(1, dt * 12);
    if (this.crouchT > 0.02) {
      const feet = [b.LeftFoot, b.RightFoot].map((f) => ({ bone: f, p: f.getWorldPosition(new THREE.Vector3()), q: f.getWorldQuaternion(new THREE.Quaternion()) }));
      const hips = b.Hips.getWorldPosition(new THREE.Vector3());
      hips.y -= this.crouchT * 0.46;
      hips.addScaledVector(forward, -this.crouchT * 0.06);
      b.Hips.position.copy(b.Hips.parent!.worldToLocal(hips));
      b.Hips.updateMatrixWorld(true);
      const legs = [[b.LeftUpLeg, b.LeftLeg], [b.RightUpLeg, b.RightLeg]] as const;
      feet.forEach((f, i) => {
        if (i === 1) f.p.addScaledVector(forward, -this.crouchT * 0.22);
        if (!s.ground) f.p.y += 0.2;
        solveIK(legs[i][0], legs[i][1], f.bone, f.p, forward);
        f.bone.parent!.getWorldQuaternion(Q).invert();
        f.bone.quaternion.copy(Q.multiply(f.q));
        f.bone.updateMatrixWorld(true);
      });
    }

    // lean the torso with the aim pitch
    const pitch = s.pitch;
    for (const [bone, k] of [[b.Spine1, 0.25], [b.Spine2, 0.3], [b.Head, 0.25]] as const) {
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      const bent = dir.clone().applyAxisAngle(right, pitch * k + (bone === b.Spine1 ? -0.07 : 0));
      aim(bone, dir, bent);
    }

    // weapon held at the chest, aligned with the view direction
    const chest = b.Spine2.getWorldPosition(new THREE.Vector3());
    const pistol = s.w === "talon" || s.w === "marshal";
    const recoil = Math.max(0, 1 - (now - s.shotAt) / 0.1) * 0.03;
    this.muzzleLight = recoil;
    const gunYaw = s.yaw + (s.sprint ? 0.75 : 0), gunPitch = s.sprint ? -0.45 : pitch - (s.reload > 0 ? 0.45 : 0);
    gun.root.rotation.set(gunPitch, gunYaw, s.reload > 0 ? 0.35 : 0, "YXZ");
    const offset = new THREE.Vector3(pistol ? 0.06 : 0.12, pistol ? 0.08 : 0.0, -(pistol ? 0.44 : 0.22) + recoil).applyEuler(new THREE.Euler(pitch * 0.9, s.yaw, 0, "YXZ"));
    gun.root.position.copy(chest).add(offset);
    gun.root.updateMatrixWorld(true);

    const grip = gun.root.localToWorld(gun.grip.clone());
    const fore = gun.root.localToWorld(pistol ? gun.grip.clone().add(new THREE.Vector3(-0.025, -0.015, -0.015)) : gun.fore.clone());
    if (s.reload > 0) {
      const k = Math.sin(now * 7);
      fore.addScaledVector(forward, -0.14 + k * 0.05);
      fore.y -= 0.16 + k * 0.08;
    }
    const down = new THREE.Vector3(0, -1, 0);
    const gunFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(gun.root.quaternion);
    // wrists sit behind the grip points
    const wristR = grip.clone().addScaledVector(gunFwd, -0.06).addScaledVector(right, 0.025);
    const wristL = fore.clone().addScaledVector(gunFwd, -0.05).addScaledVector(right, -0.045);
    solveIK(b.RightArm, b.RightForeArm, b.RightHand, wristR, right.clone().add(down).addScaledVector(forward, -0.4));
    solveIK(b.LeftArm, b.LeftForeArm, b.LeftHand, wristL, right.clone().negate().add(down.clone().multiplyScalar(1.3)));
    for (const [hand, mid, dir] of [
      [b.RightHand, b.RightHandMiddle1, gunFwd.clone().addScaledVector(down, 0.25).addScaledVector(right, -0.2)],
      [b.LeftHand, b.LeftHandMiddle1, gunFwd.clone().multiplyScalar(0.5).add(right)],
    ] as const) {
      if (!mid) continue;
      aim(hand, mid.getWorldPosition(va).sub(hand.getWorldPosition(vb)), dir);
    }
  }

  dispose() {
    if (this.gun) disposeGun(this.gun);
    this.root.removeFromParent();
    this.mixer.stopAllAction();
  }
}
