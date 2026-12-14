import { revalidatePath } from "next/cache";
import { userClient } from "@/lib/server/supabase";
import { loadAll } from "@/lib/server/data";
import { computeTeamSummary } from "@/lib/core/stats";
import { toTeamMatches } from "@/lib/server/data";
import { num } from "@/lib/server/analytics";

export const dynamic = "force-dynamic";

async function create(fd: FormData) {
  "use server";
  const name = String(fd.get("name") ?? "").trim();
  if (!name) return;
  const sb = await userClient();
  await sb.from("tournaments").insert({ name, kind: String(fd.get("kind") ?? "scrim") });
  revalidatePath("/tournaments");
}

async function assign(fd: FormData) {
  "use server";
  const sb = await userClient();
  await sb.from("matches").update({ tournament_id: String(fd.get("tournament") ?? "") || null }).eq("id", String(fd.get("match")));
  revalidatePath("/tournaments");
}

export default async function Tournaments() {
  const sb = await userClient();
  const { matches, stats, tournaments } = await loadAll(sb);
  const loose = matches.filter((m) => !m.tournament_id).slice(-10).reverse();
  return (
    <>
      <h1>Tournament Analysis</h1>
      <form action={create} className="row card" style={{ marginBottom: 12 }}>
        <input name="name" placeholder="New event name (e.g. Scrim Night 12)" required />
        <select name="kind"><option>scrim</option><option>tournament</option><option>ranked</option><option>other</option></select>
        <button className="primary">Create</button>
      </form>
      <div className="card tablewrap">
        <table>
          <thead><tr><th>Event</th><th>Type</th><th>Matches</th><th>Elims</th><th>Damage</th><th>Avg place</th></tr></thead>
          <tbody>
            {tournaments.map((t) => {
              const ms = matches.filter((m) => m.tournament_id === t.id);
              const s = computeTeamSummary(toTeamMatches(ms, stats));
              return <tr key={t.id}><td>{t.name}</td><td>{t.kind}</td><td>{s.totalMatches}</td><td>{s.totalKills ?? "—"}</td><td>{s.totalDamage ?? "—"}</td><td>{num(s.avgPlacement)}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      {tournaments.length > 0 && loose.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <h2>Assign recent matches to an event</h2>
          {loose.map((m) => (
            <form key={m.id} action={assign} className="row" style={{ marginBottom: 6 }}>
              <input type="hidden" name="match" value={m.id} />
              <span style={{ minWidth: 200 }}>{m.played_at.slice(0, 10)} · {m.map ?? "?"} · {m.placement ? `#${m.placement}` : "?"}</span>
              <select name="tournament">{tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
              <button>Assign</button>
            </form>
          ))}
        </div>
      )}
    </>
  );
}
