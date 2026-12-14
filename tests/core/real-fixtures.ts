import type { RawExtraction } from "../../src/lib/core/types.ts";

/**
 * Four real PUBG Mobile result screenshots supplied by the user.
 * Values below were TRANSCRIBED BY HAND (by Claude, reading the images), not
 * produced by the app's OCR. They are ground truth for pipeline tests and for
 * comparing against real OCR output once an API key is configured.
 * Survival is as printed (minutes). Confidence 0.95 = "transcribed clearly".
 */
const c = { ign: 0.95, kills: 0.95, assists: 0.95, damage: 0.95, survived: 0.95, healed: 0.95, rescue: 0.95, recall: 0.95, rating: 0.95 };
type R = [string, number, number, number, string, number, number, number, number];
const rows = (list: R[]) =>
  list.map(([ign, kills, assists, damage, survived, healed, rescue, recall, rating]) => ({
    ign, kills, assists, damage, survived, healed, rescue, recall, rating, confidence: { ...c },
  }));

const hdr = (placement: string, map: string) => ({
  placement, map, mode: "Ranked Classic Mode", perspective: "TPP", teamMode: "Squad", confidence: 0.95,
});

export const SHOT1_MIRAMAR_7_OF_18: RawExtraction = {
  layoutRecognized: true,
  match: hdr("#7/18", "Miramar"),
  players: rows([
    ["XEsWiSHn5", 0, 1, 65, "9.2m", 71, 0, 0, 39.9],
    ["EQuinoXx", 0, 1, 197, "21.5m", 558, 1, 0, 59.3],
    ["XEsTOMATOnubbb", 0, 2, 272, "21.5m", 595, 1, 0, 66.0],
    ["SHesDEMIGod", 4, 0, 179, "16.3m", 411, 2, 0, 76.4],
  ]),
};

export const SHOT2_ERANGEL_2_OF_20: RawExtraction = {
  layoutRecognized: true,
  match: hdr("#2/20", "Erangel"),
  players: rows([
    ["XEsWiSHn5", 2, 2, 460, "23.1m", 191, 1, 0, 78.3],
    ["EQuinoXx", 2, 2, 307, "23.1m", 210, 2, 0, 79.0],
    ["SHesDEMIGod", 5, 1, 546, "23.1m", 234, 1, 0, 92.8],
  ]),
};

export const SHOT3_ERANGEL_2_OF_21: RawExtraction = {
  layoutRecognized: true,
  match: hdr("#2/21", "Erangel"),
  players: rows([
    ["EQuinoXx", 5, 0, 321, "21.9m", 97, 0, 0, 84.4],
    ["SHesDEMIGod", 1, 0, 100, "18.5m", 71, 0, 0, 54.8],
    ["XEsTOMATOnubbb", 3, 1, 507, "23.7m", 319, 0, 0, 85.4],
    ["XEsWiSHn5", 3, 6, 753, "21.9m", 249, 0, 0, 87.7],
  ]),
};

export const SHOT4_RONDO_13_OF_20: RawExtraction = {
  layoutRecognized: true,
  match: hdr("#13/20", "Rondo"),
  players: rows([
    ["SHesDEMIGod", 1, 1, 128, "11.7m", 395, 0, 1, 59.6],
    ["EQuinoXx", 1, 0, 194, "12.2m", 423, 0, 0, 59.3],
    ["XEsTOMATOnubbb", 0, 0, 41, "12.1m", 307, 1, 2, 49.3],
    ["XEsWiSHn5", 3, 2, 642, "12.6m", 337, 0, 0, 79.7],
  ]),
};

export const ALL_REAL = [SHOT1_MIRAMAR_7_OF_18, SHOT2_ERANGEL_2_OF_20, SHOT3_ERANGEL_2_OF_21, SHOT4_RONDO_13_OF_20];
