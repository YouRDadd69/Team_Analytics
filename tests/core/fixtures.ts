import type { AliasRecord, RawExtraction } from "../../src/lib/core/types.ts";

export const ALIASES: AliasRecord[] = [
  { playerId: "deathcore", alias: "XEsDeathCore" },
  { playerId: "eqnox", alias: "EQnoxx" },
  { playerId: "eqnox", alias: "EQuinoXx" }, // spelling actually printed in real screenshots
  { playerId: "demigod", alias: "SHesDEMIGod" },
  { playerId: "wish", alias: "XEsWiShn5" },
  { playerId: "tomato", alias: "XEsTOMATOnubbb" }, // tryout
  // porag and statisq registered as players but have no confirmed alias yet
];

const hi = {
  ign: 0.98, kills: 0.97, assists: 0.97, damage: 0.97,
  survived: 0.95, healed: 0.96, rescue: 0.97, recall: 0.97, rating: 0.96,
};

/**
 * Hand-written model output matching the REFERENCE values the user supplied
 * (Erangel, Ranked Classic TPP Squad, #4/20). This is NOT the result of
 * running OCR on the real image — that image was not provided in this
 * session. It validates the parsing / stats pipeline downstream of OCR.
 */
export function referenceExtraction(): RawExtraction {
  const row = (ign: string, kills: number, damage: number, surv: string, healed: number, rating: number) => ({
    ign, kills, assists: 0, damage, survived: surv, healed, rescue: 0, recall: 0, rating,
    confidence: { ...hi },
  });
  return {
    layoutRecognized: true,
    match: {
      placement: "#4/20", map: "Erangel", mode: "Ranked Classic",
      perspective: "TPP", teamMode: "Squad", confidence: 0.97,
    },
    players: [
      row("XEsDeathCore", 0, 18, "11.3m", 0, 37.9),
      row("EQnoxx", 1, 172, "20.5m", 10, 56.9),
      row("SHesDEMIGod", 0, 98, "20.6m", 84, 54.8),
      row("XEsWiShn5", 0, 178, "10.9m", 14, 45.5),
    ],
  };
}
