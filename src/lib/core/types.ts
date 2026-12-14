export type FieldKey =
  | "kills"
  | "assists"
  | "damage"
  | "survivalMin"
  | "healed"
  | "rescue"
  | "recall"
  | "rating";

export const FIELD_KEYS: FieldKey[] = [
  "kills",
  "assists",
  "damage",
  "survivalMin",
  "healed",
  "rescue",
  "recall",
  "rating",
];

/**
 * value  = confirmed reading (0 is a real, confirmed zero)
 * missing = column not visible / not readable at all
 * uncertain = a value was read but confidence is below the trust threshold
 */
export type FieldStatus = "value" | "missing" | "uncertain";

export interface Field {
  value: number | null;
  status: FieldStatus;
  confidence: number;
}

/** What the vision model returns (untrusted, loosely typed). */
export interface RawPlayerRow {
  ign?: unknown;
  kills?: unknown;
  assists?: unknown;
  damage?: unknown;
  survived?: unknown;
  healed?: unknown;
  rescue?: unknown;
  recall?: unknown;
  rating?: unknown;
  confidence?: Record<string, unknown>;
}

export interface RawExtraction {
  layoutRecognized?: unknown;
  match?: {
    placement?: unknown; // "#4/20" or 4
    totalTeams?: unknown;
    map?: unknown;
    mode?: unknown;
    perspective?: unknown;
    teamMode?: unknown;
    date?: unknown;
    confidence?: unknown;
  };
  players?: RawPlayerRow[];
}

export interface NormalizedPlayer {
  ign: string;
  ignConfidence: number;
  fields: Record<FieldKey, Field>;
}

export interface NormalizedMatch {
  layoutRecognized: boolean;
  placement: number | null;
  totalTeams: number | null;
  map: string | null;
  mode: string | null;
  perspective: "TPP" | "FPP" | null;
  teamMode: "Solo" | "Duo" | "Squad" | null;
  date: string | null; // ISO date if readable
  confidence: number;
  players: NormalizedPlayer[];
}

export interface AliasRecord {
  playerId: string;
  alias: string;
}

export type ProcessingStatus =
  | "SUCCESS"
  | "PARTIALLY_PROCESSED"
  | "NEEDS_CORRECTION"
  | "FAILED";
