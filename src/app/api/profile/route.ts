import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { matchResults, profiles } from "@/db/schema";
import { DEFAULT_LOADOUTS, sanitizeLoadout } from "@/game/sim/loadout";

export const dynamic = "force-dynamic";

const validId = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9-]{16,64}$/.test(id);

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!validId(id)) return Response.json({ error: "Bad profile id" }, { status: 400 });
  const [row] = await db.select().from(profiles).where(eq(profiles.id, id));
  const [career] = await db
    .select({
      matches: sql<number>`count(*)::int`,
      wins: sql<number>`count(*) filter (where ${matchResults.result} = 'win')::int`,
      kills: sql<number>`coalesce(sum(${matchResults.kills}),0)::int`,
      deaths: sql<number>`coalesce(sum(${matchResults.deaths}),0)::int`,
    })
    .from(matchResults)
    .where(eq(matchResults.profileId, id));
  const recent = await db.select().from(matchResults).where(eq(matchResults.profileId, id)).orderBy(desc(matchResults.id)).limit(5);
  return Response.json({ data: row?.data ?? null, career, recent });
}

export async function PUT(req: Request) {
  const text = await req.text();
  if (text.length > 20000) return Response.json({ error: "Too large" }, { status: 413 });
  let body: { id?: unknown; data?: { name?: unknown; loadouts?: unknown; selected?: unknown; settings?: unknown } };
  try { body = JSON.parse(text); } catch { return Response.json({ error: "Bad JSON" }, { status: 400 }); }
  if (!validId(body.id) || !body.data) return Response.json({ error: "Bad request" }, { status: 400 });
  const d = body.data;
  const list = Array.isArray(d.loadouts) ? d.loadouts.slice(0, 8) : [];
  const data = {
    name: typeof d.name === "string" && d.name.trim() ? d.name.trim().slice(0, 16) : "Operator",
    loadouts: list.length ? list.map((l, i) => sanitizeLoadout(l, DEFAULT_LOADOUTS[i % DEFAULT_LOADOUTS.length])) : DEFAULT_LOADOUTS,
    selected: Math.max(0, Math.min(7, Number(d.selected) || 0)),
    settings: d.settings && typeof d.settings === "object" ? d.settings : {},
  };
  await db.insert(profiles).values({ id: body.id, data }).onConflictDoUpdate({ target: profiles.id, set: { data, updatedAt: new Date() } });
  return Response.json({ ok: true });
}
