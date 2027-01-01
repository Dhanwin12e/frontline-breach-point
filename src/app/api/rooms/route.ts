import { createRoom, joinRoom, leave, listRooms, lobby, RoomError, setLoadout, setTeam, start } from "@/server/rooms";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return Response.json({ rooms: listRooms() });
}

export async function POST(req: Request) {
  const b = await req.json().catch(() => null);
  if (!b) return Response.json({ error: "Bad request" }, { status: 400 });
  try {
    switch (b.action) {
      case "create": return Response.json(createRoom(b));
      case "join": return Response.json(joinRoom(b));
      case "lobby": return Response.json(lobby(b.code, b.token));
      case "team": setTeam(b.code, b.token, b.team); break;
      case "loadout": setLoadout(b.code, b.token, b.loadout); break;
      case "start": start(b.code, b.token); break;
      case "leave": leave(b.code, b.token); break;
      default: return Response.json({ error: "Unknown action" }, { status: 400 });
    }
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof RoomError) return Response.json({ error: e.message }, { status: 409 });
    console.error(e);
    return Response.json({ error: "Server error" }, { status: 500 });
  }
}
