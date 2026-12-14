"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type FieldDef = { key: string; label: string; status: string; value: number | null };

export function StatEditor({ statId, fields }: { statId: string; fields: FieldDef[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [val, setVal] = useState("");
  const [err, setErr] = useState("");
  const router = useRouter();

  async function save(field: string) {
    setErr("");
    const res = await fetch(`/api/stats/${statId}`, {
      method: "PATCH", headers: { "content-type": "application/json" },
      body: JSON.stringify({ field, value: val }),
    });
    if (!res.ok) { setErr((await res.json().catch(() => ({}))).error ?? "Save failed"); return; }
    setEditing(null);
    router.refresh(); // stats + contribution recomputed server-side
  }

  return (
    <>
      {fields.map((f) => (
        <td key={f.key} className={f.status === "uncertain" ? "bad" : f.status === "missing" ? "muted" : ""}>
          {editing === f.key ? (
            <span className="row" style={{ flexWrap: "nowrap" }}>
              <input style={{ width: 70, padding: 4 }} value={val} onChange={(e) => setVal(e.target.value)} autoFocus />
              <button className="primary" style={{ padding: "4px 8px" }} onClick={() => save(f.key)}>✓</button>
              <button style={{ padding: "4px 8px" }} onClick={() => setEditing(null)}>✕</button>
            </span>
          ) : (
            <span onClick={() => { setEditing(f.key); setVal(f.value === null ? "" : String(f.value)); }} style={{ cursor: "pointer" }} title="Click to correct">
              {f.value === null ? (f.status === "uncertain" ? "? fix" : "—") : f.value}
              {f.status === "uncertain" && " ⚠"}
            </span>
          )}
        </td>
      ))}
      {err && <td className="bad">{err}</td>}
    </>
  );
}
