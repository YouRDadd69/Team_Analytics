import { test } from "node:test";
import assert from "node:assert/strict";
import { ALIASES } from "./fixtures.ts";
import { ALL_REAL, SHOT1_MIRAMAR_7_OF_18, SHOT3_ERANGEL_2_OF_21 } from "./real-fixtures.ts";
import { matchAlias } from "../../src/lib/core/aliases.ts";
import { normalizeExtraction } from "../../src/lib/core/parse.ts";
import { assess } from "../../src/lib/core/confidence.ts";
import { computeContributions } from "../../src/lib/core/contribution.ts";
import { findBatchDuplicates, relate } from "../../src/lib/core/dedupe.ts";
import { computeTeamSummary, type TeamMatch } from "../../src/lib/core/stats.ts";

const norm = ALL_REAL.map(normalizeExtraction);

test("real screenshots: match-level fields", () => {
  const exp = [
    ["Miramar", 7, 18], ["Erangel", 2, 20], ["Erangel", 2, 21], ["Rondo", 13, 20],
  ] as const;
  norm.forEach((m, i) => {
    assert.equal(m.map, exp[i][0]);
    assert.equal(m.placement, exp[i][1]);
    assert.equal(m.totalTeams, exp[i][2]);
    assert.equal(m.perspective, "TPP");
    assert.equal(m.teamMode, "Squad");
    assert.equal(assess(m).status, "SUCCESS");
  });
});

test("placement as printed with a space ('#2 /20') still parses", () => {
  const m = normalizeExtraction({ ...SHOT3_ERANGEL_2_OF_21, match: { ...SHOT3_ERANGEL_2_OF_21.match, placement: "#2 /21" } });
  assert.equal(m.placement, 2);
  assert.equal(m.totalTeams, 21);
});

test("every registered teammate in the real screenshots resolves to the right player", () => {
  const want: Record<string, string | null> = {
    XEsWiSHn5: "wish", EQuinoXx: "eqnox", SHesDEMIGod: "demigod",
    XEsTOMATOnubbb: "tomato", // tryout
  };
  for (const m of norm)
    for (const p of m.players)
      assert.equal(matchAlias(p.ign, ALIASES)?.playerId ?? null, want[p.ign], p.ign);
});

test("tryout player is recognised and keeps his stats; truly unknown names stay unassigned", () => {
  const tomato = norm[0].players.find((p) => p.ign === "XEsTOMATOnubbb")!;
  assert.equal(tomato.fields.damage.value, 272);
  assert.equal(matchAlias(tomato.ign, ALIASES)?.playerId, "tomato");
  assert.equal(matchAlias("SomeNewTryout", ALIASES), null);
});

test("DeathCore / Porag / StatisQ never appear as zero rows", () => {
  for (const m of norm) assert.ok(!m.players.some((p) => /death|porag|statisq/i.test(p.ign)));
});

test("contributions sum to 100% on every real match", () => {
  for (const m of norm) {
    const r = computeContributions(m.players.map((p) => ({ id: p.ign, damage: p.fields.damage.value, kills: p.fields.kills.value })));
    assert.ok(Math.abs(r.reduce((s, x) => s + (x.contribution ?? 0), 0) - 1) < 1e-9);
  }
});

test("shot 1 has 4 kills total, all DemiGod: contribution hand-check", () => {
  const m = norm[0];
  const r = computeContributions(m.players.map((p) => ({ id: p.ign, damage: p.fields.damage.value, kills: p.fields.kills.value })));
  const dmg = 65 + 197 + 272 + 179; // 713
  const demigod = r.find((x) => x.id === "SHesDEMIGod")!;
  assert.ok(Math.abs(demigod.contribution! - (179 / dmg + 1) / 2) < 1e-9);
  assert.equal(r.find((x) => x.id === "XEsWiSHn5")!.killShare, 0); // confirmed zero kills -> 0 share, not unavailable
});

test("four different real screenshots are four separate matches (never merged)", () => {
  assert.deepEqual(findBatchDuplicates(norm), [null, null, null, null]);
  // the two Erangel #2 games differ in team count and stats
  assert.equal(relate(norm[1], norm[2]), "separate");
});

test("uploading the same real screenshot twice is caught", () => {
  const again = normalizeExtraction(SHOT3_ERANGEL_2_OF_21);
  assert.deepEqual(findBatchDuplicates([norm[2], again, norm[0]]), [null, 0, null]);
});

test("team totals include unregistered teammates (they are on the team)", () => {
  const tm: TeamMatch[] = norm.slice(0, 1).map((m) => ({
    matchId: "m", placement: m.placement,
    players: m.players.map((p) => ({
      matchId: "m", playedAt: "", kills: p.fields.kills.value, assists: null, damage: p.fields.damage.value,
      survivalMin: null, healed: null, rescue: null, recall: null, rating: null, contribution: null,
    })),
  }));
  const s = computeTeamSummary(tm);
  assert.equal(s.totalDamage, 713);
  assert.equal(s.totalKills, 4);
});

test("sanity: header from shot1 still SUCCESS with tomato row", () => {
  assert.equal(normalizeExtraction(SHOT1_MIRAMAR_7_OF_18).players.length, 4);
});

test("absent matches: player missing from screenshots is counted absent, not zero", async () => {
  const { computePlayerStats } = await import("../../src/lib/core/stats.ts");
  // DemiGod appears in 4 of 4 real shots; Wish is missing from none; simulate Wish in 3 of 4
  const row = (id: string, damage: number) => ({ matchId: id, playedAt: "", kills: 1, assists: 0, damage, survivalMin: 10, healed: 0, rescue: 0, recall: 0, rating: 50, contribution: 0.25 });
  const s = computePlayerStats([row("a", 100), row("b", 200), row("c", 300)], 4);
  assert.equal(s.matches, 3);
  assert.equal(s.matchesAbsent, 1);
  assert.equal(s.matchParticipation, 0.75);
  assert.equal(s.avgDamage, 200); // absent match does not drag the average to 150
});

test("slugify keeps in-game names usable as unique slugs", async () => {
  const { slugify } = await import("../../src/lib/core/aliases.ts");
  assert.equal(slugify("XEsTOMATOnubbb"), "xestomatonubbb");
  assert.equal(slugify("SHes DEMI_God!"), "shes-demi-god");
  assert.equal(slugify("***"), "player");
});
