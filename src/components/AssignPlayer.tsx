"use client";
import { useRouter } from "next/navigation";

/** Re-point a row (and from then on its in-game name) to another player, e.g. an auto-created profile -> Porag. */
export function AssignPlayer({ statId, current, players }: { statId: string; current: string | null; players: { id: string; display_name: string }[] }) {
  const router = useRouter();
  async function change(playerId: string) {
    if (!playerId || playerId === current) return;
    await fetch(`/api/stats/${statId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ playerId }) });
    router.refresh();
  }
  return (
    <select defaultValue="" onChange={(e) => change(e.target.value)} style={{ padding: 2, fontSize: 11, marginTop: 2 }} aria-label="Change player">
      <option value="">Change player…</option>
      {players.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}
    </select>
  );
}
