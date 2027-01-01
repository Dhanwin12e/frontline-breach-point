import { BotBrain } from "./bots";
import { DEFAULT_LOADOUTS, type Loadout } from "./loadout";
import type { MapDef, MapId, Spawn } from "./mapbuilder";
import { ironyard } from "./maps/ironyard";
import { maple } from "./maps/maple";
import { clamp, dirFrom, dist, distXZ, lerp, rng, v3, type V3 } from "./math";
import { Nav } from "./nav";
import { computeStats, WEAPONS, type Build, type Stats, type WeaponId } from "./weapons";
import { BTN, CROUCH_H, eyeHeight, moveBody, newBody, STAND_H, World, type Body, type Cmd } from "./world";

export const MAPS: Record<MapId, () => MapDef> = { maple, ironyard };
export const MAP_INFO: { id: MapId; name: string; tagline: string }[] = [
  { id: "maple", name: "Maple Court", tagline: "Suburban cul-de-sac. Two homes, one street." },
  { id: "ironyard", name: "Ironyard", tagline: "Container terminal at dusk. No room to breathe." },
];

export type ModeId = "tdm" | "ffa" | "dom" | "kc";
export const MODES: Record<ModeId, { name: string; desc: string; limit: number; time: number; teams: boolean }> = {
  tdm: { name: "Team Deathmatch", desc: "First team to 40 eliminations wins.", limit: 40, time: 360, teams: true },
  ffa: { name: "Free-for-All", desc: "Everyone for themselves. First to 25 eliminations.", limit: 25, time: 360, teams: false },
  dom: { name: "Domination", desc: "Capture and hold A, B and C. First to 150 points.", limit: 150, time: 420, teams: true },
  kc: { name: "Kill Confirmed", desc: "Collect enemy tags to score. Recover friendly tags to deny. First to 35.", limit: 35, time: 360, teams: true },
};
export const DIFFICULTIES = ["recruit", "regular", "veteran"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export type Player = {
  id: number; name: string; team: number; bot: boolean; loadout: Loadout;
  builds: [Build, Build]; weapons: [WeaponId, WeaponId]; stats: [Stats, Stats];
  body: Body; yaw: number; pitch: number; hp: number; alive: boolean; respawn: number;
  ammo: [number, number]; reserve: [number, number]; cur: 0 | 1;
  cooldown: number; reload: number; swap: number; ads: number; sprintOut: number; prevB: number;
  lethals: number; tacticals: number; kills: number; deaths: number; score: number; streak: number;
  hurtAt: number; flash: number; shotAt: number; spawnedAt: number;
  history: { t: number; x: number; y: number; z: number; c: boolean }[];
  brain?: BotBrain;
  /** loadout to apply on the next respawn */
  next?: Loadout;
};

export type Impact = [number, number, number, string, number, number, number];
export type GameEvent = { seq: number; t: number } & (
  | { k: "shot"; p: number; w: WeaponId; o: [number, number, number]; ends: Impact[]; s: boolean }
  | { k: "hit"; by: number; target: number; dmg: number; head: boolean; from: [number, number] }
  | { k: "kill"; by: number; target: number; w: string; head: boolean }
  | { k: "boom"; kind: string; pos: [number, number, number] }
  | { k: "reload"; p: number; w: WeaponId }
  | { k: "throw"; p: number }
  | { k: "spawn"; p: number }
  | { k: "flag"; flag: string; team: number }
  | { k: "tag"; p: number; confirm: boolean }
  | { k: "over"; winner: number }
);
type EventBody = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, "seq" | "t"> : never) : never;

export type Grenade = { id: number; kind: string; owner: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; fuse: number };
export type Flag = { name: string; x: number; y: number; z: number; owner: number; cap: number; progress: number };
export type Tag = { id: number; x: number; y: number; z: number; team: number; until: number };
export type Smoke = { id: number; x: number; y: number; z: number; until: number };

export type PlayerSnap = {
  id: number; name: string; team: number; bot: boolean; op: string; x: number; y: number; z: number; yaw: number; pitch: number;
  crouch: boolean; sprint: boolean; slide: boolean; ground: boolean; alive: boolean; hp: number; w: WeaponId; build: Build;
  kills: number; deaths: number; score: number; ads: number; reload: number; shotAt: number;
};
export type Snapshot = {
  t: number; phase: "countdown" | "live" | "over"; timeLeft: number; countdown: number; scores: [number, number]; winner: number;
  players: PlayerSnap[]; flags: Flag[]; tags: Tag[]; grenades: Grenade[]; smokes: Smoke[];
};

export type MatchConfig = { map: MapId; mode: ModeId; difficulty: Difficulty; seed?: number };

const BOT_NAMES = ["Reyes", "Novak", "Ibarra", "Sato", "Lindqvist", "Mbeki", "Farrow", "Dimitrov", "Okoye", "Brandt", "Quill", "Tanaka"];
const BOT_PRIMARY: WeaponId[] = ["halberd", "warden", "viper", "hornet", "breaker", "sentinel", "halberd", "bulwark", "longbow"];

export class Match {
  readonly map: MapDef;
  readonly world: World;
  readonly nav: Nav;
  readonly rand: () => number;
  players = new Map<number, Player>();
  events: GameEvent[] = [];
  grenades: Grenade[] = [];
  smokes: Smoke[] = [];
  tags: Tag[] = [];
  flags: Flag[];
  scores: [number, number] = [0, 0];
  phase: "countdown" | "live" | "over" = "countdown";
  countdown = 5;
  timeLeft: number;
  time = 0;
  winner = -1;
  private seq = 0;
  private nextId = 1;
  private domTick = 0;

  constructor(public config: MatchConfig) {
    this.map = MAPS[config.map]();
    this.world = new World(this.map);
    this.nav = new Nav(this.world);
    this.rand = rng(config.seed ?? Date.now());
    this.timeLeft = MODES[config.mode].time;
    this.flags = config.mode === "dom" ? this.map.flags.map((f) => ({ ...f, owner: -1, cap: -1, progress: 0 })) : [];
  }

  get teams() { return MODES[this.config.mode].teams; }
  emit(e: EventBody) {
    this.events.push({ ...e, seq: ++this.seq, t: this.time } as GameEvent);
    if (this.events.length > 400) this.events.splice(0, 100);
  }

  addPlayer(name: string, loadout: Loadout, team: number, bot: boolean): Player {
    const id = this.nextId++;
    const p: Player = {
      id, name, bot, loadout, team: this.teams ? team : id, body: newBody(), yaw: 0, pitch: 0, hp: 100, alive: false, respawn: 0,
      builds: [loadout.primaryBuild, loadout.secondaryBuild], weapons: [loadout.primary, loadout.secondary],
      stats: [computeStats(loadout.primary, loadout.primaryBuild), computeStats(loadout.secondary, loadout.secondaryBuild)],
      ammo: [0, 0], reserve: [0, 0], cur: 0, cooldown: 0, reload: 0, swap: 0, ads: 0, sprintOut: 0, prevB: 0,
      lethals: 1, tacticals: 1, kills: 0, deaths: 0, score: 0, streak: 0, hurtAt: -10, flash: 0, shotAt: -10, spawnedAt: 0, history: [],
    };
    if (bot) p.brain = new BotBrain(this.config.difficulty);
    this.players.set(id, p);
    this.spawn(p);
    return p;
  }

  addBot(team: number) {
    const used = new Set([...this.players.values()].map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Bot ${this.nextId}`;
    const r = this.rand;
    const primary = BOT_PRIMARY[Math.floor(r() * BOT_PRIMARY.length)];
    const ops = ["ranger", "nightowl", "dune", "warden"];
    const optics = ["reddot", "holo", undefined];
    return this.addPlayer(name, {
      ...DEFAULT_LOADOUTS[0], primary, primaryBuild: { optic: primary === "longbow" ? undefined : optics[Math.floor(r() * 3)] },
      secondary: r() > 0.7 ? "marshal" : "talon", perk: ["lightweight", "quickhands", "flak", "medic"][Math.floor(r() * 4)],
      operator: ops[Math.floor(r() * 4)],
    }, team, true);
  }

  setLoadout(p: Player, l: Loadout) {
    p.loadout = l;
    p.builds = [l.primaryBuild, l.secondaryBuild];
    p.weapons = [l.primary, l.secondary];
    p.stats = [computeStats(l.primary, l.primaryBuild), computeStats(l.secondary, l.secondaryBuild)];
  }

  private pickSpawn(p: Player): Spawn {
    const [a, b] = this.map.spawns;
    const list = this.teams ? this.map.spawns[p.team] : [...a, ...b];
    const enemies = [...this.players.values()].filter((o) => o.alive && o.id !== p.id && (!this.teams || o.team !== p.team));
    let best = list[0], bs = -Infinity;
    for (const s of list) {
      let near = 30, seen = 0;
      for (const e of enemies) {
        const d = dist(s, e.body);
        near = Math.min(near, d);
        if (d < 30 && this.world.visible(v3(s.x, s.y + 1.5, s.z), v3(e.body.x, e.body.y + 1.5, e.body.z))) seen++;
      }
      const occupied = [...this.players.values()].some((o) => o.alive && o.id !== p.id && distXZ(o.body, s) < 1);
      const score = near - seen * 15 - (occupied ? 50 : 0) + this.rand() * 6;
      if (score > bs) { bs = score; best = s; }
    }
    return best;
  }

  spawn(p: Player) {
    if (p.next) { this.setLoadout(p, p.next); p.next = undefined; }
    const s = this.pickSpawn(p);
    p.body = newBody(s.x, s.y, s.z);
    p.yaw = s.yaw; p.pitch = 0; p.hp = 100; p.alive = true; p.respawn = 0;
    p.ammo = [p.stats[0].mag, p.stats[1].mag];
    p.reserve = [p.stats[0].reserve, p.stats[1].reserve];
    p.cur = 0; p.cooldown = 0; p.reload = 0; p.swap = 0.3; p.ads = 0; p.lethals = 1; p.tacticals = 1; p.flash = 0;
    p.history = []; p.spawnedAt = this.time;
    p.brain?.reset();
    this.emit({ k: "spawn", p: p.id });
  }

  applyCommand(p: Player, cmd: Cmd) {
    const dt = clamp(cmd.dt, 0, 0.05);
    p.yaw = cmd.yaw;
    p.pitch = clamp(cmd.pitch, -1.5, 1.5);
    const pressed = cmd.b & ~p.prevB;
    p.prevB = cmd.b;
    if (!p.alive || this.phase !== "live") return;
    const held = (b: number) => (cmd.b & b) !== 0;
    const s = p.stats[p.cur], wp = WEAPONS[p.weapons[p.cur]];
    const quick = p.loadout.perk === "quickhands" ? 0.75 : 1;
    const speed = s.move * (p.loadout.perk === "lightweight" ? 1.07 : 1);
    moveBody(this.world, p.body, { ...cmd, dt }, speed);

    p.cooldown = Math.max(p.cooldown - dt, -dt);
    p.swap = Math.max(0, p.swap - dt);
    p.sprintOut = p.body.sprint ? 0.14 : Math.max(0, p.sprintOut - dt);
    const wantAds = held(BTN.ADS) && p.swap <= 0 && (p.reload <= 0 || wp.action === "pump");
    p.ads = clamp(p.ads + (wantAds ? dt : -dt) / s.ads, 0, 1);

    if (pressed & BTN.SWAP) {
      p.cur = p.cur ? 0 : 1;
      p.swap = p.stats[p.cur].swap * quick;
      p.reload = 0; p.ads = 0; p.cooldown = 0;
      return;
    }
    const startReload = () => {
      if (p.reload > 0 || p.ammo[p.cur] >= s.mag || p.reserve[p.cur] <= 0) return;
      p.reload = s.reload * quick;
      this.emit({ k: "reload", p: p.id, w: wp.id });
    };
    if (pressed & BTN.RELOAD) startReload();
    if (p.reload > 0) {
      p.reload -= dt;
      if (p.reload <= 0) {
        const shell = wp.action === "pump";
        const need = Math.min(shell ? 1 : s.mag - p.ammo[p.cur], p.reserve[p.cur]);
        p.ammo[p.cur] += need; p.reserve[p.cur] -= need; p.reload = 0;
        if (shell) startReload();
      }
    }

    const trigger = wp.action === "auto" ? held(BTN.FIRE) : (pressed & BTN.FIRE) !== 0;
    if (trigger && p.cooldown <= 0 && p.swap <= 0 && p.sprintOut <= 0) {
      if (p.reload > 0 && wp.action === "pump" && p.ammo[p.cur] > 0) p.reload = 0;
      if (p.reload <= 0) {
        if (p.ammo[p.cur] > 0) {
          p.ammo[p.cur]--;
          p.cooldown += 60 / s.rpm;
          this.fire(p, cmd.vt);
        } else startReload();
      }
    }
    if (p.ammo[p.cur] === 0 && p.cooldown <= 0) startReload();

    for (const [btn, lethal] of [[BTN.LETHAL, true], [BTN.TACTICAL, false]] as const) {
      if (!(pressed & btn) || (lethal ? p.lethals : p.tacticals) <= 0) continue;
      if (lethal) p.lethals--; else p.tacticals--;
      const d = dirFrom(p.yaw, p.pitch + 0.12);
      const kind = lethal ? p.loadout.lethal : p.loadout.tactical;
      this.grenades.push({
        id: this.nextId++, kind, owner: p.id, x: p.body.x + d.x * 0.3, y: p.body.y + eyeHeight(p.body) - 0.1, z: p.body.z + d.z * 0.3,
        vx: d.x * 15 + p.body.vx * 0.5, vy: d.y * 15 + 2, vz: d.z * 15 + p.body.vz * 0.5,
        fuse: kind === "impact" ? 6 : kind === "frag" ? 2.6 : 1.7,
      });
      p.swap = Math.max(p.swap, 0.45);
      p.reload = 0;
      this.emit({ k: "throw", p: p.id });
    }
  }

  /** Ray against one player; returns distance and whether it was a head hit. */
  private rayPlayer(o: V3, d: V3, x: number, y: number, z: number, crouch: boolean): { t: number; head: boolean } | null {
    const hy = y + (crouch ? 1.08 : 1.65);
    const ox = x - o.x, oy = hy - o.y, oz = z - o.z;
    const tca = ox * d.x + oy * d.y + oz * d.z;
    const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
    const head = tca > 0 && d2 < 0.165 ** 2 ? tca - Math.sqrt(0.165 ** 2 - d2) : Infinity;
    const r = 0.3, top = (crouch ? CROUCH_H : STAND_H) - 0.3;
    const ix = 1 / (d.x || 1e-9), iy = 1 / (d.y || 1e-9), iz = 1 / (d.z || 1e-9);
    const ax = (x - r - o.x) * ix, bx = (x + r - o.x) * ix, ay = (y - o.y) * iy, by = (y + top - o.y) * iy, az = (z - r - o.z) * iz, bz = (z + r - o.z) * iz;
    const near = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz));
    const far = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
    const body = near <= far && near >= 0 ? near : Infinity;
    if (head === Infinity && body === Infinity) return null;
    return head <= body + 0.15 ? { t: head, head: true } : { t: body, head: false };
  }

  private fire(p: Player, viewTime?: number) {
    const s = p.stats[p.cur], id = p.weapons[p.cur], b = p.body;
    const o = v3(b.x, b.y + eyeHeight(b), b.z);
    const moving = Math.hypot(b.vx, b.vz) / 5;
    let spread = lerp(s.hipSpread * (1 + moving * 0.8), s.adsSpread * (1 + moving * 0.5), p.ads);
    if (!b.onGround) spread = spread * 2 + 0.03 * (1 - p.ads);
    if (b.crouch) spread *= 0.72;
    const ends: Impact[] = [];
    // Lag compensation: rewind targets to what a remote shooter was seeing.
    const rewind = viewTime ? clamp(viewTime, this.time - 0.3, this.time) : this.time;
    for (let i = 0; i < s.pellets; i++) {
      const u = this.rand() * Math.PI * 2, r = Math.sqrt(this.rand()) * spread;
      const d = dirFrom(p.yaw + (Math.cos(u) * r) / Math.max(0.3, Math.cos(p.pitch)), p.pitch + Math.sin(u) * r);
      let from = o, travelled = 0, power = 1, pierce = s.pierce;
      for (let seg = 0; seg < 3; seg++) {
        const wall = this.world.raycast(from, d, 200);
        const wt = wall?.t ?? 200;
        let target: Player | null = null, th = wt, head = false;
        for (const e of this.players.values()) {
          if (e.id === p.id || !e.alive || (this.teams && e.team === p.team)) continue;
          let pos = { x: e.body.x, y: e.body.y, z: e.body.z, c: e.body.crouch };
          if (rewind < this.time) for (let h = e.history.length - 1; h >= 0; h--) { pos = e.history[h]; if (e.history[h].t <= rewind) break; }
          const hit = this.rayPlayer(from, d, pos.x, pos.y, pos.z, pos.c);
          if (hit && hit.t < th) { th = hit.t; target = e; head = hit.head; }
        }
        const end = v3(from.x + d.x * th, from.y + d.y * th, from.z + d.z * th);
        if (target) {
          ends.push([end.x, end.y, end.z, "flesh", -d.x, -d.y, -d.z]);
          const range = travelled + th;
          const fall = clamp((range - s.range) / Math.max(1, s.maxRange - s.range), 0, 1);
          this.damage(target, p, lerp(s.damage, s.minDamage, fall) * (head ? s.head : 1) * power, id, head, o);
          break;
        }
        if (!wall) { ends.push([end.x, end.y, end.z, "none", 0, 0, 0]); break; }
        ends.push([end.x, end.y, end.z, wall.solid.s, wall.nx, wall.ny, wall.nz]);
        const thick = this.world.thickness(wall.solid);
        if (pierce <= 0 || !(wall.solid.thin || thick < 0.15) || thick > 0.2 + pierce * 0.6) break;
        pierce--; power *= 0.65; travelled += th + thick + 0.02;
        from = v3(end.x + d.x * (thick + 0.02), end.y + d.y * (thick + 0.02), end.z + d.z * (thick + 0.02));
      }
    }
    p.shotAt = this.time;
    this.emit({ k: "shot", p: p.id, w: id, o: [o.x, o.y, o.z], ends, s: s.silent });
  }

  damage(target: Player, by: Player, amount: number, weapon: string, head: boolean, from: V3) {
    if (!target.alive || this.phase !== "live") return;
    if (this.time - target.spawnedAt < 1.2 && target.id !== by.id) return; // spawn protection
    target.hp -= amount;
    target.hurtAt = this.time;
    target.brain?.hurt(by);
    this.emit({ k: "hit", by: by.id, target: target.id, dmg: Math.round(amount), head, from: [from.x, from.z] });
    if (target.hp > 0) return;
    target.hp = 0; target.alive = false; target.respawn = 4; target.deaths++; target.streak = 0;
    const suicide = by.id === target.id;
    if (!suicide) {
      by.kills++; by.streak++; by.score += head ? 125 : 100;
      if (this.config.mode === "tdm") this.scores[by.team]++;
    }
    this.emit({ k: "kill", by: by.id, target: target.id, w: weapon, head });
    if (this.config.mode === "kc") this.tags.push({ id: this.nextId++, x: target.body.x, y: target.body.y, z: target.body.z, team: target.team, until: this.time + 30 });
  }

  private explode(g: Grenade) {
    const pos = v3(g.x, g.y + 0.15, g.z);
    this.emit({ k: "boom", kind: g.kind, pos: [pos.x, pos.y, pos.z] });
    const owner = this.players.get(g.owner);
    if (g.kind === "smoke") { this.smokes.push({ id: g.id, x: g.x, y: g.y + 1, z: g.z, until: this.time + 11 }); return; }
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const eye = v3(p.body.x, p.body.y + eyeHeight(p.body), p.body.z);
      const d = dist(pos, eye);
      if (g.kind === "flash") {
        if (d > 16 || !this.world.visible(pos, eye)) continue;
        const f = dirFrom(p.yaw, p.pitch);
        const facing = ((pos.x - eye.x) * f.x + (pos.y - eye.y) * f.y + (pos.z - eye.z) * f.z) / (d || 1);
        p.flash = Math.max(p.flash, (facing > 0.2 ? 3 : 0.9) * (1 - d / 20));
        continue;
      }
      const radius = g.kind === "frag" ? 6 : 4.2;
      if (d > radius || !owner) continue;
      if (this.teams && owner.team === p.team && owner.id !== p.id) continue;
      if (!this.world.visible(pos, eye) && !this.world.visible(pos, v3(p.body.x, p.body.y + 0.4, p.body.z))) continue;
      const dmg = (g.kind === "frag" ? 160 : 125) * (1 - d / radius) + 20;
      this.damage(p, owner, dmg * (p.loadout.perk === "flak" ? 0.4 : 1), g.kind, false, pos);
    }
  }

  private stepGrenades(dt: number) {
    for (const g of [...this.grenades]) {
      g.fuse -= dt;
      g.vy -= 14 * dt;
      let contact = false;
      for (const axis of ["x", "y", "z"] as const) {
        const vk = axis === "x" ? "vx" : axis === "y" ? "vy" : "vz";
        const old = g[axis];
        g[axis] += g[vk] * dt;
        if (this.world.overlaps(g.x, g.y, g.z, 0.07, 0.14)) {
          g[axis] = old;
          contact = true;
          g[vk] *= -0.35;
          g.vx *= 0.82; g.vz *= 0.82;
        }
      }
      if (g.fuse <= 0 || (contact && g.kind === "impact")) {
        this.grenades.splice(this.grenades.indexOf(g), 1);
        this.explode(g);
      }
    }
  }

  private stepObjectives(dt: number) {
    if (this.config.mode === "dom") {
      for (const f of this.flags) {
        const here: [number, number] = [0, 0];
        for (const p of this.players.values()) if (p.alive && distXZ(p.body, f) < 2.6 && Math.abs(p.body.y - f.y) < 1.6) here[p.team]++;
        const team = here[0] && !here[1] ? 0 : here[1] && !here[0] ? 1 : -1;
        if (team >= 0 && team !== f.owner) {
          if (f.cap !== team) { f.cap = team; f.progress = 0; }
          f.progress += (dt / 5) * Math.min(2.5, 0.5 + here[team as 0 | 1] * 0.5);
          if (f.progress >= 1) {
            f.owner = team; f.progress = 0; f.cap = -1;
            this.emit({ k: "flag", flag: f.name, team });
            for (const p of this.players.values()) if (p.alive && p.team === team && distXZ(p.body, f) < 2.6) p.score += 150;
          }
        } else if (!here[0] && !here[1]) {
          f.progress = Math.max(0, f.progress - dt / 5);
        } else if (team === f.owner) f.progress = 0;
      }
      this.domTick += dt;
      if (this.domTick >= 3) {
        this.domTick -= 3;
        for (const f of this.flags) if (f.owner >= 0) this.scores[f.owner]++;
      }
    }
    if (this.config.mode === "kc") {
      this.tags = this.tags.filter((t) => {
        if (this.time > t.until) return false;
        for (const p of this.players.values()) {
          if (!p.alive || distXZ(p.body, t) > 0.9 || Math.abs(p.body.y - t.y) > 1.2) continue;
          const confirm = p.team !== t.team;
          if (confirm) this.scores[p.team]++;
          p.score += confirm ? 100 : 50;
          this.emit({ k: "tag", p: p.id, confirm });
          return false;
        }
        return true;
      });
    }
  }

  step(dt: number) {
    this.time += dt;
    if (this.phase === "countdown") {
      this.countdown -= dt;
      if (this.countdown <= 0) { this.phase = "live"; this.countdown = 0; for (const p of this.players.values()) p.spawnedAt = this.time; }
      return;
    }
    if (this.phase === "over") return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    for (const p of this.players.values()) {
      p.flash = Math.max(0, p.flash - dt);
      if (!p.alive) {
        p.respawn -= dt;
        if (p.respawn <= 0) this.spawn(p);
        continue;
      }
      const delay = p.loadout.perk === "medic" ? 2 : 4.5;
      if (p.hp < 100 && this.time - p.hurtAt > delay) p.hp = Math.min(100, p.hp + 45 * dt);
      if (p.brain) this.applyCommand(p, p.brain.think(this, p, dt));
      p.history.push({ t: this.time, x: p.body.x, y: p.body.y, z: p.body.z, c: p.body.crouch });
      if (p.history.length > 24) p.history.shift();
    }
    this.stepGrenades(dt);
    this.smokes = this.smokes.filter((s) => s.until > this.time);
    this.stepObjectives(dt);
    this.checkWin();
  }

  private checkWin() {
    const m = MODES[this.config.mode];
    const ranked = [...this.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const top = this.teams ? Math.max(...this.scores) : (ranked[0]?.kills ?? 0);
    if (top < m.limit && this.timeLeft > 0) return;
    this.phase = "over";
    if (this.teams) this.winner = this.scores[0] === this.scores[1] ? -1 : this.scores[0] > this.scores[1] ? 0 : 1;
    else this.winner = ranked[0]?.id ?? -1;
    this.emit({ k: "over", winner: this.winner });
  }

  snapshot(): Snapshot {
    return {
      t: this.time, phase: this.phase, timeLeft: this.timeLeft, countdown: this.countdown, scores: this.scores, winner: this.winner,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, team: p.team, bot: p.bot, op: p.loadout.operator, x: p.body.x, y: p.body.y, z: p.body.z,
        yaw: p.yaw, pitch: p.pitch, crouch: p.body.crouch, sprint: p.body.sprint, slide: p.body.slide > 0, ground: p.body.onGround,
        alive: p.alive, hp: p.hp, w: p.weapons[p.cur], build: p.builds[p.cur], kills: p.kills, deaths: p.deaths, score: p.score,
        ads: p.ads, reload: p.reload, shotAt: p.shotAt,
      })),
      flags: this.flags, tags: this.tags, grenades: this.grenades, smokes: this.smokes,
    };
  }
}
