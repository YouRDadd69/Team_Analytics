import type { RawExtraction } from "../core/types.ts";

/**
 * OCR engine: a vision LLM reads the result screen directly and returns
 * structured JSON with per-field confidence.
 *
 * Why not Tesseract-only: the result screen is a stylised table over a
 * busy background with small numerals; plain OCR frequently merges columns
 * and misreads gamer tags (the exact failure mode this app must avoid).
 * A vision model understands the table layout, so column mix-ups are much
 * rarer, and it is resolution/device independent. It runs server-side (no
 * CDN scripts, no in-browser model download, so no hanging "Reading...").
 * Downstream code (parse.ts / confidence.ts) validates everything and
 * never trusts the model blindly.
 */

const PROMPT = `You are reading a PUBG Mobile post-match TEAM RESULT screenshot.
Return ONLY one JSON object, no prose, no markdown fences.

Schema:
{
 "layoutRecognized": boolean,   // true only if this is a PUBG Mobile team result table
 "match": {
   "placement": string|null,    // e.g. "#4/20" exactly as shown
   "map": string|null,          // Erangel, Miramar, Sanhok, Rondo, Vikendi, Livik, ...
   "mode": string|null,         // e.g. "Ranked Classic"
   "perspective": "TPP"|"FPP"|null,
   "teamMode": "Solo"|"Duo"|"Squad"|null,
   "date": string|null,         // YYYY-MM-DD only if a date is visibly printed
   "confidence": number         // 0..1
 },
 "players": [ {                 // one entry per VISIBLE table row, in order
   "ign": string,               // in-game name exactly as printed, keep case and symbols
   "kills": number|null,        // Eliminations column
   "assists": number|null,      // Assists column
   "damage": number|null,       // Damage column
   "survived": string|null,     // Survived column exactly as shown, e.g. "11.3m"
   "healed": number|null,       // Health Restored column
   "rescue": number|null,       // Rescue column
   "recall": number|null,       // Recall column
   "rating": number|null,       // Rating column
   "confidence": { "ign":0..1, "kills":0..1, "assists":0..1, "damage":0..1,
                   "survived":0..1, "healed":0..1, "rescue":0..1, "recall":0..1, "rating":0..1 }
 } ]
}

Rules:
- Read columns strictly by their header. Do not swap Damage and Eliminations.
- A printed "0" is the number 0. If a value is not visible or unreadable use null. NEVER guess or invent.
- Only include players actually visible. Do not add empty or placeholder rows.
- Lower the confidence for any digit that is blurry, cropped or ambiguous.
- If the image is not a PUBG Mobile team result screen, return {"layoutRecognized": false, "match": {}, "players": []}.`;

export class OcrError extends Error {
  constructor(message: string, public retryable: boolean) {
    super(message);
  }
}

export interface OcrResult {
  raw: RawExtraction;
  engine: string;
  durationMs: number;
}

export function extractJson(text: string): unknown {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
    throw new Error("Model did not return JSON");
  }
}

async function callOnce(
  image: Buffer,
  mime: string,
  signal: AbortSignal,
): Promise<RawExtraction> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new OcrError("ANTHROPIC_API_KEY is not configured", false);
  const model = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal,
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 2000,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mime, data: image.toString("base64") },
            },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const retryable = res.status === 429 || res.status >= 500;
    throw new OcrError(`Vision API ${res.status}: ${body.slice(0, 200)}`, retryable);
  }
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = data.content?.find((c) => c.type === "text")?.text ?? "";
  try {
    return extractJson(text) as RawExtraction;
  } catch {
    throw new OcrError("Vision model returned unparseable output", true);
  }
}

/** Timeout + bounded retries. Always resolves or throws; never hangs. */
export async function readResultScreen(
  image: Buffer,
  mime: string,
  opts: { timeoutMs?: number; attempts?: number } = {},
): Promise<OcrResult> {
  const timeoutMs = opts.timeoutMs ?? 45_000;
  const attempts = opts.attempts ?? 3;
  const started = Date.now();
  let lastErr: unknown;

  for (let i = 1; i <= attempts; i++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const raw = await callOnce(image, mime, ctrl.signal);
      return {
        raw,
        engine: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
        durationMs: Date.now() - started,
      };
    } catch (e) {
      lastErr = e;
      const aborted = (e as Error).name === "AbortError";
      const retryable = aborted || (e instanceof OcrError ? e.retryable : true);
      if (!retryable || i === attempts) break;
      await new Promise((r) => setTimeout(r, 800 * i));
    } finally {
      clearTimeout(timer);
    }
  }
  if ((lastErr as Error)?.name === "AbortError")
    throw new OcrError(`OCR timed out after ${timeoutMs / 1000}s`, true);
  throw lastErr instanceof Error ? lastErr : new OcrError("OCR failed", true);
}
