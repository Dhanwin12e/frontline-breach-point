// End-to-end check of the online API with two clients against a running server.
// Usage: node scripts/net-test.mjs [baseUrl]
const base = process.argv[2] ?? "http://127.0.0.1:3000";
let failed = 0;
const check = (ok, label) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) failed++; };
const post = async (path, body) => {
  const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const host = await post("/api/rooms", { action: "create", name: "Alpha", profileId: "test-host-0000000000", config: { map: "ironyard", mode: "tdm", teamSize: 1, bots: false } });
check(!!host.code, `create lobby ${host.code}`);
const guest = await post("/api/rooms", { action: "join", code: host.code, name: "Bravo", profileId: "test-guest-000000000" });
check(!!guest.token, "second client joins");
const lobby = await post("/api/rooms", { action: "lobby", code: host.code, token: host.token });
check(lobby.members.length === 2 && lobby.members[0].team !== lobby.members[1].team, "lobby lists both players on opposite teams");
const denied = await post("/api/rooms", { action: "start", code: host.code, token: guest.token });
check(denied.status === 409, "only the host can start");
await post("/api/rooms", { action: "start", code: host.code, token: host.token });

const client = (auth) => ({ ...auth, seq: 0, since: 0, events: [], state: null });
const A = client({ code: host.code, token: host.token }), B = client({ code: host.code, token: guest.token });
async function sync(c, cmds = []) {
  const r = await post("/api/rooms/sync", { code: c.code, token: c.token, since: c.since, cmds: cmds.map((x) => ({ dt: 1 / 60, mx: 0, mz: 0, yaw: 0, pitch: 0, b: 0, ...x, seq: ++c.seq })) });
  for (const e of r.events ?? []) { c.since = e.seq; c.events.push(e); }
  c.state = r;
  return r;
}
await sync(A); await sync(B);
check(A.state.snap.phase === "countdown" && A.state.snap.players.length === 2, "match starts with countdown and two humans");
while (A.state.snap.phase !== "live") { await sleep(300); await sync(A); await sync(B); }
await sleep(1500); // spawn protection

const start = { ...A.state.self.body };
for (let i = 0; i < 12; i++) { await sleep(100); await sync(A, Array(6).fill({ mz: 1, yaw: A.state.snap.players.find((p) => p.id === A.state.self.id).yaw })); await sync(B); }
const moved = Math.hypot(A.state.self.body.x - start.x, A.state.self.body.z - start.z);
check(moved > 2, `server moves player from inputs (${moved.toFixed(1)} m)`);
const seen = B.state.snap.players.find((p) => p.id === A.state.self.id);
check(Math.hypot(seen.x - A.state.self.body.x, seen.z - A.state.self.body.z) < 0.01, "other client sees the authoritative position");

const before = { ...A.state.self.body };
await sleep(100);
await sync(A, Array(40).fill({ mz: -1, dt: 0.05 })); // claims 2 s of movement in one instant
const burst = Math.hypot(A.state.self.body.x - before.x, A.state.self.body.z - before.z);
check(burst < 4.5, `speed-hack burst is limited by the time budget (${burst.toFixed(1)} m)`);

// Client A fires; the server resolves the shot and B receives the event.
await sleep(700);
for (let i = 0; i < 5; i++) { await sleep(100); await sync(A, [{ b: 0 }, { b: 1 }, { b: 1 }, { b: 1 }]); await sync(B); }
check(B.events.some((e) => e.k === "shot" && e.p === A.state.self.id), "gunfire is replicated to the other client");
check(A.state.self.ammo[0] < 30, `server tracks ammunition (${A.state.self.ammo[0]} left)`);

const bad = await post("/api/rooms/sync", { code: host.code, token: "forged", cmds: [] });
check(bad.status === 409, "forged token rejected");
await post("/api/rooms", { action: "leave", code: host.code, token: guest.token });
await sync(A);
check(A.state.snap.players.length === 1, "leaving removes the player");
await post("/api/rooms", { action: "leave", code: host.code, token: host.token });
const list = await (await fetch(base + "/api/rooms")).json();
check(!list.rooms.some((r) => r.code === host.code), "empty room is destroyed");
process.exit(failed ? 1 : 0);
