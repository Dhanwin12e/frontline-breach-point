import { RoomError, sync } from "@/server/rooms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    return Response.json(sync(b));
  } catch (e) {
    if (e instanceof RoomError) return Response.json({ error: e.message }, { status: 409 });
    console.error(e);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
