import { FIELD_KEYS, type NormalizedMatch, type ProcessingStatus } from "./types.ts";

export const HIGH = 0.9;
export const MEDIUM = 0.7;

export type Tier = "high" | "medium" | "low";

export function tier(c: number): Tier {
  return c >= HIGH ? "high" : c >= MEDIUM ? "medium" : "low";
}

export interface Assessment {
  status: ProcessingStatus;
  tier: Tier;
  warnings: string[];
  problems: string[]; // sanity failures
}

/**
 * Decide how a reading is stored.
 *  FAILED            : layout not recognised / no players / nothing usable.
 *  NEEDS_CORRECTION  : any low-confidence/uncertain field, or sanity failure.
 *  PARTIALLY_PROCESSED: medium confidence somewhere, or match-level info
 *                      (map/placement) missing, or a column missing.
 *  SUCCESS           : everything high confidence.
 * Low-confidence records are still saved (with the screenshot kept) but are
 * flagged so statistics exclude uncertain fields.
 */
export function assess(m: NormalizedMatch): Assessment {
  const warnings: string[] = [];
  const problems: string[] = [];

  if (!m.layoutRecognized || m.players.length === 0)
    return {
      status: "FAILED",
      tier: "low",
      warnings,
      problems: ["Result-screen layout not recognised or no player rows found"],
    };

  let minConf = m.confidence;
  let anyUncertain = false;
  let anyMissing = false;

  for (const p of m.players) {
    minConf = Math.min(minConf, p.ignConfidence);
    for (const k of FIELD_KEYS) {
      const f = p.fields[k];
      if (f.status === "missing") {
        anyMissing = true;
        warnings.push(`${p.ign}: ${k} not readable`);
        continue;
      }
      minConf = Math.min(minConf, f.confidence);
      if (f.status === "uncertain") {
        anyUncertain = true;
        warnings.push(`${p.ign}: ${k} uncertain (${f.confidence.toFixed(2)})`);
      }
    }
    // sanity checks (catch column mix-ups, e.g. damage <-> kills)
    const f = p.fields;
    if (f.kills.value !== null && f.kills.value > 60)
      problems.push(`${p.ign}: ${f.kills.value} eliminations is implausible`);
    if (f.rating.value !== null && f.rating.value > 100)
      problems.push(`${p.ign}: rating ${f.rating.value} out of range`);
    if (f.survivalMin.value !== null && f.survivalMin.value > 60)
      problems.push(`${p.ign}: survival ${f.survivalMin.value}m out of range`);
    if (
      f.kills.value !== null &&
      f.damage.value !== null &&
      f.kills.value > 0 &&
      f.damage.value === 0
    )
      problems.push(`${p.ign}: eliminations with 0 damage (columns swapped?)`);
  }

  if (m.map === null) warnings.push("Map not detected");
  if (m.placement === null) warnings.push("Placement not detected");

  const t = tier(minConf);
  let status: ProcessingStatus;
  if (problems.length || anyUncertain || t === "low") status = "NEEDS_CORRECTION";
  else if (t === "medium" || anyMissing || m.map === null || m.placement === null)
    status = "PARTIALLY_PROCESSED";
  else status = "SUCCESS";

  return { status, tier: t, warnings, problems };
}
