import { NextResponse } from "next/server";
import { requireMember } from "@/lib/server/supabase";

/** POST {playerId, alias} adds an alias; DELETE ?id= removes one (owners only, enforced by RLS). */
export async function POST(req: Request) {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const { playerId, alias } = await req.json().catch(() => ({}));
  const a = typeof alias === "string" ? alias.trim() : "";
  if (!playerId || a.length < 2 || a.length > 40)
    return NextResponse.json({ error: "playerId and an alias of 2–40 characters are required" }, { status: 400 });
  const { error } = await auth.sb.from("player_aliases").insert({ player_id: playerId, alias: a });
  if (error)
    return NextResponse.json({ error: error.code === "23505" ? "That alias already belongs to a player" : error.message }, { status: 409 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const { data, error } = await auth.sb.from("player_aliases").delete().eq("id", id).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Not allowed (owners only) or not found" }, { status: 403 });
  return NextResponse.json({ ok: true });
}
