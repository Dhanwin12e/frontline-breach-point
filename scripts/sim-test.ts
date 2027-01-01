// Headless check of the shared simulation: every map x mode runs a bot match.
// Run with: npm exec --yes tsx scripts/sim-test.ts
import { Match, MODES, type ModeId } from "../src/game/sim/match";
import { distXZ } from "../src/game/sim/math";

let failed = 0;
const check = (ok: boolean, label: string) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) failed++; };

for (const map of ["maple", "ironyard"] as const) {
  const probe = new Match({ map, mode: "tdm", difficulty: "regular", seed: 1 });
  const nav = probe.nav;
  const spawns = probe.map.spawns.flat();
  const stuck = spawns.filter((s) => probe.world.overlaps(s.x, s.y, s.z, 0.32, 1.8));
  check(stuck.length === 0, `${map}: no spawn inside geometry ${stuck.map((s) => `${s.x},${s.z}`).join(" ")}`);
  const unreachable = [...spawns, ...probe.map.flags].filter((p) => distXZ(nav.nodes[nav.nearest(p)], p) > 1.2);
  check(unreachable.length === 0, `${map}: spawns and flags on nav mesh ${unreachable.map((s) => `${s.x},${s.z}`).join(" ")}`);
  console.log(`  nav nodes ${nav.main.length}, solids ${probe.map.solids.length}, max nav height ${Math.max(...nav.main.map((i) => nav.nodes[i].y)).toFixed(2)}`);

  for (const mode of Object.keys(MODES) as ModeId[]) {
    const m = new Match({ map, mode, difficulty: "veteran", seed: 5 });
    for (let i = 0; i < 8; i++) m.addBot(i % 2);
    const t0 = Date.now();
    let kills = 0, seq = 0, flags = 0, tags = 0;
    const travelled = new Map<number, number>();
    const last = new Map<number, { x: number; y: number; z: number }>();
    for (let i = 0; i < 30 * 480 && m.phase !== "over"; i++) {
      m.step(1 / 30);
      for (const e of m.events) if (e.seq > seq) { seq = e.seq; if (e.k === "kill") kills++; if (e.k === "flag") flags++; if (e.k === "tag") tags++; }
      for (const p of m.players.values()) {
        const l = last.get(p.id);
        if (l && p.alive) travelled.set(p.id, (travelled.get(p.id) ?? 0) + Math.min(1, distXZ(l, p.body)));
        last.set(p.id, { x: p.body.x, y: 0, z: p.body.z });
      }
    }
    const moved = Math.min(...travelled.values());
    check(m.phase === "over" && kills > 10 && moved > 60 && (mode !== "dom" || flags > 0) && (mode !== "kc" || tags > 0),
      `${map}/${mode}: over=${m.phase === "over"} kills=${kills} score=${m.scores} minTravel=${moved.toFixed(0)}m flags=${flags} tags=${tags} simT=${m.time.toFixed(0)}s wall=${Date.now() - t0}ms`);
  }
}
process.exit(failed ? 1 : 0);
