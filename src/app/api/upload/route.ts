import { NextResponse } from "next/server";
import { requireMember } from "@/lib/server/supabase";
import { processScreenshot } from "@/lib/server/pipeline";

export const runtime = "nodejs";
export const maxDuration = 120; // OCR has its own 45s x3 bound; this caps the whole request

/**
 * One screenshot per request. The client sends files sequentially, so
 * progress is real (one finished request = one finished screenshot) and
 * one bad file can never block the rest.
 */
export async function POST(req: Request) {
  const auth = await requireMember();
  if (!auth) return NextResponse.json({ status: "FAILED", message: "Not authorised." }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ status: "FAILED", message: "Upload was malformed or too large." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof File))
    return NextResponse.json({ status: "FAILED", message: "No file received." }, { status: 400 });

  const outcome = await processScreenshot(
    { name: file.name, type: file.type, bytes: Buffer.from(await file.arrayBuffer()) },
    {
      userId: auth.userId,
      sb: auth.sb,
      tournamentId: (form.get("tournamentId") as string) || null,
    },
  );
  return NextResponse.json(outcome);
}
