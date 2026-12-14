"use client";
import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) { setMsg(error.message); setBusy(false); return; }
    window.location.href = "/";
  }

  return (
    <div style={{ maxWidth: 360, margin: "12vh auto" }} className="card">
      <h1 style={{ color: "var(--gold)" }}>FTD ANALYTICS</h1>
      <p className="muted">Team Fighters — private access</p>
      <form onSubmit={submit} className="grid">
        <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        {msg && <div className="bad">{msg}</div>}
      </form>
    </div>
  );
}
