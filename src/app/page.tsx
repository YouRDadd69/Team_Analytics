import Link from "next/link";
import { userClient } from "@/lib/server/supabase";
import { loadAll } from "@/lib/server/data";
import { dashboardData, num } from "@/lib/server/analytics";
import { BarCard, LineCard, PieCard } from "@/components/Charts";

export const dynamic = "force-dynamic";

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const f = await searchParams;
  const sb = await userClient();
  const { players, matches, stats, tournaments } = await loadAll(sb, f);
  // tryouts are tracked (and counted in team totals) but kept out of the core-six charts unless selected
  const shown = f.player ? players.filter((p) => p.slug === f.player) : players.filter((p) => p.active && !p.is_tryout);
  const d = dashboardData(shown, matches, stats);
  const maps = [...new Set(matches.map((m) => m.map).filter(Boolean))] as string[];

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Dashboard</h1>
        <Link className="btn primary" href="/upload">Upload match</Link>
      </div>

      <form className="row card" style={{ marginBottom: 12 }}>
        <input type="date" name="from" defaultValue={f.from} aria-label="From" />
        <input type="date" name="to" defaultValue={f.to} aria-label="To" />
        <select name="map" defaultValue={f.map ?? ""}><option value="">All maps</option>{["Erangel","Miramar","Sanhok","Rondo", ...maps.filter((m) => !["Erangel","Miramar","Sanhok","Rondo"].includes(m))].map((m) => <option key={m}>{m}</option>)}</select>
        <select name="tournament" defaultValue={f.tournament ?? ""}><option value="">All events</option>{tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        <select name="player" defaultValue={f.player ?? ""}><option value="">All players</option>{players.map((p) => <option key={p.id} value={p.slug}>{p.display_name}</option>)}</select>
        <button className="primary">Apply</button>
      </form>

      <div className="grid g4">
        <K l="Matches" v={d.team.totalMatches} />
        <K l="Team eliminations" v={d.team.totalKills ?? "—"} />
        <K l="Team damage" v={d.team.totalDamage ?? "—"} />
        <K l="Avg placement" v={num(d.team.avgPlacement)} />
        <K l="Avg survival (min)" v={num(d.team.avgSurvivalMin)} />
        <K l="Avg contribution" v={d.team.avgContribution === null ? "—" : `${(d.team.avgContribution * 100).toFixed(1)}%`} />
        <K l="Top contributor" v={d.best?.p.display_name ?? "—"} />
        <K l="Most consistent" v={d.consistent?.p.display_name ?? "— (needs 3+ matches)"} />
      </div>

      <div className="grid g2" style={{ marginTop: 12 }}>
        <BarCard title="Avg damage" data={d.bar} x="player" y="damage" />
        <BarCard title="Avg eliminations" data={d.bar} x="player" y="kills" />
        <BarCard title="Avg contribution %" data={d.bar} x="player" y="contribution" unit="%" />
        <BarCard title="Avg survival (min)" data={d.bar} x="player" y="survival" />
        <BarCard title="Avg rating" data={d.bar} x="player" y="rating" />
        <PieCard title="Contribution share" data={d.pie} />
        <LineCard title="Team damage trend" data={d.trend} x="n" series={["damage"]} />
        <LineCard title="Team elimination trend" data={d.trend} x="n" series={["kills"]} />
        <LineCard title="Placement trend (lower is better)" data={d.trend} x="n" series={["placement"]} reverse />
        <LineCard title="Player damage by match" data={d.playerTrend("damage")} x="n" series={shown.map((p) => p.display_name)} />
      </div>
      <p className="muted">Charts show only confirmed readings. Absent or unreadable values appear as gaps, never as zero.</p>
    </>
  );
}

function K({ l, v }: { l: string; v: string | number }) {
  return <div className="card kpi"><b>{v}</b><span>{l}</span></div>;
}
