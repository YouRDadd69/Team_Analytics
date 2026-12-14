import Link from "next/link";
import { userClient } from "@/lib/server/supabase";
import { loadAll } from "@/lib/server/data";

export const dynamic = "force-dynamic";

export default async function Matches({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const f = await searchParams;
  const sb = await userClient();
  const { matches, stats, tournaments } = await loadAll(sb, f);
  const tName = new Map(tournaments.map((t) => [t.id, t.name]));
  const rows = [...matches].reverse();

  return (
    <>
      <h1>Match History</h1>
      <form className="row card" style={{ marginBottom: 12 }}>
        <input type="date" name="from" defaultValue={f.from} />
        <input type="date" name="to" defaultValue={f.to} />
        <select name="map" defaultValue={f.map ?? ""}><option value="">All maps</option>{["Erangel", "Miramar", "Sanhok", "Rondo", "Vikendi", "Livik"].map((m) => <option key={m}>{m}</option>)}</select>
        <select name="tournament" defaultValue={f.tournament ?? ""}><option value="">All events</option>{tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <button className="primary">Filter</button>
      </form>
      <div className="card tablewrap">
        <table>
          <thead><tr><th>Date</th><th>Map</th><th>Mode</th><th>Place</th><th>Players</th><th>Event</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td>{m.played_at.slice(0, 10)}</td><td>{m.map ?? "?"}</td>
                <td>{[m.mode, m.perspective, m.team_mode].filter(Boolean).join(" ")}</td>
                <td>{m.placement ? `#${m.placement}/${m.total_teams ?? "?"}` : "?"}</td>
                <td>{stats.filter((s) => s.match_id === m.id).length}</td>
                <td>{m.tournament_id ? tName.get(m.tournament_id) : "—"}</td>
                <td><span className={`badge ${m.status}`}>{m.status.replace("_", " ")}</span></td>
                <td><Link href={`/matches/${m.id}`}>Open</Link></td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="muted">No matches yet. Upload a screenshot to get started.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
