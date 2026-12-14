/**
 * Aggregate player statistics. Only confirmed values (status "value") are
 * used. Missing / uncertain / absent are never treated as zero.
 */
export interface MatchRow {
  matchId: string;
  playedAt: string; // ISO
  kills: number | null;
  assists: number | null;
  damage: number | null;
  survivalMin: number | null;
  healed: number | null;
  rescue: number | null;
  recall: number | null;
  rating: number | null;
  contribution: number | null; // 0..1
}

export interface PlayerStats {
  matches: number;
  matchParticipation: number | null; // matches played / total team matches
  /** Team matches where this player was not in the screenshot (absent: not a zero, not averaged). */
  matchesAbsent: number;
  totalKills: number | null;
  avgKills: number | null;
  totalDamage: number | null;
  avgDamage: number | null;
  avgSurvivalMin: number | null;
  totalAssists: number | null;
  avgAssists: number | null;
  avgRating: number | null;
  avgHealed: number | null;
  totalRescue: number | null;
  totalRecall: number | null;
  avgContribution: number | null;
  bestDamage: { value: number; matchId: string } | null;
  bestKills: { value: number; matchId: string } | null;
  /**
   * Consistency (documented, NOT an official metric):
   * 1 - (stddev(damage) / mean(damage)), clamped to 0..1, population stddev,
   * requires >= 3 matches with confirmed damage and mean > 0.
   */
  consistency: number | null;
}

const nums = (xs: (number | null)[]): number[] =>
  xs.filter((x): x is number => x !== null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const avg = (xs: number[]) => (xs.length ? sum(xs) / xs.length : null);
const total = (xs: number[]) => (xs.length ? sum(xs) : null);

export function consistencyScore(values: number[]): number | null {
  if (values.length < 3) return null;
  const mean = sum(values) / values.length;
  if (mean <= 0) return null;
  const variance = sum(values.map((v) => (v - mean) ** 2)) / values.length;
  const cv = Math.sqrt(variance) / mean;
  return Math.min(1, Math.max(0, 1 - cv));
}

function best(rows: MatchRow[], key: "damage" | "kills") {
  let b: { value: number; matchId: string } | null = null;
  for (const r of rows) {
    const v = r[key];
    if (v !== null && (b === null || v > b.value)) b = { value: v, matchId: r.matchId };
  }
  return b;
}

export function computePlayerStats(
  rows: MatchRow[],
  totalTeamMatches: number,
): PlayerStats {
  const dmg = nums(rows.map((r) => r.damage));
  return {
    matches: rows.length,
    matchParticipation:
      totalTeamMatches > 0 ? rows.length / totalTeamMatches : null,
    matchesAbsent: Math.max(0, totalTeamMatches - rows.length),
    totalKills: total(nums(rows.map((r) => r.kills))),
    avgKills: avg(nums(rows.map((r) => r.kills))),
    totalDamage: total(dmg),
    avgDamage: avg(dmg),
    avgSurvivalMin: avg(nums(rows.map((r) => r.survivalMin))),
    totalAssists: total(nums(rows.map((r) => r.assists))),
    avgAssists: avg(nums(rows.map((r) => r.assists))),
    avgRating: avg(nums(rows.map((r) => r.rating))),
    avgHealed: avg(nums(rows.map((r) => r.healed))),
    totalRescue: total(nums(rows.map((r) => r.rescue))),
    totalRecall: total(nums(rows.map((r) => r.recall))),
    avgContribution: avg(nums(rows.map((r) => r.contribution))),
    bestDamage: best(rows, "damage"),
    bestKills: best(rows, "kills"),
    consistency: consistencyScore(dmg),
  };
}

export interface TeamMatch {
  matchId: string;
  placement: number | null;
  players: MatchRow[];
}

export interface TeamSummary {
  totalMatches: number;
  totalKills: number | null;
  totalDamage: number | null;
  avgPlacement: number | null;
  avgSurvivalMin: number | null; // mean of per-player survival, per match, then across matches
  avgContribution: number | null;
}

export function computeTeamSummary(matches: TeamMatch[]): TeamSummary {
  const kills = nums(matches.flatMap((m) => m.players.map((p) => p.kills)));
  const dmg = nums(matches.flatMap((m) => m.players.map((p) => p.damage)));
  const surv = nums(
    matches.map((m) => avg(nums(m.players.map((p) => p.survivalMin)))),
  );
  const contrib = nums(matches.flatMap((m) => m.players.map((p) => p.contribution)));
  return {
    totalMatches: matches.length,
    totalKills: total(kills),
    totalDamage: total(dmg),
    avgPlacement: avg(nums(matches.map((m) => m.placement))),
    avgSurvivalMin: avg(surv),
    avgContribution: avg(contrib),
  };
}
