import { getDb, nowIso } from "./db";
import { buildMatcher, matchExcludes, matchKeywords } from "./matching";
import { getSettings } from "./settings";
import { JOB_STATUSES, type JobStatus, type RemoteStatus } from "./types";

export interface JobView {
  id: number;
  source: string;
  title: string;
  company: string | null;
  location: string | null;
  remoteStatus: RemoteStatus;
  /** Link zur Originalanzeige (extern, falls vorhanden, sonst bei der Quelle) */
  link: string;
  sourceUrl: string;
  publishedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  status: JobStatus;
  keywords: string[];
  excludedBy: string[];
  hasDescription: boolean;
}

export interface JobQuery {
  q?: string;
  location?: string;
  /** "any" | "remote" | "hybrid" | "remote_or_hybrid" | "onsite" | "unknown" */
  remote?: string;
  /** "aktiv" (alles außer ausgeblendet) | "alle" | ein konkreter Status */
  status?: string;
  showExcluded?: boolean;
  onlyWithKeywords?: boolean;
  sort?: "relevanz" | "neueste";
}

interface Row {
  id: number;
  source: string;
  url: string;
  external_url: string | null;
  title: string;
  company: string | null;
  location: string | null;
  postal_code: string | null;
  remote_status: RemoteStatus;
  occupations: string | null;
  description: string | null;
  published_at: string | null;
  first_seen_at: string;
  last_seen_at: string;
  status: JobStatus;
}

const norm = (s: string) => s.toLocaleLowerCase("de-DE");

export function listJobs(query: JobQuery) {
  const settings = getSettings();
  const matcher = buildMatcher(settings.keywords, settings.excludeTerms);
  const rows = getDb().prepare("SELECT * FROM jobs").all() as unknown as Row[];

  const q = norm(query.q?.trim() ?? "");
  const loc = norm(query.location?.trim() ?? "");
  const remote = query.remote || "any";
  const status = query.status || "aktiv";

  const counts = { total: rows.length, neu: 0, gemerkt: 0, beworben: 0, ausgeblendet: 0, excluded: 0 };
  const result: (JobView & { _sortDate: string })[] = [];

  for (const r of rows) {
    counts[r.status]++;
    const occ = r.occupations ? (JSON.parse(r.occupations) as string[]).join(" ") : "";
    const haystack = `${r.title}\n${occ}\n${r.description ?? ""}`;
    const keywords = matchKeywords(matcher, haystack);
    const excludedBy = matchExcludes(matcher, r.title);
    if (excludedBy.length && r.status === "neu") counts.excluded++;

    if (status === "aktiv" ? r.status === "ausgeblendet" : status !== "alle" && r.status !== status) continue;
    // Ausschlussbegriffe blenden nur unbearbeitete Jobs aus; markierte bleiben sichtbar.
    if (!query.showExcluded && excludedBy.length && r.status === "neu") continue;
    if (query.onlyWithKeywords && keywords.length === 0) continue;
    if (remote === "remote_or_hybrid" ? !["remote", "hybrid"].includes(r.remote_status) : remote !== "any" && r.remote_status !== remote)
      continue;
    if (loc && !norm(`${r.location ?? ""} ${r.postal_code ?? ""}`).includes(loc)) continue;
    if (q && !norm(`${r.title}\n${r.company ?? ""}\n${occ}\n${r.description ?? ""}`).includes(q)) continue;

    result.push({
      id: r.id,
      source: r.source,
      title: r.title,
      company: r.company,
      location: r.location,
      remoteStatus: r.remote_status,
      link: r.external_url ?? r.url,
      sourceUrl: r.url,
      publishedAt: r.published_at,
      firstSeenAt: r.first_seen_at,
      lastSeenAt: r.last_seen_at,
      status: r.status,
      keywords,
      excludedBy,
      hasDescription: !!r.description,
      _sortDate: r.published_at ?? r.first_seen_at.slice(0, 10),
    });
  }

  result.sort((a, b) =>
    query.sort === "neueste"
      ? b._sortDate.localeCompare(a._sortDate)
      : b.keywords.length - a.keywords.length || b._sortDate.localeCompare(a._sortDate),
  );

  return { jobs: result.map(({ _sortDate, ...j }) => (void _sortDate, j)), counts };
}

export function setJobStatus(id: number, status: string): boolean {
  if (!JOB_STATUSES.includes(status as JobStatus)) throw new Error(`Ungültiger Status: ${status}`);
  const info = getDb()
    .prepare("UPDATE jobs SET status = ?, status_changed_at = ? WHERE id = ?")
    .run(status, nowIso(), id);
  return info.changes > 0;
}
