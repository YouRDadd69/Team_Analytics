import Link from "next/link";
import { notFound } from "next/navigation";
import { userClient } from "@/lib/server/supabase";
import { loadAll } from "@/lib/server/data";
import { dashboardData, num, pct, playerStatsMap } from "@/lib/server/analytics";
import { LineCard } from "@/components/Charts";

export const dynamic = "force-dynamic";

export default async function PlayerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sb = await userClient();
  const { players, matches, stats } = await loadAll(sb);
  const p = players.find((x) => x.slug === slug);
  if (!p) notFound();

  const s = playerStatsMap(players, matches, stats).get(p.id)!;
  const d = dashboardData([p], matches, stats);
  const mine = stats.filter((x) => x.player_id === p.id);
  const playedMatches = matches.filter((m) => mine.some((x) => x.match_id === m.id));
  const recent = [...playedMatches].reverse().slice(0, 5).map((m) => mine.find((x) => x.match_id === m.id)!);
  const recentRating = recent.map((r) => r.rating).filter((v): v is number => v !== null);

  return (
    <>
      <h1>{p.display_name}</h1>
      {s.matches === 0 && <p className="muted">No matches recorded for this player yet. (Absence from a screenshot is not counted as a zero.)</p>}
      <div className="grid g4">
        {[
          ["Matches played", s.matches], ["Absent matches", s.matchesAbsent], ["Participation", pct(s.matchParticipation)], ["Avg elims", num(s.avgKills, 2)],
          ["Total elims", s.totalKills ?? "—"], ["Avg damage", num(s.avgDamage, 0)], ["Total damage", s.totalDamage ?? "—"],
          ["Avg survival (m)", num(s.avgSurvivalMin)], ["Avg assists", num(s.avgAssists, 2)], ["Avg rating", num(s.avgRating)],
          ["Avg healed", num(s.avgHealed, 0)], ["Rescue / Recall", `${s.totalRescue ?? "—"} / ${s.totalRecall ?? "—"}`],
          ["Contribution", pct(s.avgContribution)], ["Consistency", s.consistency === null ? "needs 3+ matches" : pct(s.consistency)],
          ["Best damage", s.bestDamage ? s.bestDamage.value : "—"], ["Best elims", s.bestKills ? s.bestKills.value : "—"],
          ["Recent form (avg rating, last 5)", recentRating.length ? num(recentRating.reduce((a, b) => a + b, 0) / recentRating.length) : "—"],
        ].map(([l, v]) => <div key={String(l)} className="card kpi"><b>{v}</b><span>{l}</span></div>)}
      </div>
      <p className="muted">Consistency = 1 − (std-dev ÷ mean) of damage, clamped 0–100%. It is an FTD Analytics measure, not an official PUBG metric.</p>

      <div className="grid g2" style={{ marginTop: 12 }}>
        <LineCard title="Damage" data={d.playerTrend("damage")} x="n" series={[p.display_name]} />
        <LineCard title="Eliminations" data={d.playerTrend("kills")} x="n" series={[p.display_name]} />
        <LineCard title="Survival (min)" data={d.playerTrend("survival_min")} x="n" series={[p.display_name]} />
        <LineCard title="Contribution %" data={d.playerTrend("contribution")} x="n" series={[p.display_name]} />
      </div>

      <div className="card tablewrap" style={{ marginTop: 12 }}>
        <h2>Match history</h2>
        <table>
          <thead><tr><th>Date</th><th>Map</th><th>Place</th><th>Elims</th><th>Damage</th><th>Survived</th><th>Rating</th><th /></tr></thead>
          <tbody>
            {[...playedMatches].reverse().map((m) => { const r = mine.find((x) => x.match_id === m.id)!; return (
              <tr key={m.id}><td>{m.played_at.slice(0, 10)}</td><td>{m.map ?? "?"}</td><td>{m.placement ? `#${m.placement}` : "?"}</td>
                <td>{r.kills ?? "—"}</td><td>{r.damage ?? "—"}</td><td>{r.survival_min ?? "—"}</td><td>{r.rating ?? "—"}</td>
                <td><Link href={`/matches/${m.id}`}>Open</Link></td></tr>); })}
          </tbody>
        </table>
      </div>
    </>
  );
}
