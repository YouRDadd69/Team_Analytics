"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type P = { id: string; display_name: string; slug: string; is_tryout: boolean; active: boolean };

export function PlayerManager({ players }: { players: P[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [newName, setNewName] = useState("");
  const [names, setNames] = useState<Record<string, string>>(Object.fromEntries(players.map((p) => [p.id, p.display_name])));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  async function call(url: string, method: string, body: unknown) {
    setMsg("");
    const r = await fetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Failed"); return false; }
    if (j.note) setMsg(j.note);
    router.refresh();
    return true;
  }

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <h2>Players</h2>
      <p className="muted">Names are editable at any time; history stays attached. <b>Core</b> players appear in the main charts, <b>Tryouts</b> are tracked but kept out of them. Retired players are hidden but keep their history.</p>
      {players.map((p) => (
        <div key={p.id} className="row" style={{ padding: "8px 0", borderTop: "1px solid var(--line)", opacity: p.active ? 1 : 0.55 }}>
          <input value={names[p.id] ?? ""} onChange={(e) => setNames({ ...names, [p.id]: e.target.value })} style={{ width: 150 }} aria-label="Display name" />
          <button disabled={names[p.id]?.trim() === p.display_name} onClick={() => call("/api/players", "PATCH", { id: p.id, display_name: names[p.id] })}>Rename</button>
          <button onClick={() => call("/api/players", "PATCH", { id: p.id, is_tryout: !p.is_tryout })}>{p.is_tryout ? "Tryout → make Core" : "Core → make Tryout"}</button>
          <button onClick={() => call("/api/players", "PATCH", { id: p.id, active: !p.active })}>{p.active ? "Retire" : "Restore"}</button>
        </div>
      ))}

      <div className="row" style={{ marginTop: 12 }}>
        <input placeholder="Add a new player" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button className="primary" disabled={newName.trim().length < 2} onClick={async () => { if (await call("/api/players", "POST", { display_name: newName })) setNewName(""); }}>Add player</button>
      </div>

      <h2 style={{ marginTop: 18 }}>Someone changed their in-game name?</h2>
      <p className="muted">Merge the new auto-created profile into the real player. All matches and names move across.</p>
      <div className="row">
        <select value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Merge this profile…</option>{players.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select>
        <select value={to} onChange={(e) => setTo(e.target.value)}><option value="">…into this player</option>{players.filter((p) => p.id !== from).map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</select>
        <button disabled={!from || !to} onClick={async () => { if (confirm("Merge these profiles? This cannot be undone.") && (await call("/api/players/merge", "POST", { fromId: from, toId: to }))) { setFrom(""); setTo(""); } }}>Merge</button>
      </div>
      {msg && <p className="bad">{msg}</p>}
    </div>
  );
}
