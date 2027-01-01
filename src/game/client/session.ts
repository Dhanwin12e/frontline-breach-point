import type { Loadout } from "../sim/loadout";
import { Match, type GameEvent, type MatchConfig, type Player, type Snapshot } from "../sim/match";
import { moveBody, type Body, type Cmd } from "../sim/world";

export interface Session {
  readonly online: boolean;
  readonly match: Match;
  readonly myId: number;
  /** The locally simulated (offline) or predicted (online) player. */
  me(): Player;
  tick(cmd: Cmd): GameEvent[];
  snapshot(): Snapshot;
  respawnIn(): number;
  setLoadout(l: Loadout): void;
  error: string | null;
  dispose(): void;
}

export type OfflineOptions = MatchConfig & { teamSize: number; team: number };

export class LocalSession implements Session {
  readonly online = false;
  readonly match: Match;
  readonly myId: number;
  error = null;
  private seq = 0;

  constructor(o: OfflineOptions, loadout: Loadout, name: string) {
    this.match = new Match(o);
    const me = this.match.addPlayer(name, loadout, o.team, false);
    this.myId = me.id;
    if (this.match.teams) {
      for (let i = 1; i < o.teamSize; i++) this.match.addBot(o.team);
      for (let i = 0; i < o.teamSize; i++) this.match.addBot(1 - o.team);
    } else for (let i = 1; i < o.teamSize * 2; i++) this.match.addBot(0);
  }
  me() { return this.match.players.get(this.myId)!; }
  tick(cmd: Cmd) {
    this.match.applyCommand(this.me(), cmd);
    this.match.step(cmd.dt);
    const out = this.match.events.filter((e) => e.seq > this.seq);
    if (out.length) this.seq = out[out.length - 1].seq;
    return out;
  }
  snapshot() { return this.match.snapshot(); }
  respawnIn() { return Math.max(0, this.me().respawn); }
  setLoadout(l: Loadout) { this.me().next = l; }
  dispose() {}
}

export type SelfState = {
  id: number; body: Body; ack: number; ammo: [number, number]; reserve: [number, number]; cur: 0 | 1; reload: number; swap: number;
  lethals: number; tacticals: number; respawn: number; flash: number; hp: number; alive: boolean; loadout: Loadout;
};
export type SyncResponse = { snap: Snapshot; events: GameEvent[]; self: SelfState; error?: string };

export class OnlineSession implements Session {
  readonly online = true;
  /** Shadow copy running the same code as the server, used only for prediction. */
  readonly match: Match;
  readonly myId: number;
  error: string | null = null;
  private player: Player;
  private snap: Snapshot;
  private pending: Cmd[] = [];
  private unsent: Cmd[] = [];
  private incoming: GameEvent[] = [];
  private since = 0;
  private seq = 0;
  private respawn = 0;
  private inFlight = false;
  private lastSend = 0;
  private closed = false;
  private failures = 0;
  private history: { at: number; snap: Snapshot }[] = [];

  constructor(private code: string, private token: string, config: MatchConfig, loadout: Loadout, first: SyncResponse) {
    this.match = new Match(config);
    this.match.players.clear();
    this.player = this.match.addPlayer("me", loadout, 0, false);
    this.match.players.delete(this.player.id);
    this.player.id = this.myId = first.self.id;
    this.match.players.set(this.myId, this.player);
    this.snap = first.snap;
    this.apply(first);
    this.since = first.events.length ? first.events[first.events.length - 1].seq : 0;
    this.incoming = [];
  }

  me() { return this.player; }
  respawnIn() { return this.respawn; }

  tick(cmd: Cmd) {
    const c: Cmd = { ...cmd, seq: ++this.seq, vt: this.snap.t - 0.05 };
    this.match.phase = this.snap.phase;
    const before = this.match.events.length ? this.match.events[this.match.events.length - 1].seq : 0;
    this.match.time += c.dt;
    this.match.applyCommand(this.player, { ...c, vt: undefined });
    this.match.grenades.length = 0;
    const predicted = this.match.events.filter((e) => e.seq > before);
    this.pending.push(c);
    this.unsent.push(c);
    if (this.pending.length > 240) this.pending.shift();
    if (!this.inFlight && performance.now() - this.lastSend > 45) void this.send();
    const out = [...predicted, ...this.incoming];
    this.incoming = [];
    return out;
  }

  private async send() {
    this.inFlight = true;
    this.lastSend = performance.now();
    const cmds = this.unsent.splice(0, 30);
    try {
      const res = await fetch("/api/rooms/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: this.code, token: this.token, cmds, since: this.since }) });
      const data = (await res.json()) as SyncResponse;
      if (!res.ok) throw new Error(data.error ?? "Connection lost");
      if (!this.closed) this.apply(data);
      this.failures = 0;
    } catch (e) {
      if (++this.failures > 20) this.error = e instanceof Error ? e.message : "Connection lost";
    }
    this.inFlight = false;
  }

  private apply(d: SyncResponse) {
    if (!d.snap) return;
    this.snap = d.snap;
    this.history.push({ at: performance.now(), snap: d.snap });
    if (this.history.length > 30) this.history.shift();
    for (const e of d.events) {
      this.since = Math.max(this.since, e.seq);
      if ((e.k === "shot" || e.k === "reload" || e.k === "throw") && e.p === this.myId) continue;
      this.incoming.push(e);
    }
    const s = d.self, p = this.player;
    this.respawn = s.respawn;
    p.team = d.snap.players.find((x) => x.id === s.id)?.team ?? p.team;
    const wasDead = !p.alive;
    p.alive = s.alive; p.hp = s.hp; p.flash = s.flash;
    p.lethals = s.lethals; p.tacticals = s.tacticals;
    if (JSON.stringify(p.loadout) !== JSON.stringify(s.loadout)) this.match.setLoadout(p, s.loadout);
    this.pending = this.pending.filter((c) => c.seq! > s.ack);
    const firing = this.pending.some((c) => c.b & 1);
    if (!firing || wasDead) { p.ammo = s.ammo; p.reserve = s.reserve; p.reload = s.reload; }
    if (wasDead && s.alive) { p.cur = s.cur; p.swap = s.swap; p.cooldown = 0; }
    // reconcile: rewind to the server position, then replay unacknowledged input
    const predicted = p.body;
    const body = { ...s.body };
    const speed = p.stats[p.cur].move * (p.loadout.perk === "lightweight" ? 1.07 : 1);
    if (s.alive) for (const c of this.pending) moveBody(this.match.world, body, c, speed);
    const err = Math.hypot(body.x - predicted.x, body.y - predicted.y, body.z - predicted.z);
    if (err > 0.05 || wasDead || !s.alive) p.body = body;
  }

  /** Remote entities are rendered slightly in the past, interpolated between server snapshots. */
  snapshot(): Snapshot {
    const at = performance.now() - 110, h = this.history;
    let i = h.length - 1;
    while (i > 0 && h[i - 1].at > at) i--;
    const b = h[i], a = h[Math.max(0, i - 1)];
    const t = b.at === a.at ? 1 : Math.max(0, Math.min(1, (at - a.at) / (b.at - a.at)));
    const prev = new Map(a.snap.players.map((p) => [p.id, p]));
    return {
      ...this.snap,
      players: this.snap.players.map((latest) => {
        const n = b.snap.players.find((p) => p.id === latest.id) ?? latest, o = prev.get(latest.id) ?? n;
        const jump = Math.hypot(n.x - o.x, n.z - o.z) > 3;
        const k = jump ? 1 : t;
        let dy = n.yaw - o.yaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        return { ...latest, x: o.x + (n.x - o.x) * k, y: o.y + (n.y - o.y) * k, z: o.z + (n.z - o.z) * k, yaw: o.yaw + dy * k, pitch: o.pitch + (n.pitch - o.pitch) * k };
      }),
    };
  }

  setLoadout(l: Loadout) {
    void fetch("/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "loadout", code: this.code, token: this.token, loadout: l }) });
  }

  dispose() {
    this.closed = true;
    void fetch("/api/rooms", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "leave", code: this.code, token: this.token }), keepalive: true });
  }
}
