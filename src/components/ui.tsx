"use client";

import type { ReactNode } from "react";
import { audio } from "@/game/client/audio";

const click = () => { audio.unlock(); audio.select(); };

export function Button({ children, onClick, variant = "ghost", active, disabled, className = "" }: { children: ReactNode; onClick?: () => void; variant?: "primary" | "ghost" | "danger"; active?: boolean; disabled?: boolean; className?: string }) {
  const style = variant === "primary"
    ? "bg-amber-hud text-black hover:bg-amber-300"
    : variant === "danger"
      ? "bg-red-600/80 text-white hover:bg-red-500"
      : active
        ? "bg-white text-black"
        : "bg-white/8 text-slate-200 hover:bg-white/18";
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerEnter={() => audio.hover()}
      onClick={() => { click(); onClick?.(); }}
      className={`clip-tab px-5 py-2 font-display font-bold uppercase tracking-wider transition-all duration-150 enabled:cursor-pointer enabled:hover:translate-x-0.5 disabled:opacity-35 ${style} ${className}`}
    >
      {children}
    </button>
  );
}

export function Screen({ title, sub, onBack, children, actions }: { title: string; sub?: string; onBack: () => void; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="screen-in relative z-10 h-screen flex flex-col px-4 py-4 md:px-10 md:py-6 gap-4">
      <header className="flex items-end gap-4 flex-wrap">
        <Button onClick={onBack}>◂ Back</Button>
        <div>
          <h1 className="font-display font-extrabold uppercase text-3xl md:text-5xl leading-none tracking-wide">{title}</h1>
          {sub && <p className="text-slate-400 text-sm">{sub}</p>}
        </div>
        <div className="ml-auto flex gap-2">{actions}</div>
      </header>
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <h3 className="font-display uppercase tracking-[0.25em] text-xs text-amber-hud mb-2">{children}</h3>;
}

export function StatBar({ label, value, base }: { label: string; value: number; base?: number }) {
  const v = Math.max(3, Math.min(100, value)), b = base === undefined ? v : Math.max(3, Math.min(100, base));
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="w-20 uppercase font-display tracking-wider text-slate-400">{label}</span>
      <div className="flex-1 h-2 bg-white/10 relative">
        <div className="absolute inset-y-0 left-0 bg-slate-200" style={{ width: `${Math.min(v, b)}%` }} />
        {v !== b && <div className={`absolute inset-y-0 ${v > b ? "bg-emerald-400" : "bg-red-500"}`} style={{ left: `${Math.min(v, b)}%`, width: `${Math.abs(v - b)}%` }} />}
      </div>
    </div>
  );
}
