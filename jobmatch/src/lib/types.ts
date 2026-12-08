export type RemoteStatus = "remote" | "hybrid" | "onsite" | "unknown";
export type JobStatus = "neu" | "gemerkt" | "beworben" | "ausgeblendet";

export const JOB_STATUSES: JobStatus[] = ["neu", "gemerkt", "beworben", "ausgeblendet"];

export interface Settings {
  /** Suchbegriffe (Rollen), je Begriff wird eine Suche ausgeführt */
  roles: string[];
  /** Keywords; Synonyme mit "|" trennen, z. B. "Microsoft 365|M365" */
  keywords: string[];
  /** Ausschlussbegriffe (werden im Titel gesucht) */
  excludeTerms: string[];
  /** Ort für die Umkreissuche */
  location: string;
  radiusKm: number;
  /** zusätzlich deutschlandweit nach Stellen mit Homeoffice suchen */
  includeRemoteGermany: boolean;
  /** nur Anzeigen der letzten N Tage (0 = alle) */
  publishedWithinDays: number;
}

/** Normalisierter Job, wie ihn jede Quelle liefern muss. Fehlende Angaben = null. */
export interface NormalizedJob {
  source: string;
  sourceId: string;
  /** stabiler Link zur Anzeige bei der Quelle */
  url: string;
  /** Link zur Originalanzeige beim Arbeitgeber/externer Börse, falls bekannt */
  externalUrl: string | null;
  title: string;
  company: string | null;
  location: string | null;
  postalCode: string | null;
  remoteStatus: RemoteStatus;
  occupations: string[];
  publishedAt: string | null;
}

export interface SourceRunResult {
  source: string;
  sourceName: string;
  status: "ok" | "partial" | "error" | "skipped";
  fetched: number;
  newCount: number;
  updatedCount: number;
  unchangedCount: number;
  detailsFetched: number;
  errors: string[];
}

export interface ImportResult {
  startedAt: string;
  finishedAt: string;
  sources: SourceRunResult[];
  newJobs: { id: number; title: string; company: string | null }[];
  updatedJobs: { id: number; title: string; company: string | null }[];
}
