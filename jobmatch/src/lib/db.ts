import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

/**
 * SQLite-Verbindung (eine pro Server-Prozess).
 * Pfad per JOBMATCH_DB änderbar, Standard: ./data/jobmatch.db
 */
const DB_PATH = process.env.JOBMATCH_DB || path.join(process.cwd(), "data", "jobmatch.db");

declare global {
  var __jobmatchDb: Database.Database | undefined;
}

function open(): Database.Database {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

function migrate(db: Database.Database) {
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

export function getDb(): Database.Database {
  if (!globalThis.__jobmatchDb) globalThis.__jobmatchDb = open();
  return globalThis.__jobmatchDb;
}

export const nowIso = () => new Date().toISOString();
