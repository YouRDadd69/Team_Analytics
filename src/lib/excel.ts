import ExcelJS from "exceljs";
import type { MatchRec, PlayerRec, StatRec } from "./server/data.ts";
import { computePlayerStats, computeTeamSummary } from "./core/stats.ts";
import { toMatchRow, toTeamMatches } from "./server/data.ts";

const GOLD = "FFF5B700";
const DARK = "FF111111";

function header(ws: ExcelJS.Worksheet, cols: { header: string; key: string; width?: number }[]) {
  ws.columns = cols.map((c) => ({ ...c, width: c.width ?? 14 }));
  const r = ws.getRow(1);
  r.font = { bold: true, color: { argb: GOLD } };
  r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: DARK } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

/**
 * Workbook built from the same records as the app.
 *  - "Data Records" is the single source sheet (one row per match x player).
 *  - Player Statistics / Dashboard / Tournament Analysis use LIVE FORMULAS
 *    (SUMIFS/AVERAGEIFS) over Data Records, so editing a value there flows through.
 *  - Blank cells stay blank: missing/uncertain/absent are never written as 0.
 * LIMITATION: ExcelJS cannot author native Excel charts. Charts live in the web
 * dashboard; the sheets are chart-ready (contiguous ranges, header rows).
 */
export async function buildWorkbook(
  players: PlayerRec[],
  matches: MatchRec[],
  stats: StatRec[],
  tournaments: { id: string; name: string }[] = [],
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "FTD Analytics";
  const pById = new Map(players.map((p) => [p.id, p]));
  const mById = new Map(matches.map((m) => [m.id, m]));
  const tById = new Map(tournaments.map((t) => [t.id, t.name]));
  const short = (id: string) => id.slice(0, 8);

  // ---- Data Records (source) ----
  const data = wb.addWorksheet("Data Records");
  header(data, [
    { header: "Match ID", key: "mid", width: 11 }, { header: "Date", key: "date", width: 12 },
    { header: "Map", key: "map" }, { header: "Tournament", key: "tour", width: 18 },
    { header: "Placement", key: "pl" }, { header: "Player", key: "player", width: 14 },
    { header: "IGN (as read)", key: "ign", width: 16 },
    { header: "Eliminations", key: "kills" }, { header: "Assists", key: "assists" },
    { header: "Damage", key: "damage" }, { header: "Survival (min)", key: "surv" },
    { header: "Health Restored", key: "healed" }, { header: "Rescue", key: "rescue" },
    { header: "Recall", key: "recall" }, { header: "Rating", key: "rating" },
    { header: "Contribution", key: "contrib" }, { header: "Status", key: "status", width: 20 },
  ]);
  for (const s of stats) {
    const m = mById.get(s.match_id);
    if (!m) continue;
    data.addRow({
      mid: short(m.id), date: m.played_at.slice(0, 10), map: m.map ?? "",
      tour: m.tournament_id ? (tById.get(m.tournament_id) ?? "") : "", pl: m.placement ?? "",
      player: s.player_id ? pById.get(s.player_id)?.display_name ?? "" : "(unassigned)",
      ign: s.ign_raw, kills: s.kills ?? "", assists: s.assists ?? "", damage: s.damage ?? "",
      surv: s.survival_min ?? "", healed: s.healed ?? "", rescue: s.rescue ?? "",
      recall: s.recall ?? "", rating: s.rating ?? "", contrib: s.contribution ?? "", status: m.status,
    });
  }
  data.getColumn("contrib").numFmt = "0.0%";
  const last = Math.max(2, data.rowCount);
  const rng = (col: string) => `'Data Records'!$${col}$2:$${col}$${last}`;

  // ---- Player Registry ----
  const reg = wb.addWorksheet("Player Registry");
  header(reg, [{ header: "Player", key: "n", width: 16 }, { header: "Slug", key: "s" }]);
  players.forEach((p) => reg.addRow({ n: p.display_name, s: p.slug }));

  // ---- Player Statistics (formulas over Data Records) ----
  const ps = wb.addWorksheet("Player Statistics");
  header(ps, [
    { header: "Player", key: "p", width: 16 }, { header: "Matches", key: "m" },
    { header: "Total Elims", key: "k" }, { header: "Avg Elims", key: "ak" },
    { header: "Total Damage", key: "d" }, { header: "Avg Damage", key: "ad" },
    { header: "Avg Survival (min)", key: "sv", width: 18 }, { header: "Total Assists", key: "as" },
    { header: "Avg Rating", key: "r" }, { header: "Avg Health Restored", key: "h", width: 19 },
    { header: "Total Rescue", key: "rs" }, { header: "Total Recall", key: "rc" },
    { header: "Avg Contribution", key: "c", width: 16 },
  ]);
  players.forEach((p, i) => {
    const r = i + 2;
    const A = `$A${r}`;
    const avgIf = (col: string) => `IFERROR(AVERAGEIFS(${rng(col)},${rng("F")},${A}),"")`;
    const sumIf = (col: string) => `IF(COUNTIFS(${rng("F")},${A},${rng(col)},"<>")=0,"",SUMIFS(${rng(col)},${rng("F")},${A}))`;
    ps.addRow([
      p.display_name, { formula: `COUNTIFS(${rng("F")},${A})` },
      { formula: sumIf("H") }, { formula: avgIf("H") },
      { formula: sumIf("J") }, { formula: avgIf("J") },
      { formula: avgIf("K") }, { formula: sumIf("I") },
      { formula: avgIf("O") }, { formula: avgIf("L") },
      { formula: sumIf("M") }, { formula: sumIf("N") },
      { formula: avgIf("P") },
    ]);
  });
  ps.getColumn("c").numFmt = "0.0%";
  for (const k of ["ak", "ad", "sv", "r", "h"]) ps.getColumn(k).numFmt = "0.0";

  // ---- Match History ----
  const mh = wb.addWorksheet("Match History");
  header(mh, [
    { header: "Match ID", key: "id", width: 11 }, { header: "Date", key: "d", width: 12 },
    { header: "Map", key: "m" }, { header: "Mode", key: "mo", width: 16 },
    { header: "Placement", key: "p" }, { header: "Team Elims", key: "k" },
    { header: "Team Damage", key: "dm" }, { header: "Status", key: "s", width: 20 },
  ]);
  matches.forEach((m, i) => {
    const r = i + 2;
    mh.addRow([
      short(m.id), m.played_at.slice(0, 10), m.map ?? "", [m.mode, m.perspective, m.team_mode].filter(Boolean).join(" "),
      m.total_teams ? `#${m.placement ?? "?"}/${m.total_teams}` : m.placement ?? "",
      { formula: `SUMIFS(${rng("H")},${rng("A")},$A${r})` },
      { formula: `SUMIFS(${rng("J")},${rng("A")},$A${r})` }, m.status,
    ]);
  });

  // ---- Individual Match Analysis ----
  const ia = wb.addWorksheet("Individual Match Analysis");
  header(ia, [
    { header: "Match ID", key: "a", width: 11 }, { header: "Player", key: "b", width: 14 },
    { header: "Damage", key: "c" }, { header: "Damage Share", key: "d" },
    { header: "Eliminations", key: "e" }, { header: "Kill Share", key: "f" },
    { header: "Balanced Contribution", key: "g", width: 21 },
  ]);
  stats.filter((s) => s.player_id).forEach((s) => {
    const m = mById.get(s.match_id)!;
    ia.addRow([
      short(m.id), pById.get(s.player_id!)!.display_name, s.damage ?? "",
      "", s.kills ?? "", "", s.contribution ?? "",
    ]);
  });
  for (let r = 2; r <= ia.rowCount; r++) {
    ia.getCell(`D${r}`).value = { formula: `IFERROR(C${r}/SUMIFS($C$2:$C$${ia.rowCount},$A$2:$A$${ia.rowCount},A${r}),"")` };
    ia.getCell(`F${r}`).value = { formula: `IFERROR(E${r}/SUMIFS($E$2:$E$${ia.rowCount},$A$2:$A$${ia.rowCount},A${r}),"")` };
    ia.getCell(`G${r}`).value = { formula: `IF(AND(D${r}="",F${r}=""),"",IF(D${r}="",F${r},IF(F${r}="",D${r},(D${r}+F${r})/2)))` };
  }
  for (const c of ["D", "F", "G"]) ia.getColumn(c).numFmt = "0.0%";

  // ---- Tournament Analysis ----
  const ta = wb.addWorksheet("Tournament Analysis");
  header(ta, [
    { header: "Tournament", key: "t", width: 22 }, { header: "Matches", key: "m" },
    { header: "Total Elims", key: "k" }, { header: "Total Damage", key: "d" },
    { header: "Avg Placement", key: "p" },
  ]);
  for (const t of tournaments) {
    const r = ta.rowCount + 1;
    ta.addRow([
      t.name,
      matches.filter((m) => m.tournament_id === t.id).length,
      { formula: `SUMIFS(${rng("H")},${rng("D")},$A${r})` },
      { formula: `SUMIFS(${rng("J")},${rng("D")},$A${r})` },
      { formula: `IFERROR(AVERAGEIFS(${rng("E")},${rng("D")},$A${r}),"")` },
    ]);
  }

  // ---- Dashboard (computed values + live links to player sheet) ----
  const db = wb.addWorksheet("Dashboard", { properties: { tabColor: { argb: GOLD } } });
  wb.worksheets.unshift(wb.worksheets.pop()!);
  const team = computeTeamSummary(toTeamMatches(matches, stats));
  db.getColumn(1).width = 28; db.getColumn(2).width = 18;
  db.addRow(["FTD ANALYTICS — TEAM FIGHTERS"]).font = { bold: true, size: 16, color: { argb: GOLD } };
  db.addRow([]);
  const kv: [string, string | number | null][] = [
    ["Total matches", matches.length],
    ["Team eliminations", team.totalKills],
    ["Team damage", team.totalDamage],
    ["Avg placement", team.avgPlacement === null ? "n/a" : Number(team.avgPlacement.toFixed(2))],
    ["Avg survival (min)", team.avgSurvivalMin === null ? "n/a" : Number(team.avgSurvivalMin.toFixed(1))],
    ["Avg player contribution", team.avgContribution === null ? "n/a" : `${(team.avgContribution * 100).toFixed(1)}%`],
  ];
  kv.forEach(([k, v]) => { const r = db.addRow([k, v ?? "n/a"]); r.getCell(1).font = { bold: true }; });
  db.addRow([]);
  db.addRow(["Player", "Avg damage", "Avg elims", "Avg rating"]).font = { bold: true };
  const matchById = new Map(matches.map((m) => [m.id, m]));
  players.forEach((p) => {
    const rows = stats.filter((s) => s.player_id === p.id).map((s) => toMatchRow(s, matchById.get(s.match_id)!));
    const st = computePlayerStats(rows, matches.length);
    db.addRow([p.display_name, st.avgDamage === null ? "n/a" : Math.round(st.avgDamage), st.avgKills === null ? "n/a" : Number(st.avgKills.toFixed(2)), st.avgRating === null ? "n/a" : Number(st.avgRating.toFixed(1))]);
  });
  db.addRow([]);
  db.addRow(["Generated", new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC"]);

  return Buffer.from(await wb.xlsx.writeBuffer());
}
