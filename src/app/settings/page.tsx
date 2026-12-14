import { userClient } from "@/lib/server/supabase";
import { AliasManager } from "@/components/AliasManager";
import { PlayerManager } from "@/components/PlayerManager";

export const dynamic = "force-dynamic";

export default async function Settings() {
  const sb = await userClient();
  const [{ data: players }, { data: aliases }, { data: shots }] = await Promise.all([
    sb.from("players").select("id,display_name,slug,is_tryout,active").order("display_name"),
    sb.from("player_aliases").select("id,player_id,alias"),
    sb.from("screenshots").select("id,original_name,status,error,created_at").in("status", ["FAILED"]).order("created_at", { ascending: false }).limit(10),
  ]);
  return (
    <>
      <h1>Settings</h1>
      <PlayerManager players={players ?? []} />
      <AliasManager players={players ?? []} aliases={aliases ?? []} />
      <div className="card" style={{ marginTop: 12 }}>
        <h2>Recent failed uploads</h2>
        {(shots ?? []).length === 0 ? <p className="muted">None.</p> : (shots ?? []).map((s) => (
          <div key={s.id}>{s.created_at.slice(0, 16).replace("T", " ")} · {s.original_name} · <span className="bad">{s.error}</span></div>
        ))}
        <p className="muted">To retry, upload the same file again from Upload Match.</p>
      </div>
    </>
  );
}
