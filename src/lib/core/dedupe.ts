import { createHash } from "node:crypto";
import type { NormalizedMatch } from "./types.ts";

/**
 * Stable fingerprint of a match reading: map + placement + every visible
 * player's confirmed core stats, order-independent. Identical screenshots
 * (even different files / re-compressions) give the same fingerprint.
 */
export function matchFingerprint(m: NormalizedMatch): string {
  const rows = m.players
    .map((p) =>
      [
        p.ign.toLowerCase(),
        p.fields.kills.value,
        p.fields.damage.value,
        p.fields.survivalMin.value === null
          ? "-"
          : p.fields.survivalMin.value.toFixed(1),
        p.fields.rating.value,
      ].join(":"),
    )
    .sort();
  const base = [m.map ?? "?", m.placement ?? "?", m.totalTeams ?? "?", ...rows].join("|");
  return createHash("sha256").update(base).digest("hex");
}

export type Relation = "duplicate" | "separate" | "uncertain";

function sameStats(
  a: NormalizedMatch["players"][number],
  b: NormalizedMatch["players"][number],
): boolean {
  return (
    a.fields.kills.value === b.fields.kills.value &&
    a.fields.damage.value === b.fields.damage.value &&
    a.fields.rating.value === b.fields.rating.value
  );
}

/**
 * Relationship between two readings.
 *  duplicate : identical fingerprint.
 *  uncertain : same map+placement, and every player that appears in BOTH has
 *              identical stats, but the player sets differ (e.g. a cropped or
 *              scrolled screenshot). Stored as separate provisional records;
 *              NEVER auto-merged.
 *  separate  : anything else. Stats are never combined across matches.
 */
export function relate(a: NormalizedMatch, b: NormalizedMatch): Relation {
  if (matchFingerprint(a) === matchFingerprint(b)) return "duplicate";
  if (a.map !== b.map || a.placement !== b.placement) return "separate";
  const bByIgn = new Map(b.players.map((p) => [p.ign.toLowerCase(), p]));
  let shared = 0;
  for (const p of a.players) {
    const q = bByIgn.get(p.ign.toLowerCase());
    if (!q) continue;
    shared++;
    if (!sameStats(p, q)) return "separate";
  }
  return shared >= 2 ? "uncertain" : "separate";
}

/** Group a batch of readings: returns, per input index, the index of the first duplicate (or null). */
export function findBatchDuplicates(ms: NormalizedMatch[]): (number | null)[] {
  const firstByFp = new Map<string, number>();
  return ms.map((m, i) => {
    const fp = matchFingerprint(m);
    const first = firstByFp.get(fp);
    if (first === undefined) {
      firstByFp.set(fp, i);
      return null;
    }
    return first;
  });
}
