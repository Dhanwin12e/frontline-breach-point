"use client";

import { DIFFICULTIES, MAP_INFO, MODES, type Difficulty, type ModeId } from "@/game/sim/match";
import type { MapId } from "@/game/sim/mapbuilder";
import { audio } from "@/game/client/audio";
import { Button, Label } from "./ui";

export type Options = { map: MapId; mode: ModeId; difficulty: Difficulty; teamSize: number };

export default function MatchOptions({ value, onChange }: { value: Options; onChange: (v: Options) => void }) {
  const set = (p: Partial<Options>) => onChange({ ...value, ...p });
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Label>Map</Label>
        <div className="grid grid-cols-2 gap-3">
          {MAP_INFO.map((m) => (
            <button key={m.id} type="button" onClick={() => { audio.unlock(); audio.select(); set({ map: m.id }); }}
              className={`relative h-32 md:h-44 overflow-hidden text-left border-2 cursor-pointer transition ${value.map === m.id ? "border-amber-hud" : "border-white/10 opacity-60 hover:opacity-100"}`}>
              <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(/images/${m.id}.jpg)` }} />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black to-transparent p-3 pt-8">
                <div className="font-display font-extrabold text-2xl uppercase">{m.name}</div>
                <div className="text-xs text-slate-300">{m.tagline}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
      <div>
        <Label>Game mode</Label>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {(Object.keys(MODES) as ModeId[]).map((id) => (
            <button key={id} type="button" onClick={() => { audio.unlock(); audio.select(); set({ mode: id }); }}
              className={`clip-tab text-left p-3 cursor-pointer transition ${value.mode === id ? "bg-amber-hud text-black" : "panel hover:bg-white/10"}`}>
              <div className="font-display font-bold uppercase text-xl leading-tight">{MODES[id].name}</div>
              <div className={`text-xs mt-1 ${value.mode === id ? "text-black/75" : "text-slate-400"}`}>{MODES[id].desc}</div>
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-8">
        <div>
          <Label>Bot skill</Label>
          <div className="flex gap-1">{DIFFICULTIES.map((d) => <Button key={d} active={value.difficulty === d} onClick={() => set({ difficulty: d })}>{d}</Button>)}</div>
        </div>
        <div>
          <Label>{MODES[value.mode].teams ? "Team size" : "Combatants"}</Label>
          <div className="flex gap-1">{[2, 3, 4, 5, 6].map((n) => <Button key={n} active={value.teamSize === n} onClick={() => set({ teamSize: n })}>{MODES[value.mode].teams ? `${n}v${n}` : n * 2}</Button>)}</div>
        </div>
      </div>
    </div>
  );
}
