import type { SupabaseClient } from "@supabase/supabase-js";
import type { MatchRow, TeamMatch } from "../core/stats.ts";

export interface Filters {
  from?: string;
  to?: string;
  map?: string;
  tournament?: string;
  player?: string; // slug
}

export interface PlayerRec { id: string; display_name: string; slug: string; is_tryout: boolean; active: boolean }
export interface MatchRec {
  id: string; played_at: string; map: string | null; mode: string | null;
  perspective: string | null; team_mode: string | null; placement: number | null;
  total_teams: number | null; status: string; provisional: boolean;
  tournament_id: string | null; screenshot_id: string | null; warnings: string[];
}
export interface StatRec {
  id: string; match_id: string; player_id: string | null; ign_raw: string;
  kills: number | null; assists: number | null; damage: number | null;
  survival_min: number | null; healed: number | null; rescue: number | null;
  recall: number | null; rating: number | null; contribution: number | null;
  field_status: Record<string, string>;
}

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function loadAll(sb: SupabaseClient, f: Filters = {}) {
  const { data: players } = await sb.from("players").select("id,display_name,slug,is_tryout,active").order("display_name");
  const { data: tournaments } = await sb.from("tournaments").select("id,name,kind");

  let q = sb.from("matches").select("*").order("played_at", { ascending: true });
  if (f.from) q = q.gte("played_at", f.from);
  if (f.to) q = q.lte("played_at", f.to + "T23:59:59");
  if (f.map) q = q.eq("map", f.map);
  if (f.tournament) q = q.eq("tournament_id", f.tournament);
  const { data: matches } = await q;

  const ids = (matches ?? []).map((m) => m.id);
  const stats: StatRec[] = [];
  // chunk to keep URLs short
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await sb.from("match_player_stats").select("*").in("match_id", ids.slice(i, i + 100));
    for (const r of data ?? [])
      stats.push({
        ...r,
        kills: n(r.kills), assists: n(r.assists), damage: n(r.damage),
        survival_min: n(r.survival_min), healed: n(r.healed), rescue: n(r.rescue),
        recall: n(r.recall), rating: n(r.rating), contribution: n(r.contribution),
      });
  }
  return {
    players: (players ?? []) as PlayerRec[],
    tournaments: tournaments ?? [],
    matches: (matches ?? []) as MatchRec[],
    stats,
  };
}

export function toMatchRow(s: StatRec, m: MatchRec): MatchRow {
  return {
    matchId: m.id, playedAt: m.played_at, kills: s.kills, assists: s.assists,
    damage: s.damage, survivalMin: s.survival_min, healed: s.healed,
    rescue: s.rescue, recall: s.recall, rating: s.rating, contribution: s.contribution,
  };
}

export function toTeamMatches(matches: MatchRec[], stats: StatRec[]): TeamMatch[] {
  return matches.map((m) => ({
    matchId: m.id,
    placement: m.placement,
    // all visible rows, incl. teammates not yet registered: they are on the team
    players: stats.filter((s) => s.match_id === m.id).map((s) => toMatchRow(s, m)),
  }));
}
