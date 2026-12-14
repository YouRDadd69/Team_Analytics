import { NextResponse } from "next/server";
import { requireMember } from "@/lib/server/supabase";
import { loadAll } from "@/lib/server/data";
import { buildWorkbook } from "@/lib/excel";

export const runtime = "nodejs";

/** Always built fresh from the database, so it is current on every download. */
export async function GET() {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const { players, matches, stats, tournaments } = await loadAll(auth.sb);
  const buf = await buildWorkbook(players, matches, stats, tournaments);
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="FTD-Analytics-${stamp}.xlsx"`,
      "cache-control": "no-store",
    },
  });
}
