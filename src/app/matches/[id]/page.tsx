import { notFound } from "next/navigation";
import { userClient } from "@/lib/server/supabase";
import { pct } from "@/lib/server/analytics";
import { StatEditor } from "@/components/StatEditor";
import { AssignPlayer } from "@/components/AssignPlayer";

export const dynamic = "force-dynamic";

const COLS: [string, string][] = [
  ["kills", "Elims"], ["assists", "Assists"], ["damage", "Damage"], ["survival_min", "Survived (m)"],
  ["healed", "Healed"], ["rescue", "Rescue"], ["recall", "Recall"], ["rating", "Rating"],
];
const statusKey = (k: string) => (k === "survival_min" ? "survivalMin" : k);

export default async function MatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await userClient();
  const { data: m } = await sb.from("matches").select("*").eq("id", id).maybeSingle();
  if (!m) notFound();
  const [{ data: rows }, { data: players }, { data: shot }] = await Promise.all([
    sb.from("match_player_stats").select("*").eq("match_id", id),
    sb.from("players").select("id,display_name"),
    m.screenshot_id ? sb.from("screenshots").select("storage_path").eq("id", m.screenshot_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const name = new Map((players ?? []).map((p) => [p.id, p.display_name]));
  let imgUrl: string | null = null;
  if (shot?.storage_path) {
    const s = await sb.storage.from("screenshots").createSignedUrl(shot.storage_path, 3600);
    imgUrl = s.data?.signedUrl ?? null;
  }

  return (
    <>
      <h1>{m.map ?? "Unknown map"} · {m.placement ? `#${m.placement}/${m.total_teams ?? "?"}` : "placement ?"}</h1>
      <p className="muted">
        {m.played_at.slice(0, 16).replace("T", " ")} · {[m.mode, m.perspective, m.team_mode].filter(Boolean).join(" ")} ·{" "}
        <span className={`badge ${m.status}`}>{m.status.replace("_", " ")}</span> · ID {m.id.slice(0, 8)}
      </p>
      {(m.warnings as string[])?.length > 0 && <div className="card warn" style={{ marginBottom: 12 }}>{(m.warnings as string[]).slice(0, 8).map((w, i) => <div key={i}>{w}</div>)}</div>}

      <div className="card tablewrap">
        <table>
          <thead><tr><th>Player</th>{COLS.map(([, l]) => <th key={l}>{l}</th>)}<th>Contribution</th></tr></thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id}>
                <td>{r.player_id ? name.get(r.player_id) : <span className="bad">{r.ign_raw} (unassigned)</span>}<div className="muted" style={{ fontSize: 11 }}>{r.ign_raw}</div><AssignPlayer statId={r.id} current={r.player_id} players={players ?? []} /></td>
                <StatEditor statId={r.id} fields={COLS.map(([k, l]) => ({ key: k, label: l, value: r[k] === null ? null : Number(r[k]), status: r.field_status?.[statusKey(k)] ?? "value" }))} />
                <td>{pct(r.contribution === null ? null : Number(r.contribution))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">Click a value to correct it. Corrections are audited and contribution shares are recalculated for this match. Registered players who are not listed were not in this screenshot.</p>
      </div>

      {imgUrl && (
        <div className="card" style={{ marginTop: 12 }}>
          <h2>Original screenshot</h2>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imgUrl} alt="Result screenshot" style={{ maxWidth: "100%", borderRadius: 8 }} />
        </div>
      )}
    </>
  );
}
