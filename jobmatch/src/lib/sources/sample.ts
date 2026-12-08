/**
 * BEISPIELDATEN – keine echten Stellen!
 * Nur für Offline-Tests, aktivierbar mit JOBMATCH_SOURCES=sample.
 * Alle Einträge sind im Titel und in der Quelle als Beispiel gekennzeichnet.
 */
import type { JobSource } from "./types";

const DESCRIPTIONS: Record<string, string> = {
  "sample-1": "Beispieltext: Automatisierung mit PowerShell und Azure Automation, Betrieb von Active Directory.",
  "sample-2": "Beispieltext: CI/CD-Pipelines mit Azure DevOps, Container auf Kubernetes.",
  "sample-3": "Beispieltext: Betreuung von Microsoft 365 und Entra ID.",
};

export const sampleSource: JobSource = {
  id: "sample",
  name: "BEISPIELDATEN (keine echten Stellen)",
  minIntervalMs: 0,
  async search() {
    const mk = (id: string, title: string, location: string, remote: "remote" | "hybrid" | "onsite") => ({
      source: "sample",
      sourceId: id,
      url: `https://example.invalid/beispiel/${id}`,
      externalUrl: null,
      title: `[BEISPIEL] ${title}`,
      company: "Beispiel GmbH (fiktiv)",
      location,
      postalCode: null,
      remoteStatus: remote,
      occupations: [],
      publishedAt: null,
    });
    return {
      jobs: [
        mk("sample-1", "IT Automation Engineer", "Köln", "hybrid"),
        mk("sample-2", "Junior DevOps Engineer", "Deutschland", "remote"),
        mk("sample-3", "Azure Administrator", "Bonn", "onsite"),
      ],
      errors: [],
    };
  },
  async fetchDescription(sourceId) {
    return DESCRIPTIONS[sourceId] ?? null;
  },
};
