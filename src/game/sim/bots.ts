import type { Difficulty, Match, Player } from "./match";
import { angleDiff, clamp, dirFrom, dist, distXZ, pitchTo, v3, yawTo, type V3 } from "./math";
import { BTN, eyeHeight, type Cmd } from "./world";

const SKILL: Record<Difficulty, { react: number; turn: number; error: number; burst: number; fov: number }> = {
  recruit: { react: 0.65, turn: 3.2, error: 0.085, burst: 0.35, fov: 0.35 },
  regular: { react: 0.38, turn: 5, error: 0.048, burst: 0.55, fov: 0.2 },
  veteran: { react: 0.2, turn: 8, error: 0.026, burst: 0.8, fov: 0.05 },
};

export class BotBrain {
  private target: Player | null = null;
  private seenFor = 0;
  private lost = 0;
  private lastKnown: V3 | null = null;
  private path: V3[] = [];
  private goal: V3 | null = null;
  private repath = 0;
  private scan = 0;
  private yaw = 0;
  private pitch = 0;
  private errY = 0;
  private errP = 0;
  private errT = 0;
  private strafe = 1;
  private strafeT = 0;
  private stuck = 0;
  private last = v3();
  private fireToggle = false;
  private burstT = 0;
  private grenadeCd = 8;

  constructor(private difficulty: Difficulty) {}

  reset() { this.target = null; this.path = []; this.goal = null; this.lastKnown = null; this.seenFor = 0; this.repath = 0; }

  hurt(by: Player) { if (!this.target) this.lastKnown = v3(by.body.x, by.body.y, by.body.z); }

  private canSee(m: Match, me: Player, e: Player): boolean {
    const a = v3(me.body.x, me.body.y + eyeHeight(me.body), me.body.z);
    const b = v3(e.body.x, e.body.y + eyeHeight(e.body) - 0.2, e.body.z);
    const d = dist(a, b);
    if (d > 55) return false;
    const f = dirFrom(this.yaw, 0);
    const dot = ((b.x - a.x) * f.x + (b.z - a.z) * f.z) / (d || 1);
    const loud = m.time - e.shotAt < 0.5 && d < 20;
    if (dot < SKILL[this.difficulty].fov && d > 5 && !loud && m.time - me.hurtAt > 0.6) return false;
    for (const s of m.smokes) {
      const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
      const t = clamp(((s.x - a.x) * abx + (s.y - a.y) * aby + (s.z - a.z) * abz) / (d * d || 1), 0, 1);
      if (Math.hypot(a.x + abx * t - s.x, a.y + aby * t - s.y, a.z + abz * t - s.z) < 2.4) return false;
    }
    return m.world.visible(a, b);
  }

  private objective(m: Match, me: Player): V3 {
    if (m.config.mode === "dom") {
      const wanted = m.flags.filter((f) => f.owner !== me.team);
      const list = wanted.length ? wanted : m.flags;
      const f = list[(me.id + Math.floor(m.time / 25)) % list.length];
      return v3(f.x + (m.rand() - 0.5) * 2.4, f.y, f.z + (m.rand() - 0.5) * 2.4);
    }
    if (m.config.mode === "kc" && m.tags.length) {
      const t = m.tags.reduce((a, b) => (distXZ(a, me.body) < distXZ(b, me.body) ? a : b));
      return v3(t.x, t.y, t.z);
    }
    // hunt: head toward an enemy's rough position some of the time, otherwise roam
    const enemies = [...m.players.values()].filter((e) => e.alive && e.id !== me.id && (!m.teams || e.team !== me.team));
    if (enemies.length && m.rand() < 0.65) {
      const e = enemies[Math.floor(m.rand() * enemies.length)];
      return v3(e.body.x + (m.rand() - 0.5) * 6, e.body.y, e.body.z + (m.rand() - 0.5) * 6);
    }
    return m.nav.random(m.rand);
  }

  /** Finds a nearby nav node hidden from the threat. */
  private findCover(m: Match, me: Player, threat: V3): V3 | null {
    const eye = v3(threat.x, threat.y + 1.5, threat.z);
    let best: V3 | null = null, bd = 12;
    for (let i = 0; i < 40; i++) {
      const n = m.nav.random(m.rand);
      const d = distXZ(n, me.body);
      if (d < bd && Math.abs(n.y - me.body.y) < 1 && !m.world.visible(eye, v3(n.x, n.y + 1.1, n.z))) { bd = d; best = n; }
    }
    return best;
  }

  think(m: Match, me: Player, dt: number): Cmd {
    const skill = SKILL[this.difficulty];
    if (me.body.x !== this.last.x && this.repath === 0 && !this.goal) this.yaw = me.yaw;
    const cmd: Cmd = { dt, mx: 0, mz: 0, yaw: this.yaw, pitch: this.pitch, b: 0 };
    if (m.phase !== "live") { this.yaw = me.yaw; cmd.yaw = me.yaw; return cmd; }
    const s = me.stats[me.cur];
    this.grenadeCd -= dt;
    this.scan -= dt;
    if (this.scan <= 0) {
      this.scan = 0.14 + m.rand() * 0.08;
      let best: Player | null = null, bd = Infinity;
      for (const e of m.players.values()) {
        if (e.id === me.id || !e.alive || (m.teams && e.team === me.team)) continue;
        const d = distXZ(e.body, me.body) * (e === this.target ? 0.6 : 1);
        if (d < bd && this.canSee(m, me, e)) { bd = d; best = e; }
      }
      if (best) {
        if (best !== this.target) this.seenFor = 0;
        this.target = best; this.lost = 0;
        this.lastKnown = v3(best.body.x, best.body.y, best.body.z);
      } else if (this.target) {
        this.lost += 0.18;
        if (this.lost > 0.5 || !this.target.alive) {
          if (this.target.alive && this.grenadeCd <= 0 && me.lethals > 0 && this.lastKnown && dist(this.lastKnown, me.body) > 6 && dist(this.lastKnown, me.body) < 18) {
            cmd.b |= BTN.LETHAL; this.grenadeCd = 15;
            this.yaw = yawTo(me.body, this.lastKnown); this.pitch = 0.2; cmd.yaw = this.yaw; cmd.pitch = this.pitch;
          }
          this.target = null; this.repath = 0; this.goal = null;
        }
      }
    }

    const target = this.target?.alive ? this.target : null;
    const blinded = me.flash > 0.5;
    let wantYaw = this.yaw, wantPitch = 0;
    const hurt = me.hp < 45;

    // navigation goal
    this.repath -= dt;
    if (this.repath <= 0) {
      let goal: V3 | null = null;
      if (hurt && this.lastKnown) goal = this.findCover(m, me, this.lastKnown);
      if (!goal && target) goal = s.range < 12 || distXZ(target.body, me.body) > s.range ? v3(target.body.x, target.body.y, target.body.z) : null;
      else if (!goal && this.lastKnown && !target) { goal = this.lastKnown; this.lastKnown = null; }
      if (!goal && !target) goal = this.goal && distXZ(this.goal, me.body) > 1.2 ? this.goal : this.objective(m, me);
      this.goal = goal;
      this.path = goal ? m.nav.path(me.body, goal) : [];
      this.repath = target ? 0.8 : 2.5 + m.rand();
    }
    while (this.path.length && distXZ(this.path[0], me.body) < 0.4 && Math.abs(this.path[0].y - me.body.y) < 0.8) this.path.shift();

    let moveX = 0, moveZ = 0;
    const next = this.path[0];
    if (next) {
      const d = distXZ(next, me.body) || 1;
      moveX = (next.x - me.body.x) / d; moveZ = (next.z - me.body.z) / d;
    }

    if (target && !blinded) {
      this.seenFor += dt;
      const eye = v3(me.body.x, me.body.y + eyeHeight(me.body), me.body.z);
      const d = distXZ(target.body, me.body);
      this.errT -= dt;
      if (this.errT <= 0) {
        this.errT = 0.25 + m.rand() * 0.3;
        const settle = clamp(1.6 - this.seenFor * 0.6, 0.6, 1.6);
        this.errY = (m.rand() - 0.5) * 2 * skill.error * settle;
        this.errP = (m.rand() - 0.5) * 2 * skill.error * 0.7 * settle;
      }
      const aim = v3(target.body.x, target.body.y + eyeHeight(target.body) - (this.difficulty === "veteran" && s.pellets === 1 ? 0.2 : 0.5), target.body.z);
      wantYaw = yawTo(eye, aim) + this.errY;
      wantPitch = pitchTo(eye, aim) + this.errP;
      // combat strafing
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = 0.5 + m.rand(); this.strafe = m.rand() > 0.5 ? 1 : -1; }
      if (!next && !hurt) {
        const toX = (target.body.x - me.body.x) / (d || 1), toZ = (target.body.z - me.body.z) / (d || 1);
        const push = s.range < 12 ? 1 : d > s.range * 0.8 ? 0.5 : d < 4 ? -0.6 : 0;
        moveX = -toZ * this.strafe * 0.8 + toX * push;
        moveZ = toX * this.strafe * 0.8 + toZ * push;
      }
      if (d > 7 && s.pellets === 1) cmd.b |= BTN.ADS;
      const aligned = Math.abs(angleDiff(wantYaw, this.yaw)) < 0.08 + 0.5 / (d + 1);
      if (this.seenFor > skill.react && aligned && d < s.maxRange * 1.2) {
        this.burstT -= dt;
        if (this.burstT < -(1 - skill.burst) * 0.5) this.burstT = 0.2 + m.rand() * 0.5;
        this.fireToggle = !this.fireToggle;
        const auto = s.rpm > 400 && me.cur === 0 && s.pellets === 1 && s.mag > 15;
        if (auto ? this.burstT > 0 : this.fireToggle) cmd.b |= BTN.FIRE;
      }
      if (this.difficulty !== "recruit" && d > 12 && m.rand() < dt * 0.4) cmd.b |= BTN.CROUCH;
    } else if (next) {
      wantYaw = yawTo(me.body, next);
      if (distXZ(me.body, this.goal ?? next) > 7 && !blinded) cmd.b |= BTN.SPRINT;
    }

    const turn = skill.turn * dt * (target ? 1 : 0.8);
    this.yaw += clamp(angleDiff(wantYaw, this.yaw), -turn, turn);
    this.pitch += clamp(wantPitch - this.pitch, -turn, turn);
    cmd.yaw = this.yaw; cmd.pitch = this.pitch;

    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw);
    cmd.mz = clamp(-sn * moveX - cs * moveZ, -1, 1);
    cmd.mx = clamp(cs * moveX - sn * moveZ, -1, 1);

    if (me.ammo[me.cur] === 0) {
      const other = me.cur ? 0 : 1;
      if (target && me.ammo[other] > 0 && distXZ(target.body, me.body) < 12) cmd.b |= BTN.SWAP;
      else cmd.b |= BTN.RELOAD;
    } else if (!target && me.cur === 1 && (me.ammo[0] > 0 || me.reserve[0] > 0)) {
      if (me.swap <= 0) cmd.b |= BTN.SWAP;
    } else if (!target && me.ammo[me.cur] < s.mag * 0.4) cmd.b |= BTN.RELOAD;

    // unstick
    if (moveX || moveZ) {
      this.stuck = distXZ(me.body, this.last) < dt * 0.8 ? this.stuck + dt : 0;
      if (this.stuck > 0.5) { cmd.b |= BTN.JUMP; cmd.mx = m.rand() > 0.5 ? 1 : -1; }
      if (this.stuck > 1.4) { this.stuck = 0; this.goal = null; this.repath = 0; }
    }
    this.last = v3(me.body.x, me.body.y, me.body.z);
    return cmd;
  }
}
