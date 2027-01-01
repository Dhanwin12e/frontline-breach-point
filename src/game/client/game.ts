import * as THREE from "three";
import type { Loadout } from "../sim/loadout";
import { MODES, type GameEvent, type PlayerSnap, type Snapshot } from "../sim/match";
import { clamp, dirFrom, yawTo, pitchTo } from "../sim/math";
import { WEAPONS } from "../sim/weapons";
import { BTN, eyeHeight } from "../sim/world";
import { ALL_SETS, loadGLTF, loadSet, loadSky, setTextureQuality } from "./assets";
import { audio } from "./audio";
import { CharacterView } from "./characters";
import { Effects } from "./effects";
import { Input } from "./input";
import { bakeProbes, type ProbeVolume } from "./probes";
import { Engine } from "./renderer";
import { buildScenery } from "./scenery";
import type { Session } from "./session";
import type { Settings } from "./settings";
import { ViewModel } from "./viewmodel";

export type FeedItem = { id: number; killer: string; victim: string; weapon: string; head: boolean; killerSide: number; victimSide: number; t: number };
export type Row = { id: number; name: string; side: number; kills: number; deaths: number; score: number; bot: boolean; me: boolean };
export type Hud = {
  phase: Snapshot["phase"]; countdown: number; timeLeft: number; mode: string; modeName: string; limit: number;
  myScore: number; enemyScore: number; hp: number; alive: boolean; respawn: number; killedBy: string;
  weapon: string; ammo: number; mag: number; reserve: number; other: string; lethals: number; tacticals: number; lethal: string; tactical: string;
  reloading: boolean; crosshairGap: number; showCrosshair: boolean; scoped: boolean;
  hit: { t: number; head: boolean; kill: boolean }; damage: { angle: number; a: number }[]; hurt: number; flash: number;
  feed: FeedItem[]; popups: { id: number; text: string; sub: string; t: number }[]; banner: { text: string; good: boolean; t: number } | null;
  flags: { name: string; owner: number; cap: number; progress: number }[]; capturing: string;
  tags: { x: number; y: number; name: string; friend: boolean }[];
  rows: Row[]; scoreboard: boolean; fps: number; now: number; winner: "win" | "loss" | "draw" | null; locked: boolean; online: boolean; error: string | null;
};

export type GameOptions = {
  canvas: HTMLCanvasElement; settings: Settings; session: Session;
  onHud: (h: Hud) => void; onPause: () => void; onOver: (h: Hud) => void; onProgress: (f: number, label: string) => void;
};

export class Game {
  engine: Engine;
  input: Input;
  private effects: Effects;
  private view: ViewModel;
  private probes!: ProbeVolume;
  private chars = new Map<number, { view: CharacterView | null; op: string }>();
  private raf = 0;
  private lastT = 0;
  private yaw = 0;
  private pitch = 0;
  private recoil = { p: 0, y: 0 };
  private camY = 0;
  private time = 0;
  private hudT = 0;
  private frames = 0;
  private fpsT = 0;
  private fps = 0;
  private settings: Settings;
  paused = false;
  private disposed = false;
  private over = false;
  private feed: FeedItem[] = [];
  private popups: Hud["popups"] = [];
  private banner: Hud["banner"] = null;
  private hit = { t: -9, head: false, kill: false };
  private damage: { from: [number, number]; t: number }[] = [];
  private killedBy = "";
  private killerId = 0;
  private hurt = 0;
  private scoreboard = false;
  private stepAcc = new Map<number, { d: number; x: number; z: number }>();
  private lastCountdown = 99;
  private nextId = 1;
  private minimap: HTMLCanvasElement | null = null;
  private snap!: Snapshot;
  private prevSwap = 0;

  constructor(private o: GameOptions) {
    this.settings = o.settings;
    this.engine = new Engine(o.canvas);
    this.input = new Input(o.canvas);
    this.effects = new Effects(this.engine.scene);
    this.view = new ViewModel(this.engine.viewScene);
  }

  get session() { return this.o.session; }

  async load() {
    const { session, onProgress } = this.o;
    const map = session.match.map;
    setTextureQuality(this.settings.textures);
    onProgress(0.05, "Loading PBR materials");
    let n = 0;
    await Promise.all(ALL_SETS.map(async (s) => { await loadSet(s); onProgress(0.05 + (++n / ALL_SETS.length) * 0.25, "Loading PBR materials"); }));
    const [sky] = await Promise.all([loadSky(map.sky), loadGLTF("/assets/soldier.glb")]);
    this.probes = await bakeProbes(session.match.world, (f) => onProgress(0.32 + f * 0.33, "Baking ambient light"));
    const scenery = await buildScenery(map, session.match.world, (f) => onProgress(0.65 + f * 0.25, "Building " + map.name));
    if (this.disposed) return;
    this.engine.scene.add(scenery);
    this.engine.setEnvironment(map, sky);
    this.effects.quality = this.settings.effects;
    onProgress(0.92, "Deploying operators");
    const snap = session.snapshot();
    await Promise.all(snap.players.filter((p) => p.id !== session.myId).map((p) => this.ensureChar(p)));
    if (this.disposed) return;
    this.engine.apply(this.settings);
    const me = session.me();
    this.yaw = me.yaw;
    this.camY = me.body.y + 1.62;
    onProgress(0.97, "Compiling shaders");
    await this.engine.renderer.compileAsync(this.engine.scene, this.engine.camera).catch(() => {});
    audio.startAmbience(map.id);
    audio.music(false);
    window.addEventListener("resize", this.onResize);
    document.addEventListener("pointerlockchange", this.onLock);
    onProgress(1, "Ready");
    this.lastT = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private onResize = () => this.engine.resize();
  private onLock = () => { if (!this.input.active && !this.over && !this.paused && !this.input.usingPad) this.o.onPause(); };

  applySettings(s: Settings) {
    this.settings = s;
    this.effects.quality = s.effects;
    this.engine.apply(s);
    audio.setVolumes(s);
  }

  setLoadout(l: Loadout) { this.session.setLoadout(l); }

  private async ensureChar(p: PlayerSnap) {
    let e = this.chars.get(p.id);
    if (e && e.op === p.op) return;
    e?.view?.dispose();
    e = { view: null, op: p.op };
    this.chars.set(p.id, e);
    const view = await CharacterView.create(p.op);
    if (this.disposed || this.chars.get(p.id) !== e) return view.dispose();
    e.view = view;
    view.attachTo(this.engine.scene);
  }

  private loop = (t: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const limit = this.settings.fpsLimit;
    if (limit && t - this.lastT < 1000 / limit - 1.5) return;
    const dt = Math.min(0.05, (t - this.lastT) / 1000);
    this.lastT = t;
    this.frames++;
    if (t - this.fpsT > 500) { this.fps = Math.round((this.frames * 1000) / (t - this.fpsT)); this.frames = 0; this.fpsT = t; }
    this.frame(Math.max(0.001, dt));
  };

  private side(team: number, id: number) {
    const me = this.session.me();
    return this.session.match.teams ? (team === me.team ? 0 : 1) : id === me.id ? 0 : 1;
  }

  private frame(dt: number) {
    const s = this.settings, session = this.session;
    const inp = this.input.poll(dt, s.sensitivity, s.padSensitivity, s.invertY);
    if (inp.pause && !this.over) this.o.onPause();
    const halted = this.paused && !session.online;
    const me = session.me();
    const stats = me.stats[me.cur];
    const ads = me.ads;

    if (!halted) {
      this.time += dt;
      const zoomScale = 1 / (1 + (stats.zoom - 1) * ads);
      const adsK = 1 - (1 - s.adsSensitivity) * ads;
      if (!this.paused && me.alive) {
        this.yaw -= inp.lookX * zoomScale * adsK;
        this.pitch = clamp(this.pitch - inp.lookY * zoomScale * adsK, -1.45, 1.45);
        // light aim assist for controllers only
        if (this.input.usingPad && this.snap) {
          for (const p of this.snap.players) {
            if (!p.alive || p.id === me.id || this.side(p.team, p.id) === 0) continue;
            const eye = { x: me.body.x, y: me.body.y + eyeHeight(me.body), z: me.body.z }, chest = { x: p.x, y: p.y + 1.2, z: p.z };
            const dy = Math.atan2(Math.sin(yawTo(eye, chest) - this.yaw), Math.cos(yawTo(eye, chest) - this.yaw)), dp = pitchTo(eye, chest) - this.pitch;
            if (Math.abs(dy) < 0.08 && Math.abs(dp) < 0.08 && session.match.world.visible(eye, chest)) { this.yaw += dy * dt * 2.2; this.pitch += dp * dt * 2.2; break; }
          }
        }
        // recoil recovery
        const rk = Math.min(1, dt * 7);
        this.pitch -= this.recoil.p * rk; this.yaw -= this.recoil.y * rk;
        this.recoil.p *= 1 - rk; this.recoil.y *= 1 - rk;
      }
      if (inp.inspect && !this.paused) this.view.startInspect();
      const live = !this.paused;
      const prevAmmo = me.ammo[me.cur], prevReload = me.reload;
      const events = session.tick({ dt, mx: live ? inp.mx : 0, mz: live ? inp.mz : 0, yaw: this.yaw, pitch: this.pitch, b: live ? inp.buttons : 0 });
      if (live && me.alive && inp.buttons & BTN.FIRE && prevAmmo === 0 && me.ammo[me.cur] === 0 && prevReload <= 0 && me.reload <= 0 && me.reserve[me.cur] === 0 && me.cooldown <= 0) { audio.dry(); me.cooldown = 0.3; }
      for (const e of events) this.handle(e);
      if (me.swap > this.prevSwap + 0.1) audio.swap();
      this.prevSwap = me.swap;
    }

    const snap = (this.snap = session.snapshot());
    const body = me.body;
    this.scoreboard = inp.scoreboard;
    if (snap.phase === "countdown") {
      const c = Math.ceil(snap.countdown);
      if (c !== this.lastCountdown && c <= 3 && c > 0) audio.beep(false);
      this.lastCountdown = c;
    } else if (this.lastCountdown <= 3) { audio.beep(true); this.lastCountdown = 99; }

    // camera
    const cam = this.engine.camera;
    const eyeY = body.y + (body.slide > 0 ? 0.8 : eyeHeight(body));
    this.camY += (eyeY - this.camY) * Math.min(1, dt * 16);
    if (Math.abs(this.camY - eyeY) > 1.5) this.camY = eyeY;
    const speed = Math.hypot(body.vx, body.vz);
    const bob = body.onGround && body.slide <= 0 && me.alive ? Math.sin(this.time * (body.sprint ? 13 : 10)) * Math.min(1, speed / 5) * 0.022 * (1 - me.ads * 0.8) : 0;
    if (me.alive) {
      cam.position.set(body.x, this.camY + bob, body.z);
      cam.rotation.set(this.pitch, this.yaw, body.slide > 0 ? 0.05 : 0, "YXZ");
    } else {
      const killer = snap.players.find((p) => p.id === this.killerId);
      const back = dirFrom(this.yaw, 0);
      const want = new THREE.Vector3(body.x, body.y + 2.3, body.z);
      const hit = session.match.world.raycast({ x: body.x, y: body.y + 1.5, z: body.z }, { x: -back.x * 0.86, y: 0.5, z: -back.z * 0.86 }, 2.4);
      const d = hit ? hit.t - 0.2 : 2.2;
      want.set(body.x - back.x * d * 0.86, body.y + 1.5 + d * 0.5, body.z - back.z * d * 0.86);
      cam.position.lerp(want, Math.min(1, dt * 3));
      const look = killer && killer.id !== me.id ? new THREE.Vector3(killer.x, killer.y + 1.2, killer.z) : new THREE.Vector3(body.x, body.y + 0.5, body.z);
      const m = new THREE.Matrix4().lookAt(cam.position, look, cam.up);
      cam.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(m), Math.min(1, dt * 4));
    }
    const aspectFov = s.fov;
    const zoomed = (2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(aspectFov) / 2) / (1 + (me.stats[me.cur].zoom - 1) * me.ads)) * 180) / Math.PI;
    const fov = zoomed + (body.sprint ? 5 : 0) + (body.slide > 0 ? 7 : 0);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * (me.ads > 0 ? 25 : 8));
    cam.updateProjectionMatrix();
    audio.listener(cam.position, this.yaw, this.pitch);

    // own weapon
    const wp = me.weapons[me.cur];
    this.view.update(dt, {
      w: wp, build: me.builds[me.cur], ads: me.ads, sprint: body.sprint, crouch: body.crouch, slide: body.slide > 0, ground: body.onGround, speed,
      reload: Math.max(0, me.reload), reloadTotal: me.stats[me.cur].reload * (me.loadout.perk === "quickhands" ? 0.75 : 1),
      swap: me.swap, swapTotal: me.stats[me.cur].swap, lookX: inp.lookX, lookY: inp.lookY, operator: me.loadout.operator, alive: me.alive && snap.phase !== "over",
    });
    const probe = this.probes.sample(body.x, body.y + 1.4, body.z);
    const sunDir = this.engine.sun.position.clone().normalize();
    const shaded = !!session.match.world.raycast({ x: body.x, y: body.y + 1.5, z: body.z }, sunDir, 40);
    const vs = this.engine.viewSun;
    vs.intensity += ((shaded ? 0.15 : this.engine.sun.intensity * 0.6) - vs.intensity) * Math.min(1, dt * 6);
    vs.position.copy(sunDir).applyQuaternion(cam.quaternion.clone().invert());
    this.engine.viewScene.environmentIntensity = 0.25 + probe * 0.75;
    this.engine.viewScene.environmentRotation.y = -this.yaw;
    if (this.view.gun?.laser) {
      const d = dirFrom(this.yaw, this.pitch);
      const h = session.match.world.raycast({ x: body.x, y: body.y + eyeHeight(body), z: body.z }, d, 20);
      this.view.gun.laser.scale.z = h ? Math.max(0.3, h.t) : 20;
    }

    // other players
    const seen = new Set<number>();
    for (const p of snap.players) {
      if (p.id === session.myId) continue;
      seen.add(p.id);
      void this.ensureChar(p);
      const c = this.chars.get(p.id)?.view;
      if (!c) continue;
      c.setFriendly(this.side(p.team, p.id) === 0);
      if (!halted) c.update(dt, { ...p }, snap.t);
      this.footsteps(p.id, p.x, p.y, p.z, p.alive && p.ground && !p.crouch, true);
    }
    for (const [id, c] of this.chars) if (!seen.has(id)) { c.view?.dispose(); this.chars.delete(id); }
    this.footsteps(session.myId, body.x, body.y, body.z, me.alive && body.onGround && body.slide <= 0, false, body.crouch ? 0.35 : 1);

    if (!halted) {
      this.effects.syncGrenades(snap.grenades, dt);
      this.effects.syncSmokes(snap.smokes, snap.t, dt);
      this.effects.syncTags(snap.tags, me.team, this.time);
      this.effects.syncFlags(snap.flags, me.team, this.time);
      this.effects.update(dt);
    }

    this.hurt = Math.max(0, this.hurt - dt * 2);
    const u = this.engine.final.uniforms;
    u.uHurt.value = me.alive ? Math.max(this.hurt, clamp((55 - me.hp) / 55, 0, 1)) : 0.75;
    u.uBlur.value.set(s.motionBlur ? clamp(inp.lookX * 0.4, -0.04, 0.04) : 0, s.motionBlur ? clamp(-inp.lookY * 0.4, -0.04, 0.04) : 0);
    this.engine.render(dt);

    this.hudT += dt;
    if (this.hudT > 0.045 || snap.phase === "over") {
      this.hudT = 0;
      const hud = this.hud(snap);
      this.o.onHud(hud);
      this.drawMinimap(snap);
      if (snap.phase === "over" && !this.over) {
        this.over = true;
        audio.announce(hud.winner === "win");
        document.exitPointerLock?.();
        this.o.onOver(hud);
      }
    }
  }

  private footsteps(id: number, x: number, y: number, z: number, active: boolean, spatial: boolean, loud = 1) {
    let e = this.stepAcc.get(id);
    if (!e) this.stepAcc.set(id, (e = { d: 0, x, z }));
    const moved = Math.hypot(x - e.x, z - e.z);
    e.x = x; e.z = z;
    if (!active || moved > 1.5) return;
    e.d += moved;
    if (e.d < 1.9) return;
    e.d = 0;
    const h = this.session.match.world.raycast({ x, y: y + 0.4, z }, { x: 0, y: -1, z: 0 }, 1.2);
    audio.footstep(h?.solid.s ?? "concrete", spatial ? { x, y, z } : undefined, loud);
  }

  private name(id: number) {
    if (id === this.session.myId) return "You";
    return this.snap?.players.find((p) => p.id === id)?.name ?? "Unknown";
  }

  private popup(text: string, sub: string) { this.popups = [...this.popups.slice(-2), { id: this.nextId++, text, sub, t: this.time }]; }

  private handle(e: GameEvent) {
    const me = this.session.me(), my = this.session.myId;
    const players = this.snap?.players ?? [];
    switch (e.k) {
      case "shot": {
        const mine = e.p === my;
        const from = new THREE.Vector3();
        if (mine) {
          this.view.shoot(e.s);
          audio.shot(e.w, e.s);
          audio.cycle(e.w);
          this.view.muzzleLocal(from).applyQuaternion(this.engine.camera.quaternion).add(this.engine.camera.position);
          const st = me.stats[me.cur];
          const k = (1 - me.ads * 0.25) * (me.body.crouch ? 0.75 : 1);
          const p = st.recoilV * k * (0.85 + Math.random() * 0.3), y = (Math.random() - 0.45) * 2 * st.recoilH * k;
          this.pitch += p; this.yaw += y;
          this.recoil.p += p * 0.6; this.recoil.y += y * 0.5;
          if (!e.s) this.effects.flashLight(from, 8);
        } else {
          const c = this.chars.get(e.p)?.view;
          if (c) c.muzzleWorld(from); else from.set(...e.o);
          this.effects.muzzle(from, e.s);
          audio.shot(e.w, e.s, from);
        }
        e.ends.forEach(([x, y, z, surf, nx, ny, nz], i) => {
          if (i < 4 && (!e.s || mine)) this.effects.tracer(from, new THREE.Vector3(x, y, z));
          this.effects.impact(x, y, z, surf, nx, ny, nz);
          if (i < 2 && surf !== "none") audio.impact(surf, { x, y, z });
        });
        break;
      }
      case "hit":
        if (e.by === my && e.target !== my) { this.hit = { t: this.time, head: e.head, kill: false }; audio.hitmarker(e.head, false); }
        if (e.target === my) { this.damage.push({ from: e.from, t: this.time }); this.hurt = Math.min(1, this.hurt + e.dmg / 60); audio.hurt(); }
        break;
      case "kill": {
        const v = players.find((p) => p.id === e.target), k = players.find((p) => p.id === e.by);
        const label = e.w in WEAPONS ? WEAPONS[e.w as keyof typeof WEAPONS].name : e.w === "impact" ? "Impact Grenade" : "Frag Grenade";
        this.feed = [...this.feed.slice(-4), { id: this.nextId++, killer: this.name(e.by), victim: this.name(e.target), weapon: label, head: e.head, killerSide: this.side(k?.team ?? -1, e.by), victimSide: this.side(v?.team ?? -1, e.target), t: this.time }];
        if (e.by === my && e.target !== my) {
          this.hit = { t: this.time, head: e.head, kill: true };
          audio.hitmarker(e.head, true);
          this.popup(e.head ? "HEADSHOT +125" : "ELIMINATION +100", v?.name ?? "");
        }
        if (e.target === my) { this.killedBy = e.by === my ? "yourself" : `${this.name(e.by)} · ${label}`; this.killerId = e.by; }
        break;
      }
      case "boom": {
        const p = { x: e.pos[0], y: e.pos[1], z: e.pos[2] };
        if (e.kind === "smoke") audio.hiss(p);
        else if (e.kind === "flash") { this.effects.flashbang(p); audio.explosion(p, true); }
        else { this.effects.explosion(p); audio.explosion(p); }
        break;
      }
      case "reload":
        audio.reload(e.w, e.p === my ? me.stats[me.cur].reload * (me.loadout.perk === "quickhands" ? 0.75 : 1) : 2, e.p === my ? undefined : players.find((p) => p.id === e.p));
        break;
      case "spawn":
        if (e.p === my) { this.yaw = me.yaw; this.pitch = 0; this.recoil = { p: 0, y: 0 }; this.camY = me.body.y + 1.62; this.damage = []; this.hurt = 0; }
        break;
      case "flag": {
        const good = e.team === me.team;
        this.banner = { text: `${good ? "Your team" : "Enemy"} captured ${e.flag}`, good, t: this.time };
        audio.announce(good);
        break;
      }
      case "tag":
        if (e.p === my) this.popup(e.confirm ? "KILL CONFIRMED +100" : "KILL DENIED +50", "");
        break;
    }
  }

  private hud(snap: Snapshot): Hud {
    const me = this.session.me(), match = this.session.match, mode = match.config.mode;
    const st = me.stats[me.cur], wp = WEAPONS[me.weapons[me.cur]];
    const mine = snap.players.find((p) => p.id === me.id);
    const others = snap.players.filter((p) => p.id !== me.id);
    const myScore = match.teams ? snap.scores[me.team] : (mine?.kills ?? 0);
    const enemyScore = match.teams ? snap.scores[1 - me.team] : Math.max(0, ...others.map((p) => p.kills));
    this.feed = this.feed.filter((f) => this.time - f.t < 6);
    this.popups = this.popups.filter((p) => this.time - p.t < 1.8);
    this.damage = this.damage.filter((d) => this.time - d.t < 1.2);
    if (this.banner && this.time - this.banner.t > 2.5) this.banner = null;

    // name tags: teammates always, enemies only when aimed at
    const tags: Hud["tags"] = [];
    const cam = this.engine.camera, v = new THREE.Vector3(), fwd = cam.getWorldDirection(new THREE.Vector3());
    for (const p of others) {
      if (!p.alive) continue;
      const friend = this.side(p.team, p.id) === 0;
      v.set(p.x, p.y + (p.crouch ? 1.6 : 2.1), p.z);
      const to = v.clone().sub(cam.position);
      const d = to.length();
      if (!friend && (to.setY(to.y - 0.7).normalize().dot(fwd) < 1 - 0.6 / (d * d + 20) || !match.world.visible(cam.position, { x: p.x, y: p.y + 1.4, z: p.z }))) continue;
      v.project(cam);
      if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) tags.push({ x: (v.x + 1) / 2, y: (1 - v.y) / 2, name: p.name, friend });
    }
    const flags = snap.flags.map((f) => ({ name: f.name, owner: f.owner < 0 ? -1 : f.owner === me.team ? 0 : 1, cap: f.cap < 0 ? -1 : f.cap === me.team ? 0 : 1, progress: f.progress }));
    const on = snap.flags.find((f) => me.alive && Math.hypot(f.x - me.body.x, f.z - me.body.z) < 2.6 && f.owner !== me.team);
    const spread = st.hipSpread * (1 + Math.hypot(me.body.vx, me.body.vz) / 6) * (me.body.crouch ? 0.72 : 1) * (me.body.onGround ? 1 : 2);
    return {
      phase: snap.phase, countdown: snap.countdown, timeLeft: snap.timeLeft, mode, modeName: MODES[mode].name, limit: MODES[mode].limit, myScore, enemyScore,
      hp: Math.ceil(me.hp), alive: me.alive, respawn: this.session.respawnIn(), killedBy: this.killedBy,
      weapon: wp.name, ammo: me.ammo[me.cur], mag: st.mag, reserve: me.reserve[me.cur], other: WEAPONS[me.weapons[me.cur ? 0 : 1]].name,
      lethals: me.lethals, tacticals: me.tacticals, lethal: me.loadout.lethal, tactical: me.loadout.tactical, reloading: me.reload > 0,
      crosshairGap: spread * 260, showCrosshair: me.alive && me.ads < 0.5 && !me.body.sprint && snap.phase !== "over",
      scoped: me.alive && !!this.view.gun?.scoped && me.ads > 0.92,
      hit: { ...this.hit, t: this.time - this.hit.t },
      damage: this.damage.map((d) => ({ angle: this.yaw - Math.atan2(-(d.from[0] - me.body.x), -(d.from[1] - me.body.z)), a: 1 - (this.time - d.t) / 1.2 })),
      hurt: this.hurt, flash: Math.min(1, me.flash / 1.2),
      feed: this.feed, popups: this.popups, banner: this.banner, flags, capturing: on ? on.name : "", tags,
      rows: snap.players.map((p) => ({ id: p.id, name: p.id === me.id ? "You" : p.name, side: this.side(p.team, p.id), kills: p.kills, deaths: p.deaths, score: p.score, bot: p.bot, me: p.id === me.id })).sort((a, b) => b.score - a.score),
      scoreboard: this.scoreboard, fps: this.fps, now: this.time,
      winner: snap.phase !== "over" ? null : snap.winner < 0 ? "draw" : (match.teams ? snap.winner === me.team : snap.winner === me.id) ? "win" : "loss",
      locked: this.input.active || this.input.usingPad, online: this.session.online, error: this.session.error,
    };
  }

  setMinimap(c: HTMLCanvasElement | null) { this.minimap = c; }

  private drawMinimap(snap: Snapshot) {
    const c = this.minimap;
    if (!c) return;
    const g = c.getContext("2d")!, S = c.width, me = this.session.me(), map = this.session.match.map;
    const scale = S / 30;
    g.clearRect(0, 0, S, S);
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(this.yaw);
    g.scale(scale, scale);
    g.translate(-me.body.x, -me.body.z);
    g.fillStyle = "rgba(190,205,215,0.5)";
    for (const s of map.solids) if (s.y1 > 0.7 && s.y0 < me.body.y + 1.2 && s.y1 > me.body.y + 0.6) g.fillRect(s.x0, s.z0, s.x1 - s.x0, s.z1 - s.z0);
    for (const f of snap.flags) {
      g.fillStyle = f.owner < 0 ? "#ddd" : f.owner === me.team ? "#49a0ff" : "#ff5a3a";
      g.beginPath(); g.arc(f.x, f.z, 1.1, 0, 7); g.fill();
    }
    for (const t of snap.tags) { g.fillStyle = t.team === me.team ? "#49a0ff" : "#ffb020"; g.fillRect(t.x - 0.3, t.z - 0.3, 0.6, 0.6); }
    for (const p of snap.players) {
      if (!p.alive || p.id === me.id) continue;
      const friend = this.side(p.team, p.id) === 0;
      const loud = snap.t - p.shotAt < 1.5 && !("muzzle" in p.build && p.build.muzzle === "suppressor");
      if (!friend && !loud) continue;
      g.fillStyle = friend ? "#49a0ff" : "#ff4a2a";
      g.beginPath(); g.arc(p.x, p.z, 0.55, 0, 7); g.fill();
    }
    g.restore();
    g.fillStyle = "#fff";
    g.beginPath(); g.moveTo(S / 2, S / 2 - 8); g.lineTo(S / 2 + 6, S / 2 + 7); g.lineTo(S / 2, S / 2 + 3); g.lineTo(S / 2 - 6, S / 2 + 7); g.fill();
  }

  /** Test hook: aim the local player. */
  look(yaw: number, pitch: number) { this.yaw = yaw; this.pitch = pitch; }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("pointerlockchange", this.onLock);
    document.exitPointerLock?.();
    this.input.dispose();
    this.view.dispose();
    this.chars.forEach((c) => c.view?.dispose());
    audio.stopAmbience();
    this.session.dispose();
    this.engine.dispose();
  }
}
