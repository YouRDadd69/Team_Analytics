import { NextResponse } from "next/server";
import { requireMember } from "@/lib/server/supabase";
import { slugify } from "@/lib/core/aliases";

/**
 * Players are fully dynamic.
 *  POST   {display_name, is_tryout?}          add a player
 *  PATCH  {id, display_name?, is_tryout?, active?}   rename / promote / retire
 * Renaming changes the display name only. History, aliases and profile links are
 * keyed by id/slug, so nothing is lost when a name changes.
 */
export async function POST(req: Request) {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const name = typeof body.display_name === "string" ? body.display_name.trim() : "";
  if (name.length < 2 || name.length > 40)
    return NextResponse.json({ error: "Name must be 2–40 characters" }, { status: 400 });

  for (let n = 0; n < 5; n++) {
    const slug = n === 0 ? slugify(name) : `${slugify(name)}-${n + 1}`;
    const { data, error } = await auth.sb
      .from("players")
      .insert({ display_name: name, slug, is_tryout: body.is_tryout === true })
      .select("id")
      .single();
    if (data) return NextResponse.json({ ok: true, id: data.id });
    if (error?.code === "23505" && /display_name/.test(error.message))
      return NextResponse.json({ error: "A player with that name already exists" }, { status: 409 });
    if (error?.code !== "23505") return NextResponse.json({ error: error?.message ?? "Failed" }, { status: 500 });
  }
  return NextResponse.json({ error: "Could not create a unique profile link" }, { status: 409 });
}

export async function PATCH(req: Request) {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const patch: Record<string, unknown> = {};
  if (typeof body.display_name === "string") {
    const name = body.display_name.trim();
    if (name.length < 2 || name.length > 40)
      return NextResponse.json({ error: "Name must be 2–40 characters" }, { status: 400 });
    patch.display_name = name;
  }
  if (typeof body.is_tryout === "boolean") patch.is_tryout = body.is_tryout;
  if (typeof body.active === "boolean") patch.active = body.active;
  if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  const { error } = await auth.sb.from("players").update(patch).eq("id", body.id);
  if (error)
    return NextResponse.json({ error: error.code === "23505" ? "A player with that name already exists" : error.message }, { status: error.code === "23505" ? 409 : 500 });
  return NextResponse.json({ ok: true });
}
