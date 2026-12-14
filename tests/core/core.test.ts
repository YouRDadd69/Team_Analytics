import { test } from "node:test";
import assert from "node:assert/strict";
import { ALIASES, referenceExtraction } from "./fixtures.ts";
import { matchAlias, normalizeIgn } from "../../src/lib/core/aliases.ts";
import {
  normalizeExtraction, parsePlacement, parseSurvivalMinutes, parseCount,
} from "../../src/lib/core/parse.ts";
import { computeContributions } from "../../src/lib/core/contribution.ts";
import {
  computePlayerStats, computeTeamSummary, consistencyScore, type MatchRow,
} from "../../src/lib/core/stats.ts";
import { findBatchDuplicates, matchFingerprint, relate } from "../../src/lib/core/dedupe.ts";
import { assess } from "../../src/lib/core/confidence.ts";

const ref = () => normalizeExtraction(referenceExtraction());
const approx = (a: number | null, b: number, eps = 1e-9) => {
  assert.notEqual(a, null);
  assert.ok(Math.abs((a as number) - b) < eps, `${a} !~ ${b}`);
};

// ---------- aliases ----------
test("confirmed IGN aliases resolve to the right player", () => {
  const expect: Record<string, string> = {
    XEsDeathCore: "deathcore", EQnoxx: "eqnox", SHesDEMIGod: "demigod", XEsWiShn5: "wish",
  };
  for (const [ign, id] of Object.entries(expect)) {
    const m = matchAlias(ign, ALIASES);
    assert.equal(m?.playerId, id);
    assert.equal(m?.method, "exact");
  }
});

test("alias matching tolerates OCR confusions and small misreads", () => {
  assert.equal(matchAlias("XEsWiShnS", ALIASES)?.playerId, "wish"); // 5 -> S
  assert.equal(matchAlias("XEsDeathC0re", ALIASES)?.playerId, "deathcore"); // 0 for o
  assert.equal(matchAlias("EQnox", ALIASES)?.playerId, "eqnox"); // dropped letter
  assert.equal(matchAlias("xesdeathcore", ALIASES)?.playerId, "deathcore");
});

test("unknown names are NOT force-assigned", () => {
  assert.equal(matchAlias("RandomEnemy99", ALIASES), null);
  assert.equal(matchAlias("", ALIASES), null);
  assert.equal(matchAlias("Wish", ALIASES), null); // display name is not an IGN alias
});

test("ambiguous alias is rejected", () => {
  const amb = [
    { playerId: "a", alias: "Ghost" },
    { playerId: "b", alias: "GH0st" },
  ];
  assert.equal(matchAlias("Ghost", amb)?.method, "exact"); // exact beats ambiguity
  assert.equal(matchAlias("GHOST", amb), null);
});

test("normalizeIgn strips decoration", () => {
  assert.equal(normalizeIgn("XEsWiShn5"), normalizeIgn("XEsWiShnS"));
});

// ---------- parsing ----------
test("placement parsing", () => {
  assert.deepEqual(parsePlacement("#4/20"), { placement: 4, totalTeams: 20 });
  assert.deepEqual(parsePlacement("4/20"), { placement: 4, totalTeams: 20 });
  assert.deepEqual(parsePlacement(1, 25), { placement: 1, totalTeams: 25 });
  assert.equal(parsePlacement("#30/20").placement, null); // impossible
  assert.equal(parsePlacement("garbage").placement, null);
});

test("survival time parsing -> minutes", () => {
  approx(parseSurvivalMinutes("11.3m"), 11.3);
  approx(parseSurvivalMinutes("11m 30s"), 11.5);
  approx(parseSurvivalMinutes("11:30"), 11.5);
  approx(parseSurvivalMinutes("90s"), 1.5);
  assert.equal(parseSurvivalMinutes("abc"), null);
  assert.equal(parseSurvivalMinutes(undefined), null);
});

test("counts: no guessing from garbage, zero stays zero", () => {
  assert.equal(parseCount("1,234"), 1234);
  assert.equal(parseCount(0), 0);
  assert.equal(parseCount("O"), null);
  assert.equal(parseCount(null), null);
  assert.equal(parseCount(-3), null);
});

// ---------- reference fixture ----------
test("reference match: match-level fields", () => {
  const m = ref();
  assert.equal(m.map, "Erangel");
  assert.equal(m.placement, 4);
  assert.equal(m.totalTeams, 20);
  assert.equal(m.perspective, "TPP");
  assert.equal(m.teamMode, "Squad");
  assert.equal(m.layoutRecognized, true);
});

test("reference match: per-player stats map to the right columns", () => {
  const m = ref();
  const by = Object.fromEntries(m.players.map((p) => [matchAlias(p.ign, ALIASES)!.playerId, p]));
  assert.deepEqual(Object.keys(by).sort(), ["deathcore", "demigod", "eqnox", "wish"]);

  const exp: Record<string, [number, number, number, number, number]> = {
    //            kills damage survival healed rating
    deathcore: [0, 18, 11.3, 0, 37.9],
    eqnox: [1, 172, 20.5, 10, 56.9],
    demigod: [0, 98, 20.6, 84, 54.8],
    wish: [0, 178, 10.9, 14, 45.5],
  };
  for (const [id, [k, d, s, h, r]] of Object.entries(exp)) {
    const f = by[id].fields;
    assert.equal(f.kills.value, k, `${id} kills`);
    assert.equal(f.damage.value, d, `${id} damage`);
    approx(f.survivalMin.value, s);
    assert.equal(f.healed.value, h, `${id} healed`);
    assert.equal(f.rating.value, r, `${id} rating`);
    assert.equal(f.assists.value, 0);
    assert.equal(f.rescue.value, 0);
    assert.equal(f.recall.value, 0);
    assert.equal(f.kills.status, "value"); // confirmed zero is "value", not missing
  }
});

test("absent players (Porag, StatisQ) are never created as zero rows", () => {
  const m = ref();
  const ids = m.players.map((p) => matchAlias(p.ign, ALIASES)?.playerId);
  assert.ok(!ids.includes("porag"));
  assert.ok(!ids.includes("statisq"));
  assert.equal(m.players.length, 4);
});

test("reference match assesses as SUCCESS", () => {
  const a = assess(ref());
  assert.equal(a.status, "SUCCESS");
  assert.deepEqual(a.problems, []);
});

// ---------- contribution ----------
test("balanced contribution on the reference match", () => {
  const m = ref();
  const res = computeContributions(
    m.players.map((p) => ({ id: p.ign, damage: p.fields.damage.value, kills: p.fields.kills.value })),
  );
  const get = (ign: string) => res.find((r) => r.id === ign)!;
  // team damage 466, team kills 1
  approx(get("EQnoxx").damageShare, 172 / 466);
  approx(get("EQnoxx").killShare, 1);
  approx(get("EQnoxx").contribution, (172 / 466 + 1) / 2);
  approx(get("XEsDeathCore").contribution, 18 / 466 / 2);
  approx(get("XEsWiShn5").contribution, 178 / 466 / 2);
  const total = res.reduce((s, r) => s + (r.contribution ?? 0), 0);
  approx(total, 1); // comparable: sums to 100%
});

test("contribution edge cases: no div-by-zero", () => {
  // zero team kills -> falls back to damage share only
  let r = computeContributions([
    { id: "a", damage: 100, kills: 0 }, { id: "b", damage: 300, kills: 0 },
  ]);
  approx(r[0].contribution, 0.25);
  assert.equal(r[0].killShare, null);
  // zero team damage but kills exist
  r = computeContributions([
    { id: "a", damage: 0, kills: 1 }, { id: "b", damage: 0, kills: 3 },
  ]);
  approx(r[1].contribution, 0.75);
  // both zero -> unavailable
  r = computeContributions([
    { id: "a", damage: 0, kills: 0 }, { id: "b", damage: 0, kills: 0 },
  ]);
  assert.equal(r[0].contribution, null);
  // a missing value makes that metric unavailable for the whole match
  r = computeContributions([
    { id: "a", damage: null, kills: 2 }, { id: "b", damage: 50, kills: 2 },
  ]);
  assert.equal(r[0].damageShare, null);
  approx(r[0].contribution, 0.5);
});

// ---------- stats ----------
const row = (matchId: string, o: Partial<MatchRow>): MatchRow => ({
  matchId, playedAt: "2026-01-01", kills: null, assists: null, damage: null,
  survivalMin: null, healed: null, rescue: null, recall: null, rating: null,
  contribution: null, ...o,
});

test("player stats exclude missing values (not counted as zero)", () => {
  const rows = [
    row("m1", { kills: 2, damage: 200, rating: 50 }),
    row("m2", { kills: 0, damage: 100, rating: 40 }),
    row("m3", { kills: null, damage: 300, rating: null }), // kills unreadable
  ];
  const s = computePlayerStats(rows, 5);
  assert.equal(s.matches, 3);
  approx(s.matchParticipation, 3 / 5);
  assert.equal(s.totalKills, 2);
  approx(s.avgKills, 1); // (2+0)/2, not /3
  assert.equal(s.totalDamage, 600);
  approx(s.avgDamage, 200);
  approx(s.avgRating, 45);
  assert.deepEqual(s.bestDamage, { value: 300, matchId: "m3" });
  assert.deepEqual(s.bestKills, { value: 2, matchId: "m1" });
  assert.equal(s.totalRescue, null); // nothing known -> null, not 0
});

test("consistency needs >=3 matches and is clamped", () => {
  assert.equal(consistencyScore([100, 100]), null);
  approx(consistencyScore([100, 100, 100]), 1);
  const c = consistencyScore([10, 200, 10, 400])!;
  assert.ok(c >= 0 && c <= 1);
  assert.equal(consistencyScore([0, 0, 0]), null);
});

test("team summary / dashboard calculations", () => {
  const mk = (id: string, placement: number | null, k: number[], d: number[], s: number[]) => ({
    matchId: id, placement,
    players: k.map((kk, i) => row(id, { kills: kk, damage: d[i], survivalMin: s[i], contribution: 0.25 })),
  });
  const sum = computeTeamSummary([
    mk("a", 4, [1, 0], [172, 18], [20, 10]),
    mk("b", 10, [2, 2], [300, 100], [8, 12]),
    mk("c", null, [0, 0], [10, 20], [5, 5]),
  ]);
  assert.equal(sum.totalMatches, 3);
  assert.equal(sum.totalKills, 5);
  assert.equal(sum.totalDamage, 620);
  approx(sum.avgPlacement, 7); // null placement excluded
  approx(sum.avgSurvivalMin, (15 + 10 + 5) / 3);
  approx(sum.avgContribution, 0.25);
});

// ---------- duplicates / multi-upload ----------
test("same screenshot twice is detected as a duplicate", () => {
  const a = ref();
  const b = ref();
  assert.equal(matchFingerprint(a), matchFingerprint(b));
  assert.equal(relate(a, b), "duplicate");
});

test("player order does not change the fingerprint", () => {
  const a = ref();
  const b = ref();
  b.players.reverse();
  assert.equal(relate(a, b), "duplicate");
});

test("different matches are never merged, even on same map/placement", () => {
  const a = ref();
  const raw = referenceExtraction();
  raw.players![1].damage = 301; // Eqnox differs -> different game
  const b = normalizeExtraction(raw);
  assert.equal(relate(a, b), "separate");
});

test("four uploads: 2 identical + 2 distinct -> only the repeat is flagged", () => {
  const m1 = ref();
  const m2 = ref();
  const r3 = referenceExtraction(); r3.match!.placement = "#1/20"; r3.players![0].damage = 500;
  const r4 = referenceExtraction(); r4.match!.map = "Miramar"; r4.players![2].kills = 3;
  const dups = findBatchDuplicates([m1, m2, normalizeExtraction(r3), normalizeExtraction(r4)]);
  assert.deepEqual(dups, [null, 0, null, null]);
});

test("cropped screenshot of the same match -> uncertain, never auto-merged", () => {
  const a = ref();
  const raw = referenceExtraction();
  raw.players = raw.players!.slice(0, 3); // fewer rows visible
  const b = normalizeExtraction(raw);
  assert.equal(relate(a, b), "uncertain");
});

// ---------- confidence / safeguards ----------
test("medium confidence -> saved with warning (partial)", () => {
  const raw = referenceExtraction();
  raw.players![0].confidence = { ...raw.players![0].confidence, damage: 0.75 };
  const a = assess(normalizeExtraction(raw));
  assert.equal(a.status, "PARTIALLY_PROCESSED");
  assert.equal(a.tier, "medium");
});

test("low confidence field is flagged uncertain and needs correction", () => {
  const raw = referenceExtraction();
  raw.players![1].confidence = { ...raw.players![1].confidence, damage: 0.3 };
  const m = normalizeExtraction(raw);
  assert.equal(m.players[1].fields.damage.status, "uncertain");
  assert.equal(assess(m).status, "NEEDS_CORRECTION");
});

test("missing column is 'missing', never zero", () => {
  const raw = referenceExtraction();
  delete (raw.players![0] as any).healed;
  const m = normalizeExtraction(raw);
  assert.equal(m.players[0].fields.healed.value, null);
  assert.equal(m.players[0].fields.healed.status, "missing");
  assert.equal(assess(m).status, "PARTIALLY_PROCESSED");
});

test("swapped damage/kills columns are caught by sanity checks", () => {
  const raw = referenceExtraction();
  raw.players![0].kills = 18; raw.players![0].damage = 0;
  const a = assess(normalizeExtraction(raw));
  assert.equal(a.status, "NEEDS_CORRECTION");
  assert.ok(a.problems.length > 0);
});

test("unrecognised screen -> FAILED", () => {
  assert.equal(assess(normalizeExtraction({ layoutRecognized: false, players: [] })).status, "FAILED");
  assert.equal(assess(normalizeExtraction({} as any)).status, "FAILED");
});
