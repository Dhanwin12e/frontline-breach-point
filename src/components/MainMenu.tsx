"use client";

import { audio } from "@/game/client/audio";
import { WEAPONS } from "@/game/sim/weapons";
import type { Career, Profile, ScreenId, Update } from "./types";

const ITEMS: { id: ScreenId; label: string; sub: string }[] = [
  { id: "play", label: "Play", sub: "Offline operations against AI" },
  { id: "online", label: "Multiplayer", sub: "Lobbies on this server" },
  { id: "loadouts", label: "Loadouts & Gunsmith", sub: "Build your weapons" },
  { id: "operators", label: "Operators", sub: "Choose your character" },
  { id: "settings", label: "Settings", sub: "Graphics, controls, audio" },
];

export default function MainMenu({ profile, update, career, go }: { profile: Profile; update: Update; career: Career | null; go: (s: ScreenId) => void }) {
  const l = profile.loadouts[profile.selected];
  return (
    <div className="screen-in relative z-10 h-screen flex flex-col justify-between p-6 md:p-12 overflow-y-auto">
      <div>
        <div className="font-display text-amber-hud tracking-[0.55em] text-sm">MULTIPLAYER COMBAT</div>
        <h1 className="font-display font-extrabold text-6xl md:text-8xl leading-[0.85] tracking-tight">FRONTLINE</h1>
        <div className="font-display text-2xl tracking-[0.6em] text-slate-300">BREACH POINT</div>
      </div>
      <nav className="flex flex-col gap-1 w-full max-w-md my-6">
        {ITEMS.map((it, i) => (
          <button
            key={it.id}
            type="button"
            onPointerEnter={() => audio.hover()}
            onClick={() => { audio.unlock(); audio.select(); go(it.id); }}
            className="group clip-tab text-left px-5 py-2 border-l-4 border-transparent hover:border-amber-hud hover:bg-white/10 transition-all cursor-pointer"
            style={{ animationDelay: `${i * 50}ms` }}
          >
            <div className="font-display font-bold uppercase text-3xl md:text-4xl group-hover:translate-x-2 transition-transform">{it.label}</div>
            <div className="text-xs text-slate-400 group-hover:translate-x-2 transition-transform">{it.sub}</div>
          </button>
        ))}
      </nav>
      <footer className="flex flex-wrap gap-3 items-stretch text-sm">
        <label className="panel clip-tab px-4 py-2">
          <div className="text-[10px] uppercase tracking-widest text-slate-400">Callsign</div>
          <input
            className="!bg-transparent !border-0 !p-0 font-display font-bold text-xl w-40 outline-none"
            type="text"
            value={profile.name}
            maxLength={16}
            onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
          />
        </label>
        <div className="panel clip-tab px-4 py-2">
          <div className="text-[10px] uppercase tracking-widest text-slate-400">Active loadout</div>
          <div className="font-display font-bold text-xl">{l.name} · {WEAPONS[l.primary].name}</div>
        </div>
        {career && (
          <div className="panel clip-tab px-4 py-2 flex gap-5">
            {[["Matches", career.matches], ["Wins", career.wins], ["Kills", career.kills], ["K/D", (career.kills / Math.max(1, career.deaths)).toFixed(2)]].map(([k, v]) => (
              <div key={k}>
                <div className="text-[10px] uppercase tracking-widest text-slate-400">{k}</div>
                <div className="font-display font-bold text-xl">{v}</div>
              </div>
            ))}
          </div>
        )}
      </footer>
    </div>
  );
}
