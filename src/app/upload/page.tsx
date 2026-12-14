"use client";
import { useRef, useState } from "react";
import Link from "next/link";

type Item = {
  file: File;
  state: "queued" | "processing" | "done";
  status?: string;
  message?: string;
  warnings?: string[];
  matchId?: string;
  summary?: { map: string | null; placement: string | null; players: string[] };
};

const CLIENT_TIMEOUT_MS = 150_000; // slightly above the server's own bound: the UI can never spin forever

async function send(file: File, signal: AbortSignal) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch("/api/upload", { method: "POST", body: fd, signal });
  try { return await res.json(); }
  catch { return { status: "FAILED", message: `Server returned ${res.status} with no details.` }; }
}

export default function UploadPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const patch = (i: number, p: Partial<Item>) =>
    setItems((cur) => cur.map((it, k) => (k === i ? { ...it, ...p } : it)));

  async function run(list: Item[], indexes: number[]) {
    setRunning(true);
    for (const i of indexes) {
      patch(i, { state: "processing", status: undefined, message: undefined });
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), CLIENT_TIMEOUT_MS);
      try {
        const out = await send(list[i].file, ctrl.signal);
        patch(i, { state: "done", ...out });
      } catch (e) {
        const aborted = (e as Error).name === "AbortError";
        patch(i, { state: "done", status: "FAILED", message: aborted ? "Timed out. Tap retry." : "Network error. Check your connection and tap retry." });
      } finally { clearTimeout(t); }
    }
    setRunning(false);
  }

  function onPick(files: FileList | null) {
    if (!files?.length) return;
    const fresh: Item[] = Array.from(files).map((file) => ({ file, state: "queued" }));
    const start = items.length;
    const all = [...items, ...fresh];
    setItems(all);
    run(all, fresh.map((_, k) => start + k)); // starts automatically
  }

  const done = items.filter((i) => i.state === "done").length;

  return (
    <>
      <h1>Upload Match</h1>
      <div className="drop card">
        <p>Select one or more result screenshots. Processing starts automatically.</p>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { onPick(e.target.files); e.target.value = ""; }} />
        <button className="primary" disabled={running} onClick={() => input.current?.click()}>
          {running ? "Processing…" : "Choose screenshots"}
        </button>
      </div>

      {items.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>Progress</h2><span className="muted">{done} / {items.length} finished</span>
          </div>
          <div style={{ height: 6, background: "var(--panel2)", borderRadius: 4, margin: "6px 0 12px" }}>
            <div style={{ height: 6, width: `${(done / items.length) * 100}%`, background: "var(--gold)", borderRadius: 4 }} />
          </div>
          {items.map((it, i) => (
            <div key={i} style={{ padding: "10px 0", borderTop: "1px solid var(--line)" }}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <b style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{it.file.name}</b>
                {it.state === "queued" && <span className="muted">Waiting…</span>}
                {it.state === "processing" && <span className="warn">Analysing screenshot…</span>}
                {it.state === "done" && <span className={`badge ${it.status}`}>{it.status?.replace("_", " ")}</span>}
              </div>
              {it.state === "done" && (
                <div className="muted" style={{ marginTop: 4 }}>
                  {it.message}
                  {it.summary && <> · {it.summary.map ?? "map ?"} {it.summary.placement ?? ""} · {it.summary.players.length} players read</>}
                  {it.matchId && <> · <Link href={`/matches/${it.matchId}`}>Open match</Link></>}
                </div>
              )}
              {it.warnings?.length ? <ul className="warn" style={{ margin: "4px 0 0", paddingLeft: 18 }}>{it.warnings.slice(0, 5).map((w, k) => <li key={k}>{w}</li>)}</ul> : null}
              {it.state === "done" && it.status === "FAILED" && !running && (
                <button style={{ marginTop: 6 }} onClick={() => run(items, [i])}>Retry</button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
