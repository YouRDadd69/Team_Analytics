import { NextResponse } from "next/server";
import { requireMember } from "@/lib/server/supabase";
import { computeContributions } from "@/lib/core/contribution";

const EDITABLE = ["kills", "assists", "damage", "survival_min", "healed", "rescue", "recall", "rating"] as const;

/**
 * Correct one OCR value, or assign an unmatched IGN to a player.
 * body: { field, value }  |  { playerId }   (playerId also saves the IGN as an alias)
 * Writes an audit row, then recomputes the match's contribution shares.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ statId: string }> }) {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const { statId } = await params;
  const body = await req.json().catch(() => ({}));
  const { sb } = auth;

  const { data: row } = await sb.from("match_player_stats").select("*").eq("id", statId).single();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  if (body.playerId) {
    const { error: e1 } = await sb.from("match_player_stats").update({ player_id: body.playerId, alias_method: "manual" }).eq("id", statId);
    if (e1) return NextResponse.json({ error: e1.message }, { status: 409 });
    await sb.from("player_aliases").upsert({ player_id: body.playerId, alias: row.ign_raw }, { onConflict: "alias" });
    await sb.from("corrections").insert({ match_id: row.match_id, stat_id: statId, field: "player", old_value: row.player_id, new_value: body.playerId, corrected_by: auth.userId });
    return NextResponse.json({ ok: true });
  }

  const field = body.field as (typeof EDITABLE)[number];
  const value = Number(body.value);
  if (!EDITABLE.includes(field) || !Number.isFinite(value) || value < 0)
    return NextResponse.json({ error: "Invalid field or value" }, { status: 400 });

  const status = { ...(row.field_status ?? {}), [field.replace("survival_min", "survivalMin")]: "value" };
  const { error } = await sb.from("match_player_stats").update({ [field]: value, field_status: status }).eq("id", statId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await sb.from("corrections").insert({ match_id: row.match_id, stat_id: statId, field, old_value: row[field] === null ? null : String(row[field]), new_value: String(value), corrected_by: auth.userId });

  // recompute contributions for the whole match
  const { data: all } = await sb.from("match_player_stats").select("id,damage,kills,field_status").eq("match_id", row.match_id);
  const rows = all ?? [];
  const res = computeContributions(rows.map((r) => ({ id: r.id, damage: r.damage === null ? null : Number(r.damage), kills: r.kills === null ? null : Number(r.kills) })));
  await Promise.all(res.map((c) => sb.from("match_player_stats").update({ damage_share: c.damageShare, kill_share: c.killShare, contribution: c.contribution }).eq("id", c.id)));

  // once nothing is uncertain any more the match is no longer "needs correction"
  const stillUncertain = rows.some((r) => Object.values(r.field_status ?? {}).includes("uncertain"));
  if (!stillUncertain) await sb.from("matches").update({ status: "SUCCESS" }).eq("id", row.match_id).eq("status", "NEEDS_CORRECTION");

  return NextResponse.json({ ok: true });
}
