// Requires `npm install` (exceljs). Run: npm run test:integration
import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { buildWorkbook } from "../../src/lib/excel.ts";

test("workbook has all required sheets and no fabricated zeros", async () => {
  const players = [
    { id: "p1", display_name: "Eqnox", slug: "eqnox" },
    { id: "p2", display_name: "Porag", slug: "porag" },
  ];
  const matches = [{ id: "aaaaaaaa-1", played_at: "2026-01-01T10:00:00Z", map: "Erangel", mode: "Ranked Classic", perspective: "TPP", team_mode: "Squad", placement: 4, total_teams: 20, status: "SUCCESS", provisional: false, tournament_id: null, screenshot_id: null, warnings: [] }];
  const stats = [{ id: "s1", match_id: "aaaaaaaa-1", player_id: "p1", ign_raw: "EQnoxx", kills: 1, assists: 0, damage: 172, survival_min: 20.5, healed: 10, rescue: 0, recall: 0, rating: 56.9, contribution: 0.68, field_status: {} }];
  const buf = await buildWorkbook(players, matches as any, stats as any, []);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as any);
  const names = wb.worksheets.map((w) => w.name);
  for (const n of ["Dashboard", "Player Statistics", "Match History", "Individual Match Analysis", "Data Records", "Player Registry", "Tournament Analysis"])
    assert.ok(names.includes(n), `missing sheet ${n}`);
  const data = wb.getWorksheet("Data Records")!;
  assert.equal(data.rowCount, 2); // header + 1 row; absent Porag has no row
  assert.equal(data.getCell("J2").value, 172);
});
