import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Build, WeaponId } from "../sim/weapons";
import { loadSet } from "./assets";
import { CharacterView } from "./characters";
import { buildGun, disposeGun, type GunModel } from "./guns";
import { probeUniforms } from "./probes";

export type PreviewTarget = { kind: "weapon"; weapon: WeaponId; build: Build } | { kind: "operator"; operator: string; weapon: WeaponId; build: Build };

/** Turntable renderer for the Gunsmith and operator screens. Drag to rotate, scroll to zoom. */
export class Preview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.01, 50);
  private pivot = new THREE.Group();
  private gun: GunModel | null = null;
  private char: CharacterView | null = null;
  private target: PreviewTarget | null = null;
  private angle = -1.4;
  private tilt = 0.05;
  private zoom = 1;
  private drag: [number, number] | null = null;
  private idle = 0;
  private raf = 0;
  private last = performance.now();
  private dead = false;
  private token = 0;
  private ready: Promise<unknown>;
  private radius = 0.5;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    const key = new THREE.DirectionalLight(0xfff0dc, 2.4);
    key.position.set(2, 3, 2.5);
    key.castShadow = true;
    const rim = new THREE.DirectionalLight(0x8fb8ff, 2);
    rim.position.set(-3, 1.5, -2);
    this.scene.add(this.pivot, key, rim);
    canvas.addEventListener("pointerdown", this.down);
    window.addEventListener("pointerup", this.up);
    window.addEventListener("pointermove", this.move);
    canvas.addEventListener("wheel", this.wheel, { passive: false });
    const blank = new THREE.Data3DTexture(new Uint8Array([255]), 1, 1, 1);
    blank.format = THREE.RedFormat;
    blank.needsUpdate = true;
    probeUniforms.uProbes.value = blank;
    this.ready = Promise.all(["gunmetal", "wood", "fabric", "paintmetal"].map(loadSet));
    this.raf = requestAnimationFrame(this.loop);
  }

  private down = (e: PointerEvent) => { this.drag = [e.clientX, e.clientY]; };
  private up = () => { this.drag = null; };
  private move = (e: PointerEvent) => {
    if (!this.drag) return;
    this.angle += (e.clientX - this.drag[0]) * 0.01;
    this.tilt = Math.max(-0.5, Math.min(0.7, this.tilt + (e.clientY - this.drag[1]) * 0.006));
    this.drag = [e.clientX, e.clientY];
    this.idle = 0;
  };
  private wheel = (e: WheelEvent) => { e.preventDefault(); this.zoom = Math.max(0.5, Math.min(1.6, this.zoom * (1 + e.deltaY * 0.001))); };

  async show(t: PreviewTarget) {
    const token = ++this.token;
    await this.ready;
    if (this.dead || token !== this.token) return;
    const switchKind = this.target?.kind !== t.kind;
    this.target = t;
    if (this.gun) { disposeGun(this.gun); this.gun = null; }
    this.char?.dispose();
    this.char = null;
    this.pivot.clear();
    if (switchKind) this.angle = t.kind === "weapon" ? -1.45 : 2.7;
    if (t.kind === "weapon") {
      this.gun = buildGun(t.weapon, t.build);
      if (this.gun.laser) this.gun.laser.scale.z = 0.25;
      const box = new THREE.Box3();
      this.gun.root.traverse((o) => { if (o instanceof THREE.Mesh && o !== this.gun!.laser) box.expandByObject(o); });
      const c = box.getCenter(new THREE.Vector3());
      this.gun.root.position.copy(c).negate();
      this.radius = box.getSize(new THREE.Vector3()).length() / 2;
      this.pivot.add(this.gun.root);
    } else {
      const ch = await CharacterView.create(t.operator);
      if (this.dead || token !== this.token) return ch.dispose();
      this.char = ch;
      // The pivot is untransformed here, so the character's world-space IK stays valid.
      this.pivot.rotation.set(0, 0, 0);
      ch.attachTo(this.pivot);
      this.radius = 1.05;
    }
  }

  private loop = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    if (this.canvas.width !== Math.floor(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.floor(h * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.idle += dt;
    const weaponView = this.target?.kind === "weapon";
    // Weapons sway around the side profile; operators do a slow full turn.
    if (!this.drag && this.idle > 2 && !weaponView) this.angle += dt * 0.25;
    const sway = weaponView && this.idle > 2 ? Math.sin((this.idle - 2) * 0.5) * 0.45 : 0;
    // The pivot stays at the origin so held weapons (placed in world space) line up.
    const weapon = this.target?.kind === "weapon";
    const tan = Math.tan((this.camera.fov * Math.PI) / 360);
    const dist = (this.radius / (tan * (weapon ? Math.max(1, Math.min(2.3, this.camera.aspect * 0.9)) : 1))) * (weapon ? 1.05 : 1.15) * this.zoom;
    if (weapon) {
      this.pivot.rotation.set(0, this.angle + sway, 0);
      this.camera.position.set(0, Math.sin(this.tilt) * dist, Math.cos(this.tilt) * dist);
    } else {
      this.pivot.rotation.set(0, 0, 0);
      this.camera.position.set(Math.sin(this.angle) * dist, Math.sin(this.tilt) * dist + 0.1, Math.cos(this.angle) * dist);
      this.char?.update(dt, { x: 0, y: -0.95, z: 0, yaw: 0, pitch: -0.15, crouch: false, slide: false, sprint: false, ground: true, alive: true, w: this.target!.weapon, build: this.target!.build, reload: 0, shotAt: -9 }, now / 1000);
    }
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    if (this.gun) disposeGun(this.gun);
    this.char?.dispose();
    window.removeEventListener("pointerup", this.up);
    window.removeEventListener("pointermove", this.move);
    this.renderer.dispose();
  }
}
