import { db } from "@/db";
import { matchResults } from "@/db/schema";

/** Records an offline match for the career screen (self-reported by the client). */
export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b.profileId !== "string" || !/^[a-zA-Z0-9-]{16,64}$/.test(b.profileId)) return Response.json({ error: "Bad request" }, { status: 400 });
  const int = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));
  await db.insert(matchResults).values({
    profileId: b.profileId,
    mode: ["tdm", "ffa", "dom", "kc"].includes(b.mode) ? b.mode : "tdm",
    map: ["maple", "ironyard"].includes(b.map) ? b.map : "maple",
    kills: int(b.kills, 500), deaths: int(b.deaths, 500), score: int(b.score, 100000),
    result: ["win", "loss", "draw"].includes(b.result) ? b.result : "draw",
  });
  return Response.json({ ok: true });
}
