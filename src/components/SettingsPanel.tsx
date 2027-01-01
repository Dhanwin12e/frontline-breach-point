"use client";

import type { ReactNode } from "react";
import { PRESETS, type Settings } from "@/game/client/settings";
import { Button, Label } from "./ui";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-center justify-between gap-3 py-1 text-sm"><span className="text-slate-300">{label}</span><div className="flex items-center gap-2">{children}</div></div>;
}

export default function SettingsPanel({ settings: s, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const set = (p: Partial<Settings>) => onChange({ ...s, ...p });
  const gfx = (p: Partial<Settings>) => onChange({ ...s, ...p, preset: "custom" });
  const select = <K extends keyof Settings>(key: K, options: [Settings[K] & (string | number), string][], graphics = true) => (
    <select value={String(s[key])} onChange={(e) => {
      const v = options.find(([o]) => String(o) === e.target.value)![0];
      (graphics ? gfx : set)({ [key]: v } as Partial<Settings>);
    }}>
      {options.map(([v, l]) => <option key={String(v)} value={String(v)}>{l}</option>)}
    </select>
  );
  const slider = (key: "fov" | "sensitivity" | "adsSensitivity" | "padSensitivity" | "master" | "sfx" | "music", min: number, max: number, step: number) => (
    <>
      <input type="range" min={min} max={max} step={step} value={s[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} />
      <span className="w-10 text-right tabular-nums">{s[key]}</span>
    </>
  );
  const toggle = (on: boolean, fn: (v: boolean) => void) => <Button active={on} onClick={() => fn(!on)} className="!px-4 !py-1 w-20">{on ? "On" : "Off"}</Button>;
  const quality: ["low" | "medium" | "high", string][] = [["low", "Low"], ["medium", "Medium"], ["high", "High"]];
  const ch = (p: Partial<Settings["crosshair"]>) => set({ crosshair: { ...s.crosshair, ...p } });
  const c = s.crosshair;

  return (
    <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 pb-6">
      <section className="panel p-4">
        <Label>Graphics</Label>
        <div className="flex gap-1 mb-2 flex-wrap">
          {(["low", "medium", "high", "ultra"] as const).map((p) => <Button key={p} active={s.preset === p} className="!px-3 !py-1" onClick={() => set({ ...PRESETS[p], preset: p })}>{p}</Button>)}
          <Button active={s.preset === "custom"} className="!px-3 !py-1" onClick={() => set({ preset: "custom" })}>custom</Button>
        </div>
        <Row label="Resolution scale">{select("renderScale", [[0.5, "50%"], [0.6, "60%"], [0.8, "80%"], [1, "100%"], [1.25, "125%"], [1.5, "150%"]])}</Row>
        <Row label="Texture quality">{select("textures", quality)}</Row>
        <Row label="Shadow quality">{select("shadows", [["off", "Off"], ...quality, ["ultra", "Ultra"]])}</Row>
        <Row label="Anti-aliasing">{select("aa", [["off", "Off"], ["smaa", "SMAA"], ["msaa", "MSAA 4x + SMAA"]])}</Row>
        <Row label="View distance">{select("viewDistance", [["near", "Near"], ["medium", "Medium"], ["far", "Far"]])}</Row>
        <Row label="Effects quality">{select("effects", quality)}</Row>
        <Row label="Ambient occlusion">{toggle(s.ao, (ao) => gfx({ ao }))}</Row>
        <Row label="Bloom">{toggle(s.bloom, (bloom) => gfx({ bloom }))}</Row>
        <Row label="Motion blur">{toggle(s.motionBlur, (motionBlur) => gfx({ motionBlur }))}</Row>
        <Row label="Frame rate limit">{select("fpsLimit", [[0, "Display rate"], [30, "30"], [60, "60"], [120, "120"]], false)}</Row>
        <Row label="FPS counter">{toggle(s.showFps, (showFps) => set({ showFps }))}</Row>
        <Row label="Display">
          <Button className="!px-3 !py-1" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen().catch(() => {}); }}>Toggle fullscreen</Button>
        </Row>
        <p className="text-[11px] text-slate-500 mt-2">V-Sync is always on: browsers control presentation. Texture quality applies from the next match.</p>
      </section>
      <section className="panel p-4">
        <Label>Controls</Label>
        <Row label="Field of view">{slider("fov", 60, 105, 1)}</Row>
        <Row label="Mouse sensitivity">{slider("sensitivity", 0.2, 3, 0.05)}</Row>
        <Row label="Aim sensitivity">{slider("adsSensitivity", 0.2, 1.5, 0.05)}</Row>
        <Row label="Controller sensitivity">{slider("padSensitivity", 0.3, 2.5, 0.05)}</Row>
        <Row label="Invert look Y">{toggle(s.invertY, (invertY) => set({ invertY }))}</Row>
        <div className="mt-4"><Label>Audio</Label></div>
        <Row label="Master">{slider("master", 0, 1, 0.05)}</Row>
        <Row label="Effects">{slider("sfx", 0, 1, 0.05)}</Row>
        <Row label="Music">{slider("music", 0, 1, 0.05)}</Row>
      </section>
      <section className="panel p-4">
        <Label>Crosshair</Label>
        <div className="h-28 mb-3 relative bg-[url(/images/maple.jpg)] bg-cover bg-center"><Crosshair c={c} gap={c.gap + 4} /></div>
        <Row label="Colour"><input type="color" value={c.color} onChange={(e) => ch({ color: e.target.value })} /></Row>
        {([["size", 2, 18], ["gap", 0, 14], ["thickness", 1, 5]] as const).map(([k, min, max]) => (
          <Row key={k} label={k[0].toUpperCase() + k.slice(1)}>
            <input type="range" min={min} max={max} value={c[k]} onChange={(e) => ch({ [k]: Number(e.target.value) })} /><span className="w-6 text-right">{c[k]}</span>
          </Row>
        ))}
        <Row label="Centre dot">{toggle(c.dot, (dot) => ch({ dot }))}</Row>
        <Row label="Outline">{toggle(c.outline, (outline) => ch({ outline }))}</Row>
      </section>
    </div>
  );
}

export function Crosshair({ c, gap }: { c: Settings["crosshair"]; gap: number }) {
  const shadow = c.outline ? "0 0 0 1px rgba(0,0,0,0.75)" : "none";
  const line = (x: number, y: number, w: number, h: number) => (
    <div className="absolute" style={{ left: `calc(50% + ${x}px)`, top: `calc(50% + ${y}px)`, width: w, height: h, background: c.color, boxShadow: shadow }} />
  );
  const t = c.thickness, h = -t / 2;
  return (
    <div className="absolute inset-0 pointer-events-none">
      {line(-gap - c.size, h, c.size, t)}{line(gap, h, c.size, t)}{line(h, -gap - c.size, t, c.size)}{line(h, gap, t, c.size)}
      {c.dot && line(h, h, t, t)}
    </div>
  );
}
