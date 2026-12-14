import { NextResponse } from "next/server";
import { requireMember } from "@/lib/server/supabase";

/**
 * Merge profile A into profile B, for when someone changes their in-game name and
 * the app created a new profile for the new name.
 * Moves every match row and every in-game-name alias from A to B, then deletes A.
 * Refuses (and changes nothing important) if both profiles appear in the same match,
 * because one player cannot be two rows in one match.
 * Deleting the old profile needs the owner role (enforced by database policy).
 */
export async function POST(req: Request) {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const { fromId, toId } = await req.json().catch(() => ({}));
  if (!fromId || !toId || fromId === toId) return NextResponse.json({ error: "Pick two different players" }, { status: 400 });
  const { sb } = auth;

  const [{ data: a }, { data: b }] = await Promise.all([
    sb.from("match_player_stats").select("match_id").eq("player_id", fromId),
    sb.from("match_player_stats").select("match_id").eq("player_id", toId),
  ]);
  const inB = new Set((b ?? []).map((r) => r.match_id));
  const clash = (a ?? []).filter((r) => inB.has(r.match_id));
  if (clash.length)
    return NextResponse.json({ error: `Both profiles appear in ${clash.length} of the same match(es), so they are probably different people. Nothing was changed.` }, { status: 409 });

  const r1 = await sb.from("match_player_stats").update({ player_id: toId, alias_method: "manual" }).eq("player_id", fromId);
  if (r1.error) return NextResponse.json({ error: r1.error.message }, { status: 500 });
  const r2 = await sb.from("player_aliases").update({ player_id: toId }).eq("player_id", fromId);
  if (r2.error) return NextResponse.json({ error: r2.error.message }, { status: 500 });

  const del = await sb.from("players").delete().eq("id", fromId).select("id");
  if (del.error) return NextResponse.json({ error: del.error.message }, { status: 500 });
  if (!del.data?.length)
    return NextResponse.json({ ok: true, note: "Merged. The old empty profile could only be hidden, not deleted (owners only)." }, { status: 200 });
  return NextResponse.json({ ok: true });
}
