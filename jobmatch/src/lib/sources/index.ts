import { arbeitsagentur } from "./arbeitsagentur";
import { sampleSource } from "./sample";
import type { JobSource } from "./types";

/** Alle bekannten Quellen. Neue Anbieter hier ergänzen. */
const ALL: JobSource[] = [arbeitsagentur, sampleSource];

/**
 * Aktive Quellen, per Umgebungsvariable JOBMATCH_SOURCES (kommagetrennt) wählbar.
 * Standard: nur die echte Quelle "arbeitsagentur".
 */
export function activeSources(): JobSource[] {
  const wanted = (process.env.JOBMATCH_SOURCES || "arbeitsagentur")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return ALL.filter((s) => wanted.includes(s.id));
}
