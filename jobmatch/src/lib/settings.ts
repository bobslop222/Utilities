import { getDb } from "./db";
import type { Settings } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  roles: [
    "Junior DevOps Engineer",
    "IT Automation Engineer",
    "Cloud Engineer",
    "Azure Administrator",
    "System Engineer",
  ],
  keywords: [
    "PowerShell",
    "Azure Automation",
    "Azure DevOps",
    "CI/CD|CI-CD|Continuous Integration",
    "Microsoft 365|M365|Office 365",
    "Active Directory|Entra ID",
    "Kubernetes|K8s|AKS",
  ],
  excludeTerms: ["Werkstudent", "Praktikum", "Praktikant", "Ausbildung", "Duales Studium", "Senior", "Principal", "Head of", "Teamleiter"],
  location: "Köln",
  radiusKm: 30,
  includeRemoteGermany: true,
  publishedWithinDays: 60,
};

const KEY = "settings";

export function getSettings(): Settings {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(KEY) as unknown as
    | { value: string }
    | undefined;
  if (!row) return DEFAULT_SETTINGS;
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(row.value) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

const cleanList = (v: unknown): string[] =>
  Array.isArray(v)
    ? [...new Set(v.map((s) => String(s).trim()).filter(Boolean))]
    : [];

/** Validiert Eingaben aus der Weboberfläche und speichert sie. */
export function saveSettings(input: Partial<Settings>): Settings {
  const current = getSettings();
  const next: Settings = {
    roles: input.roles !== undefined ? cleanList(input.roles) : current.roles,
    keywords: input.keywords !== undefined ? cleanList(input.keywords) : current.keywords,
    excludeTerms: input.excludeTerms !== undefined ? cleanList(input.excludeTerms) : current.excludeTerms,
    location: input.location !== undefined ? String(input.location).trim() : current.location,
    radiusKm:
      input.radiusKm !== undefined
        ? Math.min(200, Math.max(0, Math.round(Number(input.radiusKm) || 0)))
        : current.radiusKm,
    includeRemoteGermany:
      input.includeRemoteGermany !== undefined ? Boolean(input.includeRemoteGermany) : current.includeRemoteGermany,
    publishedWithinDays:
      input.publishedWithinDays !== undefined
        ? Math.min(100, Math.max(0, Math.round(Number(input.publishedWithinDays) || 0)))
        : current.publishedWithinDays,
  };
  if (next.roles.length === 0) throw new Error("Mindestens eine Rolle angeben.");
  if (!next.location && !next.includeRemoteGermany)
    throw new Error("Ort angeben oder Remote-Suche in Deutschland aktivieren.");
  getDb()
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(KEY, JSON.stringify(next));
  return next;
}
