import type { AliasRecord } from "./types.ts";

// Characters OCR / vision models commonly confuse inside gamer tags.
const CONFUSABLES: Record<string, string> = {
  "0": "o",
  "1": "l",
  "|": "l",
  "!": "i",
  "5": "s",
  "$": "s",
  "3": "e",
  "8": "b",
};

export function normalizeIgn(s: string): string {
  let out = "";
  for (const ch of s.toLowerCase().normalize("NFKD")) {
    const mapped = CONFUSABLES[ch] ?? ch;
    if (/[a-z]/.test(mapped)) out += mapped;
  }
  return out;
}

/** URL-safe slug from an in-game name (keeps digits, unlike normalizeIgn). */
export function slugify(s: string): string {
  const out = s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return out || "player";
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

export function similarity(a: string, b: string): number {
  const m = Math.max(a.length, b.length);
  return m === 0 ? 1 : 1 - levenshtein(a, b) / m;
}

export interface AliasMatch {
  playerId: string;
  alias: string;
  method: "exact" | "normalized" | "fuzzy";
  score: number;
}

export const FUZZY_THRESHOLD = 0.8;
export const FUZZY_MARGIN = 0.1;

/**
 * Resolve an in-game name read from a screenshot to a registered player.
 * Returns null when nothing matches confidently. Unknown names are never
 * force-assigned to a player (they may be a teammate/stand-in or opponent).
 */
export function matchAlias(
  ign: string,
  aliases: AliasRecord[],
): AliasMatch | null {
  const trimmed = ign.trim();
  if (!trimmed) return null;

  const exact = aliases.find((a) => a.alias === trimmed);
  if (exact)
    return { playerId: exact.playerId, alias: exact.alias, method: "exact", score: 1 };

  const n = normalizeIgn(trimmed);
  if (!n) return null;

  const normHits = aliases.filter((a) => normalizeIgn(a.alias) === n);
  const normPlayers = new Set(normHits.map((a) => a.playerId));
  if (normPlayers.size === 1)
    return {
      playerId: normHits[0].playerId,
      alias: normHits[0].alias,
      method: "normalized",
      score: 0.98,
    };
  if (normPlayers.size > 1) return null; // ambiguous

  // Fuzzy: best score per player, must clear threshold and beat runner-up.
  const best = new Map<string, { alias: string; score: number }>();
  for (const a of aliases) {
    const s = similarity(n, normalizeIgn(a.alias));
    const cur = best.get(a.playerId);
    if (!cur || s > cur.score) best.set(a.playerId, { alias: a.alias, score: s });
  }
  const ranked = [...best.entries()].sort((x, y) => y[1].score - x[1].score);
  if (!ranked.length) return null;
  const [topId, top] = ranked[0];
  const second = ranked[1]?.[1].score ?? 0;
  if (top.score >= FUZZY_THRESHOLD && top.score - second >= FUZZY_MARGIN)
    return { playerId: topId, alias: top.alias, method: "fuzzy", score: top.score };
  return null;
}
