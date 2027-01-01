"use client";

import { useState } from "react";
import { audio } from "@/game/client/audio";
import { DEFAULT_LOADOUTS, LETHALS, PERKS, sanitizeLoadout, TACTICALS, type Loadout } from "@/game/sim/loadout";
import { allowed, ATT_BY_ID, ATTACHMENTS, computeStats, SLOT_LABEL, WEAPONS, type Build, type Slot, type Stats, type WeaponId } from "@/game/sim/weapons";
import PreviewCanvas from "./PreviewCanvas";
import { Button, Label, Screen, StatBar } from "./ui";
import type { Profile, Update } from "./types";

const bars = (s: Stats): [string, number][] => [
  ["Damage", (s.damage * s.pellets * 100) / 160],
  ["Fire rate", s.rpm / 10],
  ["Range", Math.sqrt(s.range / 130) * 100],
  ["Accuracy", 100 - Math.sqrt(s.adsSpread) * 420],
  ["Control", 100 - s.recoilV * 1500],
  ["Handling", 115 - s.ads * 220],
  ["Mobility", (s.move - 0.75) * 250],
];

export default function Loadouts({ profile, update, onBack }: { profile: Profile; update: Update; onBack: () => void }) {
  const [smith, setSmith] = useState<"primary" | "secondary" | null>(null);
  const [slot, setSlot] = useState<Slot>("optic");
  const index = profile.selected;
  const l = profile.loadouts[index];
  const set = (patch: Partial<Loadout>) => update((p) => ({ ...p, loadouts: p.loadouts.map((x, i) => (i === p.selected ? sanitizeLoadout({ ...x, ...patch }, x) : x)) }));

  if (smith) {
    const id = l[smith];
    const key = smith === "primary" ? "primaryBuild" : "secondaryBuild";
    const build: Build = l[key];
    const wp = WEAPONS[id];
    const stats = computeStats(id, build), base = computeStats(id, {});
    const baseBars = bars(base);
    const active = wp.slots.includes(slot) ? slot : wp.slots[0];
    const fit = (att?: string) => {
      const next = { ...build };
      if (att) next[active] = att; else delete next[active];
      audio.swap();
      set({ [key]: next });
    };
    return (
      <Screen title="Gunsmith" sub={`${wp.name} · ${wp.category}`} onBack={() => setSmith(null)} actions={<Button onClick={() => set({ [key]: {} })}>Strip attachments</Button>}>
        <div className="h-full grid grid-cols-1 md:grid-cols-[230px_1fr_260px] gap-4 min-h-0 overflow-y-auto md:overflow-hidden">
          <div className="flex md:flex-col flex-wrap gap-1 md:overflow-y-auto">
            {wp.slots.map((s) => (
              <button key={s} type="button" onClick={() => { audio.select(); setSlot(s); }} className={`clip-tab text-left px-3 py-2 cursor-pointer ${active === s ? "bg-amber-hud text-black" : "panel hover:bg-white/10"}`}>
                <div className="font-display font-bold uppercase leading-tight">{SLOT_LABEL[s]}</div>
                <div className="text-xs opacity-70">{build[s] ? ATT_BY_ID[build[s]!].name : "—"}</div>
              </button>
            ))}
          </div>
          <div className="flex flex-col min-h-[300px] md:min-h-0">
            <PreviewCanvas target={{ kind: "weapon", weapon: id, build }} className="flex-1 min-h-0 bg-[radial-gradient(ellipse_at_center,rgba(120,140,160,0.18),transparent_70%)]" />
            <p className="text-center text-xs text-slate-500">Drag to rotate · scroll to zoom</p>
            <div className="flex gap-2 overflow-x-auto pt-2">
              <button type="button" onClick={() => fit()} className={`shrink-0 w-44 text-left p-2 border cursor-pointer ${!build[active] ? "border-amber-hud bg-amber-hud/15" : "border-white/10 panel"}`}>
                <div className="font-display font-bold">NONE</div><div className="text-xs text-slate-400">Factory configuration</div>
              </button>
              {ATTACHMENTS.filter((a) => a.slot === active && allowed(id, a)).map((a) => (
                <button key={a.id} type="button" onClick={() => fit(a.id)} className={`shrink-0 w-44 text-left p-2 border cursor-pointer ${build[active] === a.id ? "border-amber-hud bg-amber-hud/15" : "border-white/10 panel hover:border-white/40"}`}>
                  <div className="font-display font-bold uppercase">{a.name}</div><div className="text-xs text-slate-400">{a.desc}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="panel p-4 flex flex-col gap-2 self-start">
            <Label>Performance</Label>
            {bars(stats).map(([n, v], i) => <StatBar key={n} label={n} value={v} base={baseBars[i][1]} />)}
            <dl className="grid grid-cols-2 gap-y-1 text-sm mt-3">
              {[["Magazine", stats.mag], ["Reload", `${stats.reload.toFixed(2)}s`], ["Aim time", `${Math.round(stats.ads * 1000)}ms`], ["Range", `${Math.round(stats.range)}m`], ["Zoom", `${stats.zoom.toFixed(1)}x`], ["Radar", stats.silent ? "Hidden" : "Visible"], ["Penetration", stats.pierce]].map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-slate-400">{k}</dt><dd className="text-right font-display text-lg leading-tight">{v}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      </Screen>
    );
  }

  const weaponColumn = (which: "primary" | "secondary") => {
    const id = l[which];
    return (
      <div className="panel p-3 flex flex-col gap-2">
        <Label>{which} weapon</Label>
        <select value={id} onChange={(e) => { audio.swap(); set({ [which]: e.target.value as WeaponId, [`${which}Build`]: {} }); }} className="font-display text-xl">
          {Object.values(WEAPONS).filter((w) => w.slot === which).map((w) => <option key={w.id} value={w.id}>{w.name} — {w.category}</option>)}
        </select>
        <p className="text-xs text-slate-400">{WEAPONS[id].blurb}</p>
        <Button variant="primary" onClick={() => { setSmith(which); setSlot("optic"); }}>Gunsmith ({Object.keys(which === "primary" ? l.primaryBuild : l.secondaryBuild).length} attached)</Button>
      </div>
    );
  };

  const choice = (title: string, key: "lethal" | "tactical" | "perk", list: readonly { id: string; name: string; desc: string }[]) => (
    <div>
      <Label>{title}</Label>
      <div className="flex flex-wrap gap-1">{list.map((x) => <Button key={x.id} active={l[key] === x.id} onClick={() => set({ [key]: x.id })}>{x.name}</Button>)}</div>
      <p className="text-xs text-slate-400 mt-1">{list.find((x) => x.id === l[key])?.desc}</p>
    </div>
  );

  return (
    <Screen title="Loadouts" sub="Changes save automatically" onBack={onBack}
      actions={<Button onClick={() => set({ ...DEFAULT_LOADOUTS[index % DEFAULT_LOADOUTS.length] })}>Reset slot</Button>}>
      <div className="h-full overflow-y-auto grid lg:grid-cols-[200px_1fr] gap-4 content-start">
        <div className="flex lg:flex-col flex-wrap gap-1 self-start">
          {profile.loadouts.map((x, i) => <Button key={i} active={i === index} onClick={() => update((p) => ({ ...p, selected: i }))} className="text-left">{x.name || `Class ${i + 1}`}</Button>)}
          {profile.loadouts.length < 8 && <Button onClick={() => update((p) => ({ ...p, loadouts: [...p.loadouts, { ...p.loadouts[p.selected], name: `Custom ${p.loadouts.length + 1}` }], selected: p.loadouts.length }))}>+ New</Button>}
          {profile.loadouts.length > 1 && <Button variant="danger" onClick={() => update((p) => ({ ...p, loadouts: p.loadouts.filter((_, i) => i !== p.selected), selected: 0 }))}>Delete</Button>}
        </div>
        <div className="flex flex-col gap-4">
          <input type="text" value={l.name} maxLength={20} onChange={(e) => update((p) => ({ ...p, loadouts: p.loadouts.map((x, i) => (i === p.selected ? { ...x, name: e.target.value } : x)) }))} className="font-display text-2xl max-w-xs" />
          <PreviewCanvas target={{ kind: "weapon", weapon: l.primary, build: l.primaryBuild }} className="h-56 panel" />
          <div className="grid md:grid-cols-2 gap-3">{weaponColumn("primary")}{weaponColumn("secondary")}</div>
          <div className="grid md:grid-cols-3 gap-4 pb-4">
            {choice("Lethal", "lethal", LETHALS)}
            {choice("Tactical", "tactical", TACTICALS)}
            {choice("Perk", "perk", PERKS)}
          </div>
        </div>
      </div>
    </Screen>
  );
}
