import { createHash } from "node:crypto";
import sharp from "sharp";
import { matchAlias, slugify } from "../core/aliases.ts";
import { assess } from "../core/confidence.ts";
import { computeContributions } from "../core/contribution.ts";
import { matchFingerprint } from "../core/dedupe.ts";
import { normalizeExtraction } from "../core/parse.ts";
import { FIELD_KEYS, type NormalizedMatch, type ProcessingStatus } from "../core/types.ts";
import { readResultScreen } from "../ocr/vision.ts";
import { adminClient } from "./supabase.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

export const MAX_BYTES = 12 * 1024 * 1024;
export const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

export interface UploadOutcome {
  screenshotId: string | null;
  status: ProcessingStatus | "DUPLICATE";
  matchId?: string;
  message: string;
  warnings: string[];
  summary?: { map: string | null; placement: string | null; players: string[] };
}

/** Downscale/normalise for the model: max 1800px long edge, JPEG q90. Falls back to original. */
async function prepare(buf: Buffer, mime: string) {
  try {
    const out = await sharp(buf)
      .rotate()
      .resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer();
    return { buf: out, mime: "image/jpeg" };
  } catch {
    return { buf, mime };
  }
}

export async function processScreenshot(
  file: { name: string; type: string; bytes: Buffer },
  ctx: { userId: string; sb: SupabaseClient; tournamentId?: string | null; playedAt?: string | null },
): Promise<UploadOutcome> {
  // ---- validation (fast, before any cost) ----
  if (!ALLOWED.includes(file.type))
    return fail(`Unsupported format ${file.type || "unknown"}. Use PNG, JPG or WebP.`);
  if (file.bytes.length === 0) return fail("Empty file.");
  if (file.bytes.length > MAX_BYTES)
    return fail(`File is ${(file.bytes.length / 1048576).toFixed(1)} MB; the limit is 12 MB.`);

  const admin = adminClient();
  const fileHash = createHash("sha256").update(file.bytes).digest("hex");

  // ---- exact re-upload guard ----
  const { data: prior } = await admin
    .from("screenshots")
    .select("id,status")
    .eq("file_hash", fileHash)
    .maybeSingle();
  if (prior && prior.status !== "FAILED")
    return {
      screenshotId: prior.id,
      status: "DUPLICATE",
      message: "This exact screenshot was already uploaded.",
      warnings: [],
    };

  // ---- store original + create tracking row ----
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${fileHash.slice(0, 2)}/${fileHash}.${ext}`;
  const up = await admin.storage.from("screenshots").upload(path, file.bytes, {
    contentType: file.type,
    upsert: true,
  });
  if (up.error) return fail(`Storage upload failed: ${up.error.message}`);

  let screenshotId: string;
  if (prior) {
    screenshotId = prior.id; // retry of a FAILED upload
    await admin
      .from("screenshots")
      .update({ status: "processing", error: null, finished_at: null })
      .eq("id", screenshotId);
  } else {
    const { data, error } = await admin
      .from("screenshots")
      .insert({
        file_hash: fileHash,
        storage_path: path,
        original_name: file.name,
        mime: file.type,
        size_bytes: file.bytes.length,
        uploaded_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error || !data) return fail(`Could not record upload: ${error?.message}`);
    screenshotId = data.id;
  }

  const finish = async (
    status: ProcessingStatus,
    extra: Partial<UploadOutcome> & { error?: string } = {},
  ): Promise<UploadOutcome> => {
    await admin
      .from("screenshots")
      .update({ status, error: extra.error ?? null, finished_at: new Date().toISOString() })
      .eq("id", screenshotId);
    return { screenshotId, status, message: extra.message ?? status, warnings: extra.warnings ?? [], ...extra };
  };

  try {
    // ---- OCR (timeout + retries inside) ----
    const prep = await prepare(file.bytes, file.type);
    const ocr = await readResultScreen(prep.buf, prep.mime);
    const norm = normalizeExtraction(ocr.raw);
    const a = assess(norm);

    await admin.from("ocr_extractions").insert({
      screenshot_id: screenshotId,
      engine: ocr.engine,
      raw: ocr.raw,
      normalized: norm,
      warnings: [...a.warnings, ...a.problems],
      duration_ms: ocr.durationMs,
    });

    if (a.status === "FAILED")
      return finish("FAILED", {
        message: a.problems[0] ?? "Could not read this screenshot.",
        error: a.problems.join("; "),
        warnings: a.warnings,
      });

    // ---- identity resolution ----
    const [{ data: aliases }] = await Promise.all([
      admin.from("player_aliases").select("player_id,alias"),
    ]);
    const rows = buildRows(norm, (aliases ?? []).map((x) => ({ playerId: x.player_id, alias: x.alias })));

    // Follow the in-game names: a clearly-read name nobody owns yet becomes its own
    // tracked profile (tryout) automatically. Blurry names are left unassigned so
    // an OCR misread can never spawn a ghost player.
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].player_id || norm.players[i].ignConfidence < 0.9 || rows[i].ign_raw.length < 3) continue;
      rows[i].player_id = await ensurePlayerForIgn(admin, rows[i].ign_raw);
      rows[i].alias_method = "auto";
    }

    // ---- atomic save (duplicate-safe via fingerprint) ----
    const fingerprint = matchFingerprint(norm);
    const { data: saved, error } = await admin.rpc("ftd_save_match", {
      p: {
        fingerprint,
        screenshot_id: screenshotId,
        tournament_id: ctx.tournamentId ?? null,
        played_at: norm.date ?? ctx.playedAt ?? null,
        map: norm.map,
        mode: norm.mode,
        perspective: norm.perspective,
        team_mode: norm.teamMode,
        placement: norm.placement,
        total_teams: norm.totalTeams,
        status: a.status,
        provisional: false,
        warnings: [...a.warnings, ...a.problems],
        players: rows,
      },
    });
    if (error) throw new Error(`Database save failed: ${error.message}`);

    if (saved.duplicate) {
      await admin
        .from("screenshots")
        .update({ status: "DUPLICATE", finished_at: new Date().toISOString() })
        .eq("id", screenshotId);
      return {
        screenshotId,
        status: "DUPLICATE",
        matchId: saved.match_id,
        message: "Same match already recorded (different file). Nothing was changed.",
        warnings: [],
      };
    }

    return finish(a.status, {
      matchId: saved.match_id,
      message:
        a.status === "SUCCESS"
          ? "Match saved."
          : a.status === "PARTIALLY_PROCESSED"
            ? "Match saved with warnings."
            : "Saved, but some values need correction.",
      warnings: [...a.warnings, ...a.problems],
      summary: {
        map: norm.map,
        placement: norm.placement ? `#${norm.placement}/${norm.totalTeams ?? "?"}` : null,
        players: norm.players.map((p) => p.ign),
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return finish("FAILED", { message: `Processing failed: ${msg}`, error: msg });
  }

  function fail(message: string): UploadOutcome {
    return { screenshotId: null, status: "FAILED", message, warnings: [] };
  }
}

async function ensurePlayerForIgn(admin: SupabaseClient, ign: string): Promise<string | null> {
  // alias may have been created by a concurrent upload
  const { data: al } = await admin.from("player_aliases").select("player_id").eq("alias", ign).maybeSingle();
  if (al) return al.player_id;

  const base = slugify(ign);
  for (let n = 0; n < 5; n++) {
    const slug = n === 0 ? base : `${base}-${n + 1}`;
    const { data, error } = await admin
      .from("players")
      .insert({ display_name: n === 0 ? ign : `${ign} (${n + 1})`, slug, is_tryout: true })
      .select("id")
      .single();
    if (data) {
      await admin.from("player_aliases").insert({ player_id: data.id, alias: ign });
      return data.id;
    }
    if (error?.code !== "23505") return null; // not a name clash: leave unassigned
  }
  return null;
}

export function buildRows(
  norm: NormalizedMatch,
  aliases: { playerId: string; alias: string }[],
) {
  const contrib = computeContributions(
    norm.players.map((p) => ({
      id: p.ign,
      damage: p.fields.damage.status === "value" ? p.fields.damage.value : null,
      kills: p.fields.kills.status === "value" ? p.fields.kills.value : null,
    })),
  );
  return norm.players.map((p) => {
    const m = matchAlias(p.ign, aliases);
    const c = contrib.find((x) => x.id === p.ign)!;
    const trusted = (k: (typeof FIELD_KEYS)[number]) =>
      p.fields[k].status === "value" ? p.fields[k].value : null;
    return {
      player_id: m?.playerId ?? null,
      ign_raw: p.ign,
      alias_method: (m?.method ?? null) as string | null,
      kills: trusted("kills"),
      assists: trusted("assists"),
      damage: trusted("damage"),
      survival_min: trusted("survivalMin"),
      healed: trusted("healed"),
      rescue: trusted("rescue"),
      recall: trusted("recall"),
      rating: trusted("rating"),
      // uncertain values are NOT written to the stat columns; the model's
      // reading is kept in `confidence`/ocr_extractions so a correction can see it
      field_status: Object.fromEntries(FIELD_KEYS.map((k) => [k, p.fields[k].status])),
      confidence: Object.fromEntries(FIELD_KEYS.map((k) => [k, p.fields[k].confidence])),
      damage_share: c.damageShare,
      kill_share: c.killShare,
      contribution: c.contribution,
    };
  });
}
