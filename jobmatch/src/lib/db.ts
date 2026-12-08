import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

/**
 * SQLite-Verbindung (eine pro Server-Prozess) über das in Node eingebaute node:sqlite
 * (kein natives Kompilieren nötig, Node >= 22.13).
 * Pfad per JOBMATCH_DB änderbar, Standard: ./data/jobmatch.db
 */
const DB_PATH = process.env.JOBMATCH_DB || path.join(process.cwd(), "data", "jobmatch.db");

declare global {
  var __jobmatchDb: DatabaseSync | undefined;
}

function open(): DatabaseSync {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  migrate(db);
  return db;
}

function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      source          TEXT NOT NULL,
      source_id       TEXT NOT NULL,
      url             TEXT NOT NULL,
      external_url    TEXT,
      title           TEXT NOT NULL,
      company         TEXT,
      location        TEXT,
      postal_code     TEXT,
      remote_status   TEXT NOT NULL DEFAULT 'unknown',
      occupations     TEXT,
      description     TEXT,
      published_at    TEXT,
      first_seen_at   TEXT NOT NULL,
      last_seen_at    TEXT NOT NULL,
      changed_at      TEXT NOT NULL,
      content_hash    TEXT NOT NULL,
      status          TEXT NOT NULL DEFAULT 'neu',
      status_changed_at TEXT,
      UNIQUE (source, source_id)
    );
    CREATE INDEX IF NOT EXISTS jobs_url_idx ON jobs(url);
    CREATE INDEX IF NOT EXISTS jobs_external_url_idx ON jobs(external_url);

    CREATE TABLE IF NOT EXISTS import_runs (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at      TEXT NOT NULL,
      finished_at     TEXT,
      result_json     TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export function getDb(): DatabaseSync {
  if (!globalThis.__jobmatchDb) globalThis.__jobmatchDb = open();
  return globalThis.__jobmatchDb;
}

export const nowIso = () => new Date().toISOString();

/** Führt fn in einer Transaktion aus (node:sqlite hat kein db.transaction()). */
export function transaction<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
