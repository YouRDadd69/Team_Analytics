import { computePlayerStats, computeTeamSummary, type PlayerStats } from "../core/stats.ts";
import { toMatchRow, toTeamMatches, type MatchRec, type PlayerRec, type StatRec } from "./data.ts";

export const r1 = (v: number | null, d = 1) => (v === null ? null : Number(v.toFixed(d)));
export const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
export const num = (v: number | null, d = 1) => (v === null ? "—" : v.toFixed(d));
export const dayLabel = (iso: string) => iso.slice(5, 10);

export function playerStatsMap(players: PlayerRec[], matches: MatchRec[], stats: StatRec[]) {
  const mById = new Map(matches.map((m) => [m.id, m]));
  const out = new Map<string, PlayerStats>();
  for (const p of players) {
    const rows = stats.filter((s) => s.player_id === p.id && mById.has(s.match_id)).map((s) => toMatchRow(s, mById.get(s.match_id)!));
    out.set(p.id, computePlayerStats(rows, matches.length));
  }
  return out;
}

export function dashboardData(players: PlayerRec[], matches: MatchRec[], stats: StatRec[]) {
  const pStats = playerStatsMap(players, matches, stats);
  const team = computeTeamSummary(toTeamMatches(matches, stats));
  const per = players.map((p) => ({ p, s: pStats.get(p.id)! }));

  const withData = per.filter((x) => x.s.matches > 0);
  // "Best performing" = highest average Balanced Contribution (documented in README); ties/none -> null
  const best = withData.filter((x) => x.s.avgContribution !== null).sort((a, b) => b.s.avgContribution! - a.s.avgContribution!)[0] ?? null;
  const consistent = withData.filter((x) => x.s.consistency !== null).sort((a, b) => b.s.consistency! - a.s.consistency!)[0] ?? null;

  const bar = per.map(({ p, s }) => ({
    player: p.display_name,
    damage: r1(s.avgDamage, 0), kills: r1(s.avgKills, 2), survival: r1(s.avgSurvivalMin),
    rating: r1(s.avgRating), contribution: s.avgContribution === null ? null : r1(s.avgContribution * 100),
  }));
  const pie = per.map(({ p, s }) => ({ name: p.display_name, value: s.avgContribution === null ? 0 : s.avgContribution * 100 }));

  const trend = matches.map((m, i) => {
    const rows = stats.filter((s) => s.match_id === m.id);
    const sumOrNull = (k: "damage" | "kills") => {
      const v = rows.map((r) => r[k]).filter((x): x is number => x !== null);
      return v.length ? v.reduce((a, b) => a + b, 0) : null;
    };
    return { n: `#${i + 1} ${dayLabel(m.played_at)}`, damage: sumOrNull("damage"), kills: sumOrNull("kills"), placement: m.placement };
  });

  const playerTrend = (key: "damage" | "kills" | "rating" | "survival_min" | "contribution") =>
    matches.map((m, i) => {
      const row: Record<string, string | number | null> = { n: `#${i + 1} ${dayLabel(m.played_at)}` };
      for (const p of players) {
        const s = stats.find((x) => x.match_id === m.id && x.player_id === p.id);
        const v = s ? s[key] : null; // absent player -> null (gap), never 0
        row[p.display_name] = v === null ? null : key === "contribution" ? r1(v * 100) : v;
      }
      return row;
    });

  return { team, per, best, consistent, bar, pie, trend, playerTrend };
}
