"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "@/game/client/audio";
import { Game, type Hud } from "@/game/client/game";
import type { Session } from "@/game/client/session";
import HudView, { Scoreboard } from "./Hud";
import SettingsPanel from "./SettingsPanel";
import { Button } from "./ui";
import type { Profile, Update } from "./types";

declare global { interface Window { __game?: Game } }

export default function GameScreen({ session, profile, update, onExit }: { session: Session; profile: Profile; update: Update; onExit: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const minimap = useRef<HTMLCanvasElement | null>(null);
  const [progress, setProgress] = useState<[number, string]>([0, "Starting"]);
  const [hud, setHud] = useState<Hud | null>(null);
  const [paused, setPaused] = useState(false);
  const [options, setOptions] = useState(false);
  const [result, setResult] = useState<Hud | null>(null);
  const [failed, setFailed] = useState("");
  const settings = profile.settings;
  const initial = useRef(profile);
  const ready = progress[0] >= 1;

  const pause = useCallback(() => {
    if (!game.current) return;
    // Controller Start toggles the menu.
    if (game.current.paused && game.current.input.usingPad) { game.current.paused = false; setPaused(false); return; }
    game.current.paused = true;
    setPaused(true);
    document.exitPointerLock?.();
  }, []);

  useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 w-full h-full block";
    host.current!.appendChild(canvas);
    let cancelled = false;
    // Deferred one tick so React's development double-mount never builds two engines.
    const timer = setTimeout(() => {
      if (cancelled) return;
      try {
        const g = new Game({
          canvas, session, settings: initial.current.settings,
          onHud: setHud,
          onPause: pause,
          onProgress: (f, label) => setProgress([f, label]),
          onOver: (h) => {
            setResult(h);
            setPaused(false);
            const row = h.rows.find((r) => r.me);
            if (!session.online && row) {
              void fetch("/api/matches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profileId: initial.current.id, mode: h.mode, map: session.match.config.map, kills: row.kills, deaths: row.deaths, score: row.score, result: h.winner }) });
            }
          },
        });
        game.current = g;
        window.__game = g;
        g.setMinimap(minimap.current);
        g.load().catch((e) => { console.error(e); setFailed(String(e?.message ?? e)); });
      } catch (e) {
        console.error(e);
        setFailed(`The game could not start. Enable hardware acceleration or try a recent Chrome, Edge or Firefox. (${e instanceof Error ? e.message : e})`);
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      game.current?.dispose();
      game.current = null;
      canvas.remove();
    };
  }, [session, pause]);

  const applied = useRef(settings);
  useEffect(() => {
    if (ready && applied.current !== settings) { applied.current = settings; game.current?.applySettings(settings); }
  }, [settings, ready]);

  const resume = () => {
    const g = game.current;
    if (!g) return;
    audio.unlock();
    g.paused = false;
    setPaused(false);
    setOptions(false);
    g.input.lock();
  };

  const setMini = useCallback((c: HTMLCanvasElement | null) => { minimap.current = c; game.current?.setMinimap(c); }, []);

  return (
    <div className="fixed inset-0 bg-black">
      <div ref={host} className="absolute inset-0" />
      {hud && ready && !result && <HudView h={hud} settings={settings} minimap={setMini} />}

      {ready && hud && !hud.locked && !paused && !result && (
        <button type="button" onClick={resume} className="absolute inset-0 grid place-items-end justify-center pb-32 cursor-pointer">
          <span className="panel clip-tab px-8 py-3 font-display font-bold text-2xl tracking-widest animate-pulse">CLICK TO TAKE CONTROL</span>
        </button>
      )}

      {(!ready || failed) && (
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(/images/${session.match.config.map}.jpg)` }}>
          <div className="absolute inset-0 bg-black/70 flex flex-col justify-end p-8 md:p-16 gap-3">
            <h1 className="font-display font-extrabold text-5xl uppercase">{session.match.map.name}</h1>
            <p className="text-slate-300">{session.match.map.tagline}</p>
            {failed ? (
              <div className="flex gap-4 items-center"><p className="text-red-400">{failed}</p><Button onClick={onExit}>Back to menu</Button></div>
            ) : (
              <>
                <div className="h-1.5 bg-white/15 max-w-2xl"><div className="h-full bg-amber-hud transition-all" style={{ width: `${progress[0] * 100}%` }} /></div>
                <div className="font-display tracking-[0.3em] text-sm uppercase text-slate-400">{progress[1]}…</div>
              </>
            )}
          </div>
        </div>
      )}

      {paused && !result && (
        <div className="absolute inset-0 bg-black/75 screen-in overflow-y-auto p-6 md:p-12">
          <h2 className="font-display font-extrabold text-5xl mb-1">PAUSED</h2>
          <p className="text-slate-400 mb-5">{session.online ? "Online match: the action continues while this menu is open." : "The match is frozen."}</p>
          <div className="flex flex-wrap gap-2 mb-6">
            <Button variant="primary" onClick={resume}>Resume</Button>
            <Button active={options} onClick={() => setOptions(!options)}>Settings</Button>
            <Button variant="danger" onClick={onExit}>Leave match</Button>
          </div>
          {options ? (
            <SettingsPanel settings={settings} onChange={(s) => update((p) => ({ ...p, settings: s }))} />
          ) : (
            <div className="grid lg:grid-cols-[260px_1fr] gap-6 max-w-5xl">
              <div>
                <h3 className="font-display uppercase tracking-widest text-amber-hud text-xs mb-2">Loadout (applies on respawn)</h3>
                <div className="flex flex-col gap-1">
                  {profile.loadouts.map((l, i) => (
                    <Button key={i} active={i === profile.selected} className="text-left" onClick={() => { update((p) => ({ ...p, selected: i })); game.current?.setLoadout(l); }}>{l.name}</Button>
                  ))}
                </div>
              </div>
              {hud && <Scoreboard rows={hud.rows} teams={hud.mode !== "ffa"} myScore={hud.myScore} enemyScore={hud.enemyScore} />}
            </div>
          )}
        </div>
      )}

      {result && (
        <div className="absolute inset-0 bg-black/80 screen-in overflow-y-auto p-6 md:p-12 flex flex-col items-center gap-4">
          <h2 className={`font-display font-extrabold text-7xl ${result.winner === "win" ? "text-amber-hud" : result.winner === "loss" ? "text-red-500" : "text-slate-200"}`}>
            {result.winner === "win" ? "VICTORY" : result.winner === "loss" ? "DEFEAT" : "DRAW"}
          </h2>
          <p className="font-display tracking-[0.3em] uppercase text-slate-400">{result.modeName} · {session.match.map.name}</p>
          <div className="w-[min(720px,100%)]"><Scoreboard rows={result.rows} teams={result.mode !== "ffa"} myScore={result.myScore} enemyScore={result.enemyScore} /></div>
          <Button variant="primary" className="text-2xl !px-10" onClick={onExit}>Continue</Button>
        </div>
      )}
      {hud?.error && !result && (
        <div className="absolute inset-x-0 top-1/3 mx-auto w-fit panel p-6 text-center">
          <p className="text-red-400 mb-3">{hud.error}</p>
          <Button onClick={onExit}>Back to menu</Button>
        </div>
      )}
    </div>
  );
}
