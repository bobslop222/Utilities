import type { NormalizedJob, Settings } from "../types";
import type { PoliteFetcher } from "./http";

export interface SourceFetchResult {
  jobs: NormalizedJob[];
  /** Fehler einzelner Teilabfragen; die übrigen Ergebnisse werden trotzdem gespeichert */
  errors: string[];
}

/**
 * Schnittstelle für eine Job-Quelle. Neue Anbieter implementieren dieses
 * Interface und werden in sources/index.ts registriert.
 */
export interface JobSource {
  /** stabiler, technischer Name (wird in der DB gespeichert) */
  id: string;
  /** Anzeigename */
  name: string;
  /** Mindestabstand zwischen zwei Requests an diese Quelle in ms */
  minIntervalMs: number;
  search(settings: Settings, http: PoliteFetcher): Promise<SourceFetchResult>;
  /** optional: Volltext einer Anzeige nachladen (für den Keyword-Abgleich) */
  fetchDescription?(sourceId: string, http: PoliteFetcher): Promise<string | null>;
}
