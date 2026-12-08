import crypto from "node:crypto";
import { getDb, nowIso, transaction } from "./db";
import { getSettings } from "./settings";
import { activeSources } from "./sources";
import { createPoliteFetcher, SourceBlockedError } from "./sources/http";
import type { ImportResult, NormalizedJob, SourceRunResult } from "./types";

/** Höchstzahl an Volltext-Abrufen pro Import und Quelle (Rücksicht auf die Quelle). */
const MAX_DETAILS_PER_RUN = Number(process.env.JOBMATCH_MAX_DETAILS || 100);

let running: Promise<ImportResult> | null = null;

/** Startet einen Import; läuft schon einer, wird dessen Ergebnis abgewartet. */
export function runImport(): Promise<ImportResult> {
  if (!running) running = doImport().finally(() => (running = null));
  return running;
}

function contentHash(j: NormalizedJob): string {
  return crypto
    .createHash("sha1")
    .update(
      JSON.stringify([j.url, j.externalUrl, j.title, j.company, j.location, j.postalCode, j.remoteStatus, j.occupations, j.publishedAt]),
    )
    .digest("hex");
}

interface ExistingRow {
  id: number;
  content_hash: string;
}

/**
 * Upsert anhand (Quelle, Quellen-ID), ersatzweise anhand der Original-URL.
 * Status-Spalten (status, status_changed_at) werden dabei nie verändert.
 */
function upsertJobs(jobs: NormalizedJob[], result: SourceRunResult, out: ImportResult) {
  const db = getDb();
  const bySourceId = db.prepare("SELECT id, content_hash FROM jobs WHERE source = ? AND source_id = ?");
  const byUrl = db.prepare(
    "SELECT id, content_hash FROM jobs WHERE url = ? OR (external_url IS NOT NULL AND external_url = ?) LIMIT 1",
  );
  const insert = db.prepare(`
    INSERT INTO jobs (source, source_id, url, external_url, title, company, location, postal_code, remote_status,
                      occupations, published_at, first_seen_at, last_seen_at, changed_at, content_hash)
    VALUES (@source, @sourceId, @url, @externalUrl, @title, @company, @location, @postalCode, @remoteStatus,
            @occupations, @publishedAt, @now, @now, @now, @hash)`);
  const update = db.prepare(`
    UPDATE jobs SET source = @source, source_id = @sourceId, url = @url, external_url = @externalUrl, title = @title,
      company = @company, location = @location, postal_code = @postalCode, remote_status = @remoteStatus,
      occupations = @occupations, published_at = COALESCE(@publishedAt, published_at),
      last_seen_at = @now, changed_at = @now, content_hash = @hash
    WHERE id = @id`);
  const touch = db.prepare("UPDATE jobs SET last_seen_at = ? WHERE id = ?");

  const now = nowIso();
  transaction(() => {
    for (const j of jobs) {
      const hash = contentHash(j);
      const existing =
        (bySourceId.get(j.source, j.sourceId) as unknown as ExistingRow | undefined) ??
        (byUrl.get(j.externalUrl ?? j.url, j.externalUrl ?? j.url) as unknown as ExistingRow | undefined);
      const params = {
        source: j.source, sourceId: j.sourceId, url: j.url, externalUrl: j.externalUrl, title: j.title,
        company: j.company, location: j.location, postalCode: j.postalCode, remoteStatus: j.remoteStatus,
        occupations: JSON.stringify(j.occupations), publishedAt: j.publishedAt, now, hash,
      };
      if (!existing) {
        const info = insert.run(params);
        result.newCount++;
        out.newJobs.push({ id: Number(info.lastInsertRowid), title: j.title, company: j.company });
      } else if (existing.content_hash !== hash) {
        update.run({ ...params, id: existing.id });
        result.updatedCount++;
        out.updatedJobs.push({ id: existing.id, title: j.title, company: j.company });
      } else {
        touch.run(now, existing.id);
        result.unchangedCount++;
      }
    }
  });
}

async function doImport(): Promise<ImportResult> {
  const db = getDb();
  const settings = getSettings();
  const out: ImportResult = { startedAt: nowIso(), finishedAt: "", sources: [], newJobs: [], updatedJobs: [] };
  const runId = Number(db.prepare("INSERT INTO import_runs (started_at) VALUES (?)").run(out.startedAt).lastInsertRowid);

  const sources = activeSources();
  if (sources.length === 0) {
    out.sources.push({
      source: "-", sourceName: "-", status: "error", fetched: 0, newCount: 0, updatedCount: 0, unchangedCount: 0,
      detailsFetched: 0, errors: ["Keine Quelle aktiv (JOBMATCH_SOURCES prüfen)."],
    });
  }

  for (const source of sources) {
    const r: SourceRunResult = {
      source: source.id, sourceName: source.name, status: "ok", fetched: 0,
      newCount: 0, updatedCount: 0, unchangedCount: 0, detailsFetched: 0, errors: [],
    };
    out.sources.push(r);
    const http = createPoliteFetcher({ minIntervalMs: source.minIntervalMs });
    try {
      const { jobs, errors } = await source.search(settings, http);
      r.fetched = jobs.length;
      r.errors.push(...errors);
      upsertJobs(jobs, r, out);
      if (errors.length) r.status = "partial";
    } catch (e) {
      // Fehlgeschlagener Abruf: nichts wird gelöscht, bisherige Jobs bleiben erhalten.
      r.status = e instanceof SourceBlockedError ? "skipped" : "error";
      r.errors.push(e instanceof Error ? e.message : String(e));
      continue;
    }

    // Volltexte für Jobs ohne Beschreibung nachladen (neueste zuerst, begrenzt)
    if (source.fetchDescription) {
      const missing = db
        .prepare(
          `SELECT id, source_id FROM jobs WHERE source = ? AND description IS NULL AND status != 'ausgeblendet'
           ORDER BY first_seen_at DESC, published_at DESC LIMIT ?`,
        )
        .all(source.id, MAX_DETAILS_PER_RUN) as unknown as { id: number; source_id: string }[];
      const setDesc = db.prepare("UPDATE jobs SET description = ? WHERE id = ?");
      let detailErrors = 0;
      for (const row of missing) {
        try {
          const desc = await source.fetchDescription(row.source_id, http);
          setDesc.run(desc ?? "", row.id); // "" = abgerufen, aber keine Beschreibung
          r.detailsFetched++;
        } catch (e) {
          if (e instanceof SourceBlockedError) {
            r.errors.push(`Volltexte: ${e.message} – Abruf abgebrochen`);
            break;
          }
          detailErrors++;
          if (detailErrors >= 5) {
            r.errors.push(`Volltexte: ${detailErrors} Fehler, Abruf abgebrochen (${e instanceof Error ? e.message : e})`);
            break;
          }
        }
      }
      if (detailErrors > 0 && detailErrors < 5) r.errors.push(`Volltexte: ${detailErrors} Anzeige(n) nicht abrufbar`);
      if (r.errors.length && r.status === "ok") r.status = "partial";
    }
  }

  out.finishedAt = nowIso();
  db.prepare("UPDATE import_runs SET finished_at = ?, result_json = ? WHERE id = ?").run(
    out.finishedAt,
    JSON.stringify(out),
    runId,
  );
  return out;
}

export function lastImport(): ImportResult | null {
  const row = getDb()
    .prepare("SELECT result_json FROM import_runs WHERE result_json IS NOT NULL ORDER BY id DESC LIMIT 1")
    .get() as unknown as { result_json: string } | undefined;
  return row ? (JSON.parse(row.result_json) as ImportResult) : null;
}
