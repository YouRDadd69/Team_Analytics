import Link from "next/link";
import { userClient } from "@/lib/server/supabase";
import { loadAll } from "@/lib/server/data";
import { num, pct, playerStatsMap } from "@/lib/server/analytics";

export const dynamic = "force-dynamic";

export default async function Players() {
  const sb = await userClient();
  const { players, matches, stats } = await loadAll(sb);
  const ps = playerStatsMap(players, matches, stats);
  return (
    <>
      <h1>Player Profiles</h1>
      <div className="card tablewrap">
        <table>
          <thead><tr><th>Player</th><th>Matches</th><th>Participation</th><th>Avg elims</th><th>Avg damage</th><th>Avg rating</th><th>Contribution</th></tr></thead>
          <tbody>
            {players.filter((p) => p.active).map((p) => { const s = ps.get(p.id)!; return (
              <tr key={p.id}>
                <td><Link href={`/players/${p.slug}`}>{p.display_name}</Link></td>
                <td>{s.matches}</td><td>{pct(s.matchParticipation)}</td><td>{num(s.avgKills, 2)}</td>
                <td>{num(s.avgDamage, 0)}</td><td>{num(s.avgRating)}</td><td>{pct(s.avgContribution)}</td>
              </tr>); })}
          </tbody>
        </table>
      </div>
    </>
  );
}
