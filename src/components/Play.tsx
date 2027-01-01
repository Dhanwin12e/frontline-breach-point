"use client";

import { useState } from "react";
import { LocalSession, type Session } from "@/game/client/session";
import { MODES } from "@/game/sim/match";
import MatchOptions, { type Options } from "./MatchOptions";
import { Button, Label, Screen } from "./ui";
import type { Profile, ScreenId } from "./types";

export default function Play({ profile, onBack, onStart, go }: { profile: Profile; onBack: () => void; onStart: (s: Session) => void; go: (s: ScreenId) => void }) {
  const [opt, setOpt] = useState<Options>({ map: "maple", mode: "tdm", difficulty: "regular", teamSize: 4 });
  const [team, setTeam] = useState(0);
  const loadout = profile.loadouts[profile.selected];
  const deploy = () => onStart(new LocalSession({ ...opt, team }, loadout, profile.name || "Operator"));

  return (
    <Screen title="Offline Operations" sub="You and AI operators. Same rules and simulation as online play." onBack={onBack}
      actions={<Button variant="primary" className="text-2xl !px-10" onClick={deploy}>Deploy ▸</Button>}>
      <div className="h-full overflow-y-auto flex flex-col gap-4 max-w-6xl">
        <MatchOptions value={opt} onChange={setOpt} />
        <div className="flex flex-wrap gap-8 items-end">
          {MODES[opt.mode].teams && (
            <div>
              <Label>Your team</Label>
              <div className="flex gap-1">
                <Button active={team === 0} onClick={() => setTeam(0)}>Vanguard</Button>
                <Button active={team === 1} onClick={() => setTeam(1)}>Nightfall</Button>
              </div>
            </div>
          )}
          <div>
            <Label>Loadout</Label>
            <Button onClick={() => go("loadouts")}>{loadout.name} — edit</Button>
          </div>
        </div>
        <p className="text-xs text-slate-500">WASD move · Shift sprint · C crouch/slide · Space jump · Mouse 1 fire · Mouse 2 aim · R reload · Q swap · G lethal · E tactical · F inspect · Tab scoreboard · Esc pause. Controllers are supported.</p>
      </div>
    </Screen>
  );
}
