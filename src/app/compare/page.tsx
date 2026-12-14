import { userClient } from "@/lib/server/supabase";
import { loadAll } from "@/lib/server/data";
import { dashboardData, num, pct, playerStatsMap } from "@/lib/server/analytics";
import { LineCard } from "@/components/Charts";
import type { PlayerStats } from "@/lib/core/stats";

export const dynamic = "force-dynamic";

export default async function Compare({ searchParams }: { searchParams: Promise<{ p?: string | string[] }> }) {
  const q = await searchParams;
  const picked = new Set(Array.isArray(q.p) ? q.p : q.p ? [q.p] : []);
  const sb = await userClient();
  const { players, matches, stats } = await loadAll(sb);
  const chosen = players.filter((p) => picked.has(p.slug));
  const ps = playerStatsMap(players, matches, stats);
  const d = dashboardData(chosen, matches, stats);

  return (
    <>
      <h1>Player Comparison</h1>
      <form className="row card" style={{ marginBottom: 12 }}>
        {players.filter((p) => p.active).map((p) => (
          <label key={p.id} className="row" style={{ gap: 4 }}>
            <input type="checkbox" name="p" value={p.slug} defaultChecked={picked.has(p.slug)} style={{ padding: 0 }} /> {p.display_name}
          </label>
        ))}
        <button className="primary">Compare</button>
      </form>
      {chosen.length < 2 ? <p className="muted">Select two or more players.</p> : (
        <>
          <div className="card tablewrap">
            <table>
              <thead><tr><th>Metric</th>{chosen.map((p) => <th key={p.id}>{p.display_name}</th>)}</tr></thead>
              <tbody>
                {([
                  ["Matches", (s) => String(s.matches)],
                  ["Avg elims", (s) => num(s.avgKills, 2)],
                  ["Avg damage", (s) => num(s.avgDamage, 0)],
                  ["Avg survival (m)", (s) => num(s.avgSurvivalMin)],
                  ["Avg rating", (s) => num(s.avgRating)],
                  ["Avg contribution", (s) => pct(s.avgContribution)],
                  ["Consistency", (s) => pct(s.consistency)],
                ] as [string, (s: PlayerStats) => string][]).map(([l, fn]) => (
                  <tr key={l}><td>{l}</td>{chosen.map((p) => <td key={p.id}>{fn(ps.get(p.id)!)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid g2" style={{ marginTop: 12 }}>
            <LineCard title="Damage by match" data={d.playerTrend("damage")} x="n" series={chosen.map((p) => p.display_name)} />
            <LineCard title="Rating by match" data={d.playerTrend("rating")} x="n" series={chosen.map((p) => p.display_name)} />
          </div>
        </>
      )}
    </>
  );
}
