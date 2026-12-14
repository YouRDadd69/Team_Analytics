"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type P = { id: string; display_name: string };
type A = { id: string; player_id: string; alias: string };

export function AliasManager({ players, aliases }: { players: P[]; aliases: A[] }) {
  const [pid, setPid] = useState(players[0]?.id ?? "");
  const [alias, setAlias] = useState("");
  const [msg, setMsg] = useState("");
  const router = useRouter();

  async function add() {
    setMsg("");
    const r = await fetch("/api/aliases", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ playerId: pid, alias }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.error ?? "Failed");
    setAlias(""); router.refresh();
  }
  async function del(id: string) {
    const r = await fetch(`/api/aliases?id=${id}`, { method: "DELETE" });
    if (!r.ok) setMsg((await r.json().catch(() => ({}))).error ?? "Failed");
    router.refresh();
  }

  return (
    <div className="card">
      <h2>In-game name aliases</h2>
      {players.map((p) => (
        <div key={p.id} style={{ padding: "6px 0", borderTop: "1px solid var(--line)" }}>
          <b>{p.display_name}</b>{" "}
          {aliases.filter((a) => a.player_id === p.id).map((a) => (
            <span key={a.id} className="badge DUPLICATE" style={{ marginRight: 6 }}>{a.alias} <a href="#" onClick={(e) => { e.preventDefault(); del(a.id); }}>✕</a></span>
          ))}
          {!aliases.some((a) => a.player_id === p.id) && <span className="warn"> no alias yet — add one so screenshots can be matched</span>}
        </div>
      ))}
      <div className="row" style={{ marginTop: 12 }}>
        <select value={pid} onChange={(e) => setPid(e.target.value)}>{players.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select>
        <input placeholder="Exact in-game name" value={alias} onChange={(e) => setAlias(e.target.value)} />
        <button className="primary" onClick={add} disabled={alias.trim().length < 2}>Add alias</button>
      </div>
      {msg && <p className="bad">{msg}</p>}
      <p className="muted">Matching is exact first, then tolerant of look-alike characters (0/O, 5/S, 1/l) and small misreads. Names that match no one are saved as “unassigned” and can be assigned later.</p>
    </div>
  );
}
