"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { audio } from "@/game/client/audio";
import { mergeSettings } from "@/game/client/settings";
import { DEFAULT_LOADOUTS, sanitizeLoadout } from "@/game/sim/loadout";
import GameScreen from "./GameScreen";
import Loadouts from "./Loadouts";
import MainMenu from "./MainMenu";
import Online from "./Online";
import Operators from "./Operators";
import Play from "./Play";
import SettingsPanel from "./SettingsPanel";
import { Screen } from "./ui";
import type { Career, Launch, Profile, ScreenId } from "./types";

function profileId() {
  let id = localStorage.getItem("frontline.id");
  if (!id) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("frontline.id", id);
  }
  return id;
}

export default function App() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [career, setCareer] = useState<Career | null>(null);
  const [screen, setScreen] = useState<ScreenId>("main");
  const [launch, setLaunch] = useState<Launch | null>(null);
  const [saveError, setSaveError] = useState(false);
  const dirty = useRef(false);

  const refresh = useCallback(async (initial: boolean) => {
    const id = profileId();
    let data: Partial<Profile> | null = null;
    try {
      const res = await fetch(`/api/profile?id=${id}`);
      if (!res.ok) throw new Error();
      const j = await res.json();
      data = j.data;
      setCareer(j.career);
    } catch { setSaveError(true); }
    if (!initial) return;
    const loadouts = (data?.loadouts?.length ? data.loadouts : DEFAULT_LOADOUTS).map((l, i) => sanitizeLoadout(l, DEFAULT_LOADOUTS[i % DEFAULT_LOADOUTS.length]));
    setProfile({ id, name: data?.name ?? `Operator${id.slice(0, 3).toUpperCase()}`, loadouts, selected: Math.min(data?.selected ?? 0, loadouts.length - 1), settings: mergeSettings(data?.settings) });
  }, []);

  useEffect(() => { void refresh(true); }, [refresh]);

  useEffect(() => {
    if (!profile) return;
    audio.setVolumes(profile.settings);
    if (!dirty.current) return;
    const t = setTimeout(() => {
      const { id, ...data } = profile;
      fetch("/api/profile", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, data }) })
        .then((r) => setSaveError(!r.ok))
        .catch(() => setSaveError(true));
    }, 500);
    return () => clearTimeout(t);
  }, [profile]);

  useEffect(() => {
    const first = () => { audio.unlock(); if (!launch) audio.music(true); };
    window.addEventListener("pointerdown", first, { once: true });
    return () => window.removeEventListener("pointerdown", first);
  }, [launch]);

  const update = useCallback((fn: (p: Profile) => Profile) => { dirty.current = true; setProfile((p) => (p ? fn(p) : p)); }, []);
  const back = () => setScreen("main");

  if (!profile) return <div className="h-screen grid place-items-center font-display tracking-[0.3em] text-slate-400">LOADING PROFILE…</div>;

  if (launch)
    return (
      <GameScreen
        key={launch.key}
        session={launch.session}
        profile={profile}
        update={update}
        onExit={() => { setLaunch(null); void refresh(false); audio.music(true); }}
      />
    );

  const start = (session: Launch["session"]) => { audio.unlock(); audio.music(false); setLaunch({ session, key: Date.now() }); };

  return (
    <main className="relative h-screen overflow-hidden">
      <div className="absolute inset-0 drift bg-cover bg-center" style={{ backgroundImage: `url(/images/${screen === "online" ? "ironyard" : "maple"}.jpg)` }} />
      <div className={`absolute inset-0 ${screen === "main" ? "bg-gradient-to-r from-black/90 via-black/55 to-black/20" : "bg-[#070a0d]/88"}`} />
      {screen === "main" && <MainMenu profile={profile} update={update} career={career} go={setScreen} />}
      {screen === "play" && <Play profile={profile} onBack={back} onStart={start} go={setScreen} />}
      {screen === "online" && <Online profile={profile} onBack={back} onStart={start} />}
      {screen === "loadouts" && <Loadouts profile={profile} update={update} onBack={back} />}
      {screen === "operators" && <Operators profile={profile} update={update} onBack={back} />}
      {screen === "settings" && (
        <Screen title="Settings" sub="Saved to your profile automatically" onBack={back}>
          <div className="h-full overflow-y-auto"><SettingsPanel settings={profile.settings} onChange={(settings) => update((p) => ({ ...p, settings }))} /></div>
        </Screen>
      )}
      {saveError && <div className="absolute bottom-2 right-2 z-20 bg-red-700 px-3 py-1 text-sm">Profile server unreachable. Changes may not be saved.</div>}
    </main>
  );
}
