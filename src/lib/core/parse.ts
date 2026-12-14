import {
  FIELD_KEYS,
  type Field,
  type FieldKey,
  type NormalizedMatch,
  type NormalizedPlayer,
  type RawExtraction,
  type RawPlayerRow,
} from "./types.ts";

/** Below this a reading is treated as uncertain (not trusted in statistics). */
export const UNCERTAIN_BELOW = 0.5;

function clamp01(n: unknown, fallback: number): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(1, Math.max(0, v));
}

/** Parse "1,234", "98", 98 -> number. Anything else -> null. Never guesses. */
export function parseCount(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

export function parseRating(v: unknown): number | null {
  const n = parseCount(v);
  return n;
}

/**
 * Survival time -> minutes (decimal).
 * Accepts "11.3m", "11m 20s", "11:20", "45s", or a bare number (minutes).
 */
export function parseSurvivalMinutes(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  let m = s.match(/^(\d+(?:\.\d+)?)\s*m(?:in)?$/);
  if (m) return Number(m[1]);
  m = s.match(/^(\d+)\s*m(?:in)?\s*(\d+)\s*s(?:ec)?$/);
  if (m) return Number(m[1]) + Number(m[2]) / 60;
  m = s.match(/^(\d+):(\d{2})$/);
  if (m && Number(m[2]) < 60) return Number(m[1]) + Number(m[2]) / 60;
  m = s.match(/^(\d+(?:\.\d+)?)\s*s(?:ec)?$/);
  if (m) return Number(m[1]) / 60;
  m = s.match(/^\d+(\.\d+)?$/);
  if (m) return Number(s);
  return null;
}

/** "#4/20" | "4/20" | 4 -> {placement:4,totalTeams:20} */
export function parsePlacement(
  placement: unknown,
  totalTeams?: unknown,
): { placement: number | null; totalTeams: number | null } {
  let p: number | null = null;
  let t: number | null = null;
  if (typeof placement === "number") p = placement;
  else if (typeof placement === "string") {
    const m = placement.match(/#?\s*(\d{1,3})\s*(?:\/\s*(\d{1,3}))?/);
    if (m) {
      p = Number(m[1]);
      if (m[2]) t = Number(m[2]);
    }
  }
  const tt = parseCount(totalTeams);
  if (tt !== null) t = tt;
  if (p !== null && (p < 1 || p > 100)) p = null;
  if (t !== null && (t < 1 || t > 100)) t = null;
  if (p !== null && t !== null && p > t) p = null;
  return { placement: p, totalTeams: t };
}

const MAP_ALIASES: Record<string, string> = {
  erangel: "Erangel",
  miramar: "Miramar",
  sanhok: "Sanhok",
  vikendi: "Vikendi",
  rondo: "Rondo",
  livik: "Livik",
  karakin: "Karakin",
  nusa: "Nusa",
};

export function normalizeMap(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const k = v.trim().toLowerCase();
  if (!k) return null;
  return MAP_ALIASES[k] ?? v.trim();
}

function normalizePerspective(v: unknown): "TPP" | "FPP" | null {
  const s = String(v ?? "").toUpperCase();
  if (s.includes("TPP")) return "TPP";
  if (s.includes("FPP")) return "FPP";
  return null;
}

function normalizeTeamMode(v: unknown): "Solo" | "Duo" | "Squad" | null {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("squad")) return "Squad";
  if (s.includes("duo")) return "Duo";
  if (s.includes("solo")) return "Solo";
  return null;
}

function normalizeDate(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function buildField(
  parsed: number | null,
  rawPresent: boolean,
  confidence: number,
): Field {
  if (!rawPresent || parsed === null)
    return { value: null, status: "missing", confidence: 0 };
  if (confidence < UNCERTAIN_BELOW)
    return { value: parsed, status: "uncertain", confidence };
  return { value: parsed, status: "value", confidence };
}

function normalizePlayer(row: RawPlayerRow): NormalizedPlayer | null {
  const ign = typeof row.ign === "string" ? row.ign.trim() : "";
  if (!ign) return null;
  const conf = row.confidence ?? {};
  const c = (k: string) => clamp01(conf[k], 0.75);

  const rawByKey: Record<FieldKey, unknown> = {
    kills: row.kills,
    assists: row.assists,
    damage: row.damage,
    survivalMin: row.survived,
    healed: row.healed,
    rescue: row.rescue,
    recall: row.recall,
    rating: row.rating,
  };
  const parsers: Record<FieldKey, (v: unknown) => number | null> = {
    kills: parseCount,
    assists: parseCount,
    damage: parseCount,
    survivalMin: parseSurvivalMinutes,
    healed: parseCount,
    rescue: parseCount,
    recall: parseCount,
    rating: parseRating,
  };
  // confidence keys from the model use the prompt's names
  const confKey: Record<FieldKey, string> = {
    kills: "kills",
    assists: "assists",
    damage: "damage",
    survivalMin: "survived",
    healed: "healed",
    rescue: "rescue",
    recall: "recall",
    rating: "rating",
  };

  const fields = {} as Record<FieldKey, Field>;
  for (const k of FIELD_KEYS) {
    const raw = rawByKey[k];
    const present = raw !== undefined && raw !== null && raw !== "";
    fields[k] = buildField(parsers[k](raw), present, c(confKey[k]));
  }
  return { ign, ignConfidence: c("ign"), fields };
}

/** Validate + normalise the model's JSON. Never invents missing values. */
export function normalizeExtraction(raw: RawExtraction): NormalizedMatch {
  const m = raw.match ?? {};
  const { placement, totalTeams } = parsePlacement(m.placement, m.totalTeams);
  const players: NormalizedPlayer[] = [];
  const seen = new Set<string>();
  for (const row of raw.players ?? []) {
    const p = normalizePlayer(row);
    if (!p) continue;
    const key = p.ign.toLowerCase();
    if (seen.has(key)) continue; // same row read twice
    seen.add(key);
    players.push(p);
  }
  return {
    layoutRecognized: raw.layoutRecognized === true && players.length > 0,
    placement,
    totalTeams,
    map: normalizeMap(m.map),
    mode: typeof m.mode === "string" && m.mode.trim() ? m.mode.trim() : null,
    perspective: normalizePerspective(m.perspective),
    teamMode: normalizeTeamMode(m.teamMode),
    date: normalizeDate(m.date),
    confidence: clamp01(m.confidence, 0.75),
    players,
  };
}
