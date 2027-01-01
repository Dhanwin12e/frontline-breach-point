"use client";

import type { Hud, Row } from "@/game/client/game";
import type { Settings } from "@/game/client/settings";
import { Crosshair } from "./SettingsPanel";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const side = (n: number) => (n === 0 ? "text-sky-400" : "text-orange-400");

export function Scoreboard({ rows, teams, myScore, enemyScore }: { rows: Row[]; teams: boolean; myScore: number; enemyScore: number }) {
  const table = (list: Row[]) => (
    <table className="w-full text-sm">
      <thead className="text-[10px] uppercase tracking-widest text-slate-400"><tr><th className="text-left px-3">Operator</th><th className="w-14">Score</th><th className="w-14">Kills</th><th className="w-14">Deaths</th></tr></thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.id} className={`font-display text-lg ${r.me ? "bg-amber-hud/25" : "odd:bg-white/5"}`}>
            <td className={`px-3 ${side(r.side)}`}>{r.name}{r.bot && <span className="text-[10px] text-slate-500 ml-2">BOT</span>}</td>
            <td className="text-center">{r.score}</td><td className="text-center">{r.kills}</td><td className="text-center">{r.deaths}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  if (!teams) return <div className="panel p-3">{table(rows)}</div>;
  return (
    <div className="panel p-3 flex flex-col gap-4">
      {[0, 1].map((t) => (
        <div key={t}>
          <div className={`flex justify-between px-3 font-display font-extrabold text-2xl ${side(t)}`}><span>{t === 0 ? "YOUR TEAM" : "ENEMY TEAM"}</span><span>{t === 0 ? myScore : enemyScore}</span></div>
          {table(rows.filter((r) => r.side === t))}
        </div>
      ))}
    </div>
  );
}

export default function HudView({ h, settings, minimap }: { h: Hud; settings: Settings; minimap: (c: HTMLCanvasElement | null) => void }) {
  const teams = h.mode !== "ffa";
  const low = h.ammo <= Math.ceil(h.mag * 0.25);
  return (
    <div className="absolute inset-0 pointer-events-none hud-shadow overflow-hidden">
      {h.scoped && (
        <div className="absolute inset-0">
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[6px] border-black" style={{ width: "86vmin", height: "86vmin", boxShadow: "0 0 0 200vmax #000, inset 0 0 60px 20px rgba(0,0,0,0.8)" }}>
            <div className="absolute left-1/2 inset-y-0 w-px bg-black" /><div className="absolute top-1/2 inset-x-0 h-px bg-black" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-red-500" />
            {[1, 2, 3, 4].map((i) => <div key={i} className="absolute left-1/2 w-6 h-px bg-black -translate-x-1/2" style={{ top: `${50 + i * 6}%` }} />)}
          </div>
        </div>
      )}
      {h.showCrosshair && <Crosshair c={settings.crosshair} gap={settings.crosshair.gap + h.crosshairGap} />}

      {h.hit.t < (h.hit.kill ? 0.4 : 0.18) && (
        <div className="absolute left-1/2 top-1/2">
          {[45, 135, 225, 315].map((a) => (
            <div key={a} className={`absolute h-[2px] ${h.hit.kill ? "bg-red-500 w-4" : h.hit.head ? "bg-amber-hud w-3" : "bg-white w-2.5"}`} style={{ transformOrigin: "0 50%", transform: `rotate(${a}deg) translateX(7px)` }} />
          ))}
        </div>
      )}
      {h.damage.map((d, i) => (
        <div key={i} className="absolute left-1/2 top-1/2" style={{ transform: `rotate(${d.angle}rad)`, opacity: d.a }}>
          <div className="absolute -translate-x-1/2 w-28 h-5 rounded-[50%] bg-red-600/85 blur-[3px]" style={{ top: -170 }} />
        </div>
      ))}

      {h.tags.map((t, i) => (
        <div key={i} className={`absolute -translate-x-1/2 text-center font-display text-sm ${t.friend ? "text-sky-300" : "text-orange-400"}`} style={{ left: `${t.x * 100}%`, top: `${t.y * 100}%` }}>
          {t.friend ? "▼ " : ""}{t.name}
        </div>
      ))}

      {/* top: score and objectives */}
      <div className="absolute top-2 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1">
        <div className="flex items-center gap-3 font-display font-extrabold">
          <span className="text-sky-400 text-4xl w-20 text-right tabular-nums">{h.myScore}</span>
          <div className="panel clip-tab px-4 py-1 text-center">
            <div className="text-2xl leading-none tabular-nums">{clock(h.timeLeft)}</div>
            <div className="text-[10px] tracking-[0.2em] text-slate-400 uppercase">{h.modeName} · {h.limit}</div>
          </div>
          <span className="text-orange-400 text-4xl w-20 tabular-nums">{h.enemyScore}</span>
        </div>
        {h.flags.length > 0 && (
          <div className="flex gap-2">
            {h.flags.map((f) => (
              <div key={f.name} className={`relative w-8 h-8 rotate-45 border-2 overflow-hidden ${f.owner === 0 ? "bg-sky-600/80 border-sky-300" : f.owner === 1 ? "bg-orange-600/80 border-orange-300" : "bg-black/50 border-slate-300"}`}>
                <div className={`absolute -inset-1 -rotate-45 origin-center ${f.cap === 0 ? "bg-sky-400" : "bg-orange-400"}`} style={{ transform: `rotate(-45deg) translateY(${(1 - f.progress) * 100}%)` }} />
                <span className="absolute inset-0 grid place-items-center -rotate-45 font-display font-extrabold">{f.name}</span>
              </div>
            ))}
          </div>
        )}
        {h.capturing && <div className="font-display tracking-widest text-sm mt-1">CAPTURING {h.capturing}</div>}
        {h.banner && <div className={`mt-2 font-display font-bold text-2xl uppercase ${h.banner.good ? "text-sky-300" : "text-orange-400"}`}>{h.banner.text}</div>}
      </div>

      <canvas ref={minimap} width={200} height={200} className="absolute top-3 left-3 w-36 h-36 md:w-48 md:h-48 panel rounded-full" />

      <div className="absolute top-3 right-3 flex flex-col items-end gap-1">
        {settings.showFps && <div className="text-[11px] text-slate-400 tabular-nums">{h.fps} FPS{h.online ? " · ONLINE" : ""}</div>}
        {h.feed.map((f) => (
          <div key={f.id} className="bg-black/55 px-3 py-0.5 font-display text-lg flex gap-2">
            <span className={side(f.killerSide)}>{f.killer}</span>
            <span className="text-slate-300 text-sm self-center">[{f.weapon}{f.head ? " ⌖" : ""}]</span>
            <span className={side(f.victimSide)}>{f.victim}</span>
          </div>
        ))}
      </div>

      <div className="absolute left-1/2 top-[60%] -translate-x-1/2 text-center">
        {h.popups.map((p) => (
          <div key={p.id} className="popup font-display font-extrabold text-2xl text-amber-hud">{p.text} <span className="text-white text-base font-medium">{p.sub}</span></div>
        ))}
      </div>

      {/* bottom: health and ammo */}
      <div className="absolute bottom-4 left-4 w-56">
        <div className="flex items-end gap-2 font-display"><span className="text-4xl font-extrabold tabular-nums">{Math.max(0, h.hp)}</span><span className="text-xs tracking-widest text-slate-400 pb-1">HEALTH</span></div>
        <div className="h-2 bg-black/50"><div className={`h-full ${h.hp < 40 ? "bg-red-500" : "bg-slate-100"}`} style={{ width: `${Math.max(0, h.hp)}%` }} /></div>
      </div>
      <div className="absolute bottom-4 right-4 text-right font-display">
        <div className="text-sm text-slate-400 uppercase">{h.other} <span className="text-[10px] border border-slate-500 px-1 ml-1">Q</span></div>
        <div className="text-xl uppercase">{h.weapon}</div>
        <div className="leading-none"><span className={`text-6xl font-extrabold tabular-nums ${low ? "text-red-400" : ""}`}>{h.ammo}</span><span className="text-2xl text-slate-400 tabular-nums"> / {h.reserve}</span></div>
        <div className="flex justify-end gap-3 text-sm uppercase mt-1">
          <span className={h.lethals ? "" : "opacity-30"}>[G] {h.lethal} ×{h.lethals}</span>
          <span className={h.tacticals ? "" : "opacity-30"}>[E] {h.tactical} ×{h.tacticals}</span>
        </div>
      </div>
      {h.alive && (h.reloading || (low && h.phase === "live")) && (
        <div className="absolute left-1/2 top-[55%] -translate-x-1/2 font-display tracking-[0.3em] text-sm">{h.reloading ? "RELOADING" : h.ammo === 0 && h.reserve === 0 ? "OUT OF AMMO" : "RELOAD [R]"}</div>
      )}

      {h.phase === "countdown" && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="text-center font-display">
            <div className="text-2xl tracking-[0.4em] uppercase">{h.modeName}</div>
            <div className="text-9xl font-extrabold text-amber-hud">{Math.max(1, Math.ceil(h.countdown))}</div>
            <div className="tracking-[0.3em] text-sm">GET READY</div>
          </div>
        </div>
      )}
      {!h.alive && h.phase === "live" && (
        <div className="absolute inset-x-0 top-1/4 text-center font-display">
          <div className="text-xl tracking-[0.3em] text-red-400">ELIMINATED BY</div>
          <div className="text-4xl font-extrabold uppercase">{h.killedBy}</div>
          <div className="text-lg mt-2">Respawning in {h.respawn.toFixed(1)}s</div>
        </div>
      )}
      {h.scoreboard && (
        <div className="absolute inset-0 grid place-items-center bg-black/40">
          <div className="w-[min(680px,94vw)]"><Scoreboard rows={h.rows} teams={teams} myScore={h.myScore} enemyScore={h.enemyScore} /></div>
        </div>
      )}
      {h.flash > 0 && <div className="absolute inset-0 bg-white" style={{ opacity: h.flash }} />}
    </div>
  );
}
