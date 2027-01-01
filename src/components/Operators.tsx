"use client";

import { OPERATORS } from "@/game/sim/loadout";
import PreviewCanvas from "./PreviewCanvas";
import { Button, Screen } from "./ui";
import type { Profile, Update } from "./types";

export default function Operators({ profile, update, onBack }: { profile: Profile; update: Update; onBack: () => void }) {
  const l = profile.loadouts[profile.selected];
  return (
    <Screen title="Operators" sub={`Assigned to loadout “${l.name}”`} onBack={onBack}>
      <div className="h-full grid md:grid-cols-[280px_1fr] gap-4 min-h-0">
        <div className="flex md:flex-col flex-wrap gap-2 self-start">
          {OPERATORS.map((o) => (
            <Button key={o.id} active={l.operator === o.id} className="text-left"
              onClick={() => update((p) => ({ ...p, loadouts: p.loadouts.map((x, i) => (i === p.selected ? { ...x, operator: o.id } : x)) }))}>
              <div className="text-xl">{o.name}</div>
              <div className="text-xs opacity-70">{o.unit}</div>
            </Button>
          ))}
          <p className="text-xs text-slate-500">Operators share one base model with different uniforms and gear. Cosmetic only.</p>
        </div>
        <PreviewCanvas target={{ kind: "operator", operator: l.operator, weapon: l.primary, build: l.primaryBuild }} className="min-h-[360px] h-full bg-[radial-gradient(ellipse_at_center,rgba(120,140,160,0.2),transparent_65%)]" />
      </div>
    </Screen>
  );
}
