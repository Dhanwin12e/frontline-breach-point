import { randomBytes } from "node:crypto";
import { db } from "@/db";
import { matchResults } from "@/db/schema";
import { sanitizeLoadout, type Loadout } from "@/game/sim/loadout";
import { DIFFICULTIES, MAPS, Match, MODES, type Difficulty, type ModeId } from "@/game/sim/match";
import type { MapId } from "@/game/sim/mapbuilder";
import type { Cmd } from "@/game/sim/world";

/**
 * Authoritative game rooms held in the memory of this Node process. Clients send
 * inputs only; movement, shooting, damage and scoring are all decided here.
 */
type Member = { token: string; name: string; profileId: string; loadout: Loadout; team: 0 | 1; playerId: number; seen: number; ack: number; budget: number; last: number };
export type Config = { map: MapId; mode: ModeId; difficulty: Difficulty; teamSize: number; bots: boolean };
type Room = { code: string; config: Config; host: string; members: Map<string, Member>; match: Match | null; timer: ReturnType<typeof setInterval> | null; last: number; created: number; recorded: boolean; overAt: number };

const store = globalThis as typeof globalThis & { __frontlineRooms?: Map<string, Room>; __frontlineSweep?: ReturnType<typeof setInterval> };
const rooms: Map<string, Room> = (store.__frontlineRooms ??= new Map<string, Room>());
store.__frontlineSweep ??= setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    for (const m of room.members.values()) if (now - m.seen > 20000) removeMember(room, m);
    if (!room.members.size) destroy(room);
  }
}, 4000);
store.__frontlineSweep.unref?.();

export class RoomError extends Error {}

function destroy(room: Room) {
  if (room.timer) clearInterval(room.timer);
  rooms.delete(room.code);
}

function removeMember(room: Room, m: Member) {
  room.members.delete(m.token);
  if (room.match && m.playerId) {
    const p = room.match.players.get(m.playerId);
    room.match.players.delete(m.playerId);
    if (p && room.config.bots) room.match.addBot(p.team);
  }
  if (room.host === m.token) room.host = room.members.keys().next().value ?? "";
  if (!room.members.size) destroy(room);
}

export function parseConfig(c: Partial<Config> | undefined): Config {
  return {
    map: c?.map && Object.hasOwn(MAPS, c.map) ? c.map : "maple",
    mode: c?.mode && Object.hasOwn(MODES, c.mode) ? c.mode : "tdm",
    difficulty: DIFFICULTIES.includes(c?.difficulty as Difficulty) ? c!.difficulty! : "regular",
    teamSize: Math.max(1, Math.min(6, Math.floor(Number(c?.teamSize) || 4))),
    bots: c?.bots !== false,
  };
}

function member(name: unknown, profileId: unknown, loadout: unknown, team: 0 | 1): Member {
  return {
    token: randomBytes(18).toString("hex"), name: String(name || "Operator").slice(0, 16), profileId: String(profileId || "").slice(0, 64),
    loadout: sanitizeLoadout(loadout), team, playerId: 0, seen: Date.now(), ack: 0, budget: 0.25, last: Date.now(),
  };
}

export function listRooms() {
  return [...rooms.values()].map((r) => ({ code: r.code, ...r.config, players: r.members.size, host: r.members.get(r.host)?.name ?? "", running: !!r.match }));
}

export function createRoom(body: { name?: unknown; profileId?: unknown; loadout?: unknown; config?: Partial<Config> }) {
  if (rooms.size >= 12) throw new RoomError("The server is full. Join an existing lobby.");
  let code = "";
  do { code = randomBytes(3).toString("hex").slice(0, 5).toUpperCase(); } while (rooms.has(code));
  const m = member(body.name, body.profileId, body.loadout, 0);
  rooms.set(code, { code, config: parseConfig(body.config), host: m.token, members: new Map([[m.token, m]]), match: null, timer: null, last: 0, created: Date.now(), recorded: false, overAt: 0 });
  return { code, token: m.token };
}

function get(code: unknown, token: unknown) {
  const room = rooms.get(String(code ?? "").toUpperCase());
  if (!room) throw new RoomError("Lobby not found.");
  const m = room.members.get(String(token));
  if (!m) throw new RoomError("You are no longer in this lobby.");
  m.seen = Date.now();
  return { room, m };
}

export function joinRoom(body: { code?: unknown; name?: unknown; profileId?: unknown; loadout?: unknown }) {
  const room = rooms.get(String(body.code ?? "").toUpperCase());
  if (!room) throw new RoomError("Lobby not found.");
  if (room.members.size >= room.config.teamSize * 2) throw new RoomError("That lobby is full.");
  const counts = [0, 0];
  for (const x of room.members.values()) counts[x.team]++;
  const m = member(body.name, body.profileId, body.loadout, counts[0] <= counts[1] ? 0 : 1);
  room.members.set(m.token, m);
  if (room.match) addToMatch(room, m);
  return { code: room.code, token: m.token };
}

export function lobby(code: unknown, token: unknown) {
  const { room, m } = get(code, token);
  return {
    code: room.code, config: room.config, running: !!room.match, isHost: room.host === m.token, you: m.team, playerId: m.playerId,
    members: [...room.members.values()].map((x) => ({ name: x.name, team: x.team, host: x.token === room.host, you: x.token === m.token })),
  };
}

export function setTeam(code: unknown, token: unknown, team: unknown) {
  const { room, m } = get(code, token);
  if (!room.match) m.team = team === 1 ? 1 : 0;
}
export function setLoadout(code: unknown, token: unknown, loadout: unknown) {
  const { room, m } = get(code, token);
  m.loadout = sanitizeLoadout(loadout, m.loadout);
  const p = room.match?.players.get(m.playerId);
  if (p) p.next = m.loadout;
}
export function leave(code: unknown, token: unknown) {
  const { room, m } = get(code, token);
  removeMember(room, m);
}

function addToMatch(room: Room, m: Member) {
  const match = room.match!;
  if (room.config.bots) {
    const bot = [...match.players.values()].find((p) => p.bot && (!match.teams || p.team === m.team));
    if (bot) match.players.delete(bot.id);
  }
  m.playerId = match.addPlayer(m.name, m.loadout, m.team, false).id;
  m.ack = 0;
}

export function start(code: unknown, token: unknown) {
  const { room, m } = get(code, token);
  if (room.host !== m.token) throw new RoomError("Only the host can start the match.");
  if (room.match && room.match.phase !== "over") return;
  if (!room.config.bots && room.members.size < 2) throw new RoomError("Need at least two players, or enable bot backfill.");
  if (room.timer) clearInterval(room.timer);
  const match = (room.match = new Match(room.config));
  room.recorded = false;
  for (const x of room.members.values()) { x.playerId = match.addPlayer(x.name, x.loadout, x.team, false).id; x.ack = 0; x.budget = 0.25; x.last = Date.now(); }
  if (room.config.bots) {
    const size = room.config.teamSize;
    if (match.teams) for (const team of [0, 1]) for (let i = [...match.players.values()].filter((p) => p.team === team).length; i < size; i++) match.addBot(team);
    else for (let i = match.players.size; i < size * 2; i++) match.addBot(0);
  }
  room.last = performance.now();
  room.timer = setInterval(() => {
    const now = performance.now();
    let dt = Math.min(0.25, (now - room.last) / 1000);
    room.last = now;
    while (dt > 0.001) { const s = Math.min(dt, 1 / 30); match.step(s); dt -= s; }
    if (match.phase === "over" && !room.recorded) {
      room.recorded = true;
      room.overAt = Date.now();
      void record(room, match);
    }
    // return to the lobby a little after the results
    if (room.recorded && Date.now() - room.overAt > 12000) {
      clearInterval(room.timer!);
      room.timer = null;
      room.match = null;
      for (const x of room.members.values()) x.playerId = 0;
    }
  }, 1000 / 30);
}

async function record(room: Room, match: Match) {
  for (const m of room.members.values()) {
    const p = match.players.get(m.playerId);
    if (!p || m.profileId.length < 16) continue;
    const won = match.winner < 0 ? "draw" : match.winner === (match.teams ? p.team : p.id) ? "win" : "loss";
    await db.insert(matchResults).values({ profileId: m.profileId, mode: room.config.mode, map: room.config.map, online: true, kills: p.kills, deaths: p.deaths, score: p.score, result: won }).catch((e: unknown) => console.error(e));
  }
}

const finite = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function sync(body: { code?: unknown; token?: unknown; cmds?: Cmd[]; since?: unknown }) {
  const { room, m } = get(body.code, body.token);
  const match = room.match;
  const p = match?.players.get(m.playerId);
  if (!match || !p) throw new RoomError("Match is not running.");
  // A client may only simulate as much time as has really passed.
  const now = Date.now();
  m.budget = Math.min(0.5, m.budget + (now - m.last) / 1000);
  m.last = now;
  for (const raw of Array.isArray(body.cmds) ? body.cmds.slice(0, 40) : []) {
    const seq = finite(raw.seq);
    if (seq <= m.ack) continue;
    m.ack = seq;
    const dt = Math.max(0, Math.min(0.05, finite(raw.dt)));
    if (dt > m.budget) continue;
    m.budget -= dt;
    match.applyCommand(p, { dt, mx: finite(raw.mx), mz: finite(raw.mz), yaw: finite(raw.yaw), pitch: finite(raw.pitch), b: finite(raw.b) | 0, vt: finite(raw.vt) || undefined });
  }
  const since = finite(body.since);
  return {
    snap: match.snapshot(),
    events: match.events.filter((e) => e.seq > since),
    self: {
      id: p.id, body: p.body, ack: m.ack, ammo: p.ammo, reserve: p.reserve, cur: p.cur, reload: p.reload, swap: p.swap, lethals: p.lethals,
      tacticals: p.tacticals, respawn: Math.max(0, p.respawn), flash: p.flash, hp: p.hp, alive: p.alive, loadout: p.loadout,
    },
  };
}
