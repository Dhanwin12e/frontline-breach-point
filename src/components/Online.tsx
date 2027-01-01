"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { OnlineSession, type Session, type SyncResponse } from "@/game/client/session";
import { MAP_INFO, MODES, type Difficulty, type ModeId } from "@/game/sim/match";
import type { MapId } from "@/game/sim/mapbuilder";
import MatchOptions, { type Options } from "./MatchOptions";
import { Button, Label, Screen } from "./ui";
import type { Profile } from "./types";

type Config = { map: MapId; mode: ModeId; difficulty: Difficulty; teamSize: number; bots: boolean };
type RoomRow = Config & { code: string; players: number; host: string; running: boolean };
type Lobby = { code: string; config: Config; running: boolean; isHost: boolean; you: number; playerId: number; members: { name: string; team: number; host: boolean; you: boolean }[] };

async function api<T>(body: object, url = "/api/rooms"): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error ?? "Request failed");
  return j as T;
}

export default function Online({ profile, onBack, onStart }: { profile: Profile; onBack: () => void; onStart: (s: Session) => void }) {
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [auth, setAuth] = useState<{ code: string; token: string } | null>(null);
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [opt, setOpt] = useState<Options>({ map: "ironyard", mode: "tdm", difficulty: "regular", teamSize: 4 });
  const [bots, setBots] = useState(true);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const launched = useRef(false);
  const loadout = profile.loadouts[profile.selected];
  const identity = { name: profile.name || "Operator", profileId: profile.id, loadout };

  const run = async (fn: () => Promise<void>) => {
    setError("");
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : "Request failed"); }
  };

  const launch = useCallback(async (l: Lobby, a: { code: string; token: string }) => {
    if (launched.current) return;
    launched.current = true;
    try {
      const first = await api<SyncResponse>({ ...a, cmds: [], since: 0 }, "/api/rooms/sync");
      onStart(new OnlineSession(a.code, a.token, l.config, loadout, first));
    } catch (e) {
      launched.current = false;
      setError(e instanceof Error ? e.message : "Could not join the match");
    }
  }, [loadout, onStart]);

  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        if (auth) {
          const l = await api<Lobby>({ action: "lobby", ...auth });
          if (stop) return;
          setLobby(l);
          if (l.running && l.playerId) void launch(l, auth);
        } else {
          const j = await (await fetch("/api/rooms")).json();
          if (!stop) setRooms(j.rooms);
        }
      } catch (e) {
        if (!stop) { setError(e instanceof Error ? e.message : "Connection lost"); setAuth(null); setLobby(null); }
      }
    };
    void poll();
    const t = setInterval(poll, 1200);
    return () => { stop = true; clearInterval(t); };
  }, [auth, launch]);

  const create = () => run(async () => setAuth(await api({ action: "create", ...identity, config: { ...opt, bots } })));
  const join = (c: string) => run(async () => setAuth(await api({ action: "join", code: c, ...identity })));
  const leave = () => run(async () => {
    const a = auth;
    setAuth(null); setLobby(null);
    if (a) await api({ action: "leave", ...a });
  });

  if (auth && lobby) {
    const teams = MODES[lobby.config.mode].teams;
    return (
      <Screen title={`Lobby ${lobby.code}`} sub={`${MODES[lobby.config.mode].name} · ${MAP_INFO.find((m) => m.id === lobby.config.map)?.name} · ${lobby.config.bots ? `bots fill to ${lobby.config.teamSize * 2} (${lobby.config.difficulty})` : "players only"}`} onBack={leave}
        actions={lobby.isHost ? <Button variant="primary" className="text-2xl !px-10" onClick={() => run(async () => { await api({ action: "start", ...auth }); })}>Start match ▸</Button> : <div className="font-display text-xl text-slate-400">Waiting for the host…</div>}>
        {error && <p className="text-red-400 mb-2">{error}</p>}
        <p className="text-sm text-slate-400 mb-4">Share the code <b className="text-amber-hud text-lg tracking-widest">{lobby.code}</b> with anyone who can open this site.</p>
        <div className={`grid gap-4 max-w-4xl ${teams ? "md:grid-cols-2" : ""}`}>
          {(teams ? [0, 1] : [-1]).map((t) => (
            <div key={t} className="panel p-4">
              <Label>{t < 0 ? "Players" : t === 0 ? "Vanguard" : "Nightfall"}</Label>
              {lobby.members.filter((m) => t < 0 || m.team === t).map((m, i) => (
                <div key={i} className={`py-1 px-2 font-display text-xl ${m.you ? "bg-white/10" : ""}`}>{m.name} {m.host && <span className="text-amber-hud text-sm">HOST</span>}</div>
              ))}
              {t >= 0 && lobby.you !== t && <Button className="mt-2" onClick={() => run(async () => { await api({ action: "team", ...auth, team: t }); })}>Switch here</Button>}
            </div>
          ))}
        </div>
      </Screen>
    );
  }

  return (
    <Screen title="Multiplayer" sub="Server-authoritative lobbies running on this site's server" onBack={onBack}>
      {error && <p className="text-red-400 mb-2">{error}</p>}
      <div className="h-full overflow-y-auto grid lg:grid-cols-[1fr_2fr] gap-6 content-start">
        <section className="panel p-4 flex flex-col gap-3 self-start">
          <Label>Join by code</Label>
          <div className="flex gap-2">
            <input type="text" value={code} maxLength={5} placeholder="CODE" className="uppercase tracking-widest w-32 font-display text-2xl" onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <Button onClick={() => join(code)} disabled={code.length < 5}>Join</Button>
          </div>
          <Label>Open lobbies</Label>
          {!rooms.length && <p className="text-sm text-slate-500">No lobbies yet. Create one.</p>}
          {rooms.map((r) => (
            <div key={r.code} className="flex items-center gap-2 bg-white/5 p-2">
              <div className="flex-1">
                <div className="font-display text-lg leading-tight">{r.host}&apos;s {MODES[r.mode].name}</div>
                <div className="text-xs text-slate-400">{MAP_INFO.find((m) => m.id === r.map)?.name} · {r.players}/{r.teamSize * 2} players · {r.running ? "in match" : "in lobby"}</div>
              </div>
              <Button onClick={() => join(r.code)} disabled={r.players >= r.teamSize * 2}>Join</Button>
            </div>
          ))}
        </section>
        <section className="flex flex-col gap-4">
          <MatchOptions value={opt} onChange={setOpt} />
          <div className="flex gap-3 items-center flex-wrap">
            <Button active={bots} onClick={() => setBots(!bots)}>Bot backfill: {bots ? "on" : "off"}</Button>
            <Button variant="primary" className="text-xl" onClick={create}>Create lobby</Button>
          </div>
        </section>
      </div>
    </Screen>
  );
}
