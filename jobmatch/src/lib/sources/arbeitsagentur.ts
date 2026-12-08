/**
 * Quelle: Jobsuche-API der Bundesagentur für Arbeit (Jobbörse).
 * Community-Dokumentation: https://jobsuche.api.bund.dev / https://github.com/bundesAPI/jobsuche-api
 * Öffentlicher Client-Key "jobboerse-jobsuche" (Header X-API-Key).
 * Hinweis: Die BA bietet die Schnittstelle nicht offiziell an; Endpunkte können sich ändern.
 */
import type { NormalizedJob, RemoteStatus, Settings } from "../types";
import type { PoliteFetcher } from "./http";
import { SourceBlockedError } from "./http";
import type { JobSource, SourceFetchResult } from "./types";

const BASE = process.env.BA_API_BASE || "https://rest.arbeitsagentur.de/jobboerse/jobsuche-service";
const API_KEY = process.env.BA_API_KEY || "jobboerse-jobsuche";
const PAGE_SIZE = 100;
const MAX_PAGES = Number(process.env.BA_MAX_PAGES || 2);

interface BaListItem {
  referenznummer: string;
  stellenangebotsTitel?: string;
  firma?: string;
  hauptberuf?: string;
  alleBerufe?: string[];
  stellenlokationen?: { adresse?: { ort?: string; plz?: string; region?: string; land?: string } }[];
  datumErsteVeroeffentlichung?: string;
  homeofficemoeglich?: boolean;
  homeofficetyp?: string;
  homeofficeprozent?: number;
  externeURL?: string;
  externeUrl?: string;
}

interface BaSearchResponse {
  ergebnisliste?: BaListItem[];
  maxErgebnisse?: number;
}

function remoteStatus(j: BaListItem): RemoteStatus {
  const title = j.stellenangebotsTitel ?? "";
  if (/(?<![\p{L}])(100\s*%\s*)?remote(?![\p{L}])/iu.test(title) && !/hybrid/i.test(title)) return "remote";
  if (j.homeofficeprozent !== undefined && j.homeofficeprozent >= 100) return "remote";
  if (j.homeofficemoeglich === true) return "hybrid";
  if (j.homeofficemoeglich === false) return "onsite";
  return "unknown";
}

function normalize(j: BaListItem): NormalizedJob {
  const locs = j.stellenlokationen ?? [];
  const orte = [...new Set(locs.map((l) => l.adresse?.ort).filter((o): o is string => !!o))];
  const ext = j.externeURL || j.externeUrl || null;
  return {
    source: "arbeitsagentur",
    sourceId: j.referenznummer,
    url: `https://www.arbeitsagentur.de/jobsuche/jobdetail/${encodeURIComponent(j.referenznummer)}`,
    externalUrl: ext && /^https?:\/\//i.test(ext) ? ext : null,
    title: (j.stellenangebotsTitel ?? "").trim() || "(ohne Titel)",
    company: j.firma?.trim() || null,
    location: orte.length ? orte.join(", ") : null,
    postalCode: locs[0]?.adresse?.plz ?? null,
    remoteStatus: remoteStatus(j),
    occupations: j.alleBerufe ?? (j.hauptberuf ? [j.hauptberuf] : []),
    publishedAt: j.datumErsteVeroeffentlichung ?? null,
  };
}

export const arbeitsagentur: JobSource = {
  id: "arbeitsagentur",
  name: "Bundesagentur für Arbeit – Jobbörse",
  minIntervalMs: Number(process.env.BA_MIN_INTERVAL_MS || 600),

  async search(settings: Settings, http: PoliteFetcher): Promise<SourceFetchResult> {
    const byId = new Map<string, NormalizedJob>();
    const errors: string[] = [];

    const queries: { label: string; params: Record<string, string>; remoteOnly: boolean }[] = [];
    for (const role of settings.roles) {
      if (settings.location) {
        queries.push({
          label: `"${role}" in ${settings.location} (+${settings.radiusKm} km)`,
          params: { was: role, wo: settings.location, umkreis: String(settings.radiusKm) },
          remoteOnly: false,
        });
      }
      if (settings.includeRemoteGermany) {
        queries.push({
          label: `"${role}" remote Deutschland`,
          params: { was: role, wo: "Deutschland" },
          remoteOnly: true,
        });
      }
    }

    for (const q of queries) {
      try {
        for (let page = 1; page <= MAX_PAGES; page++) {
          const params = new URLSearchParams({
            ...q.params,
            angebotsart: "1",
            page: String(page),
            size: String(PAGE_SIZE),
          });
          if (settings.publishedWithinDays > 0) params.set("veroeffentlichtseit", String(settings.publishedWithinDays));
          const data = await http.getJson<BaSearchResponse>(`${BASE}/pc/v6/jobs?${params}`, { "X-API-Key": API_KEY });
          const list = data.ergebnisliste ?? [];
          for (const item of list) {
            if (!item.referenznummer) continue;
            const job = normalize(item);
            if (q.remoteOnly && job.remoteStatus !== "remote" && job.remoteStatus !== "hybrid") continue;
            byId.set(job.sourceId, job);
          }
          if (list.length < PAGE_SIZE || page * PAGE_SIZE >= (data.maxErgebnisse ?? 0)) break;
        }
      } catch (e) {
        if (e instanceof SourceBlockedError) throw e; // ganze Quelle überspringen
        errors.push(`${q.label}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }

    if (queries.length > 0 && errors.length === queries.length) {
      throw new Error(`Alle ${queries.length} Abfragen fehlgeschlagen. Erster Fehler: ${errors[0]}`);
    }
    return { jobs: [...byId.values()], errors };
  },

  async fetchDescription(sourceId: string, http: PoliteFetcher): Promise<string | null> {
    const code = Buffer.from(sourceId, "utf8").toString("base64");
    const data = await http.getJson<{ stellenangebotsBeschreibung?: string }>(
      `${BASE}/pc/v4/jobdetails/${encodeURIComponent(code)}`,
      { "X-API-Key": API_KEY },
    );
    return data.stellenangebotsBeschreibung ?? null;
  },
};
