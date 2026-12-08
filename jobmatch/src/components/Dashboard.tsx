"use client";

import { useCallback, useEffect, useState } from "react";
import type { JobView } from "@/lib/jobs";
import type { ImportResult, JobStatus, Settings } from "@/lib/types";

type Counts = { total: number; neu: number; gemerkt: number; beworben: number; ausgeblendet: number; excluded: number };

const REMOTE_LABEL: Record<string, string> = {
  remote: "Remote",
  hybrid: "Homeoffice möglich",
  onsite: "Vor Ort",
  unknown: "unbekannt",
};

const STATUS_ACTIONS: { status: JobStatus; label: string; icon: string }[] = [
  { status: "gemerkt", label: "Merken", icon: "★" },
  { status: "beworben", label: "Beworben", icon: "✓" },
  { status: "ausgeblendet", label: "Ausblenden", icon: "⊘" },
];

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString("de-DE") : "–");

export default function Dashboard() {
  const [jobs, setJobs] = useState<JobView[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const [remote, setRemote] = useState("any");
  const [status, setStatus] = useState("aktiv");
  const [sort, setSort] = useState("relevanz");
  const [showExcluded, setShowExcluded] = useState(false);
  const [onlyWithKeywords, setOnlyWithKeywords] = useState(false);

  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ q, location, remote, status, sort });
    if (showExcluded) p.set("showExcluded", "1");
    if (onlyWithKeywords) p.set("onlyWithKeywords", "1");
    try {
      const res = await fetch(`/api/jobs?${p}`, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { jobs: JobView[]; counts: Counts };
      setJobs(data.jobs);
      setCounts(data.counts);
      setLoadError(null);
    } catch (e) {
      setLoadError(`Jobliste konnte nicht geladen werden: ${e instanceof Error ? e.message : e}`);
    } finally {
      setLoading(false);
    }
  }, [q, location, remote, status, sort, showExcluded, onlyWithKeywords]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => {
    fetch("/api/import", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { last: ImportResult | null }) => setImportResult(d.last))
      .catch(() => {});
  }, []);

  async function runImport() {
    setImporting(true);
    setImportError(null);
    try {
      const res = await fetch("/api/import", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      setImportResult(data as ImportResult);
    } catch (e) {
      setImportError(`Import fehlgeschlagen: ${e instanceof Error ? e.message : e}. Bisherige Jobs bleiben erhalten.`);
    } finally {
      setImporting(false);
      load();
    }
  }

  async function changeStatus(job: JobView, next: JobStatus) {
    const target: JobStatus = job.status === next ? "neu" : next;
    setJobs((js) => js.map((j) => (j.id === job.id ? { ...j, status: target } : j)));
    const res = await fetch(`/api/jobs/${job.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: target }),
    });
    if (!res.ok) alert("Status konnte nicht gespeichert werden.");
    load();
  }

  return (
    <main className="wrap">
      <header className="top">
        <div>
          <h1>JobMatch</h1>
          {counts && (
            <span className="muted">
              {counts.total} Jobs gespeichert · {counts.gemerkt} gemerkt · {counts.beworben} beworben ·{" "}
              {counts.ausgeblendet} ausgeblendet
            </span>
          )}
        </div>
        <div className="actions">
          <button className="secondary" onClick={() => setShowSettings((s) => !s)}>
            {showSettings ? "Einstellungen schließen" : "Einstellungen"}
          </button>
          <button className="primary" onClick={runImport} disabled={importing}>
            {importing ? "Aktualisiere … (bis zu 1–2 Min.)" : "Jobs aktualisieren"}
          </button>
        </div>
      </header>

      {showSettings && <SettingsPanel onSaved={load} />}

      {importError && <div className="alert error">{importError}</div>}
      {importResult && <ImportSummary result={importResult} />}

      <section className="filters">
        <input placeholder="Suchbegriff (Titel, Firma, Text)" value={q} onChange={(e) => setQ(e.target.value)} />
        <input placeholder="Ort / PLZ" value={location} onChange={(e) => setLocation(e.target.value)} />
        <select value={remote} onChange={(e) => setRemote(e.target.value)} aria-label="Remote">
          <option value="any">Remote: alle</option>
          <option value="remote_or_hybrid">Remote oder Homeoffice</option>
          <option value="remote">nur Remote</option>
          <option value="hybrid">Homeoffice möglich</option>
          <option value="onsite">Vor Ort</option>
          <option value="unknown">unbekannt</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="aktiv">Status: alle außer ausgeblendet</option>
          <option value="neu">neu</option>
          <option value="gemerkt">gemerkt</option>
          <option value="beworben">beworben</option>
          <option value="ausgeblendet">ausgeblendet</option>
          <option value="alle">alle</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sortierung">
          <option value="relevanz">Sortierung: meiste Keywords</option>
          <option value="neueste">Sortierung: neueste</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={onlyWithKeywords} onChange={(e) => setOnlyWithKeywords(e.target.checked)} />
          nur mit Keywords
        </label>
        <label className="check">
          <input type="checkbox" checked={showExcluded} onChange={(e) => setShowExcluded(e.target.checked)} />
          Ausgeschlossene zeigen{counts ? ` (${counts.excluded})` : ""}
        </label>
      </section>

      {loadError && <div className="alert error">{loadError}</div>}

      <p className="muted small">{loading ? "Lade …" : `${jobs.length} Treffer`}</p>

      {!loading && jobs.length === 0 && (
        <div className="empty">
          Keine Jobs für diese Filter. {counts?.total === 0 && "Klicke auf „Jobs aktualisieren“, um den ersten Import zu starten."}
        </div>
      )}

      {jobs.length > 0 && (
        <table className="jobs">
          <thead>
            <tr>
              <th>Firma</th>
              <th>Rolle</th>
              <th>Ort</th>
              <th>Remote</th>
              <th>Keywords</th>
              <th>Veröff.</th>
              <th>Markierung</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id} className={`st-${j.status}`}>
                <td className="company">{j.company ?? <span className="muted">unbekannt</span>}</td>
                <td>
                  <a href={j.link} target="_blank" rel="noopener noreferrer" className="title">
                    {j.title}
                  </a>
                  {j.link !== j.sourceUrl && (
                    <a href={j.sourceUrl} target="_blank" rel="noopener noreferrer" className="srclink" title="Anzeige in der Jobbörse">
                      BA
                    </a>
                  )}
                  {j.source === "sample" && <span className="tag warn">Beispieldaten</span>}
                  {j.excludedBy.length > 0 && <span className="tag warn">ausgeschlossen: {j.excludedBy.join(", ")}</span>}
                </td>
                <td>{j.location ?? <span className="muted">unbekannt</span>}</td>
                <td>
                  <span className={`remote r-${j.remoteStatus}`}>{REMOTE_LABEL[j.remoteStatus]}</span>
                </td>
                <td>
                  {j.keywords.length ? (
                    j.keywords.map((k) => (
                      <span key={k} className="tag kw">
                        {k}
                      </span>
                    ))
                  ) : (
                    <span className="muted small" title={j.hasDescription ? "" : "Volltext noch nicht geladen – nur Titel geprüft"}>
                      {j.hasDescription ? "–" : "– (nur Titel)"}
                    </span>
                  )}
                </td>
                <td className="small" title={`Zuerst gesehen ${fmtDate(j.firstSeenAt)}, zuletzt ${fmtDate(j.lastSeenAt)}`}>
                  {fmtDate(j.publishedAt)}
                </td>
                <td className="marks">
                  {STATUS_ACTIONS.map((a) => (
                    <button
                      key={a.status}
                      className={`mark ${j.status === a.status ? "on" : ""}`}
                      title={j.status === a.status ? `${a.label} zurücknehmen` : a.label}
                      onClick={() => changeStatus(j, a.status)}
                    >
                      {a.icon} {a.label}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}

function ImportSummary({ result }: { result: ImportResult }) {
  const [open, setOpen] = useState(false);
  const newCount = result.sources.reduce((s, r) => s + r.newCount, 0);
  const updCount = result.sources.reduce((s, r) => s + r.updatedCount, 0);
  const errors = result.sources.flatMap((r) => r.errors.map((e) => `${r.sourceName}: ${e}`));
  const failed = result.sources.some((r) => r.status === "error" || r.status === "skipped");
  return (
    <div className={`alert ${failed ? "error" : errors.length ? "warn" : "ok"}`}>
      <strong>Letzter Import {new Date(result.finishedAt).toLocaleString("de-DE")}:</strong> {newCount} neu ·{" "}
      {updCount} aktualisiert ·{" "}
      {result.sources.map((r) => `${r.sourceName}: ${r.fetched} abgerufen, ${r.unchangedCount} unverändert, ${r.detailsFetched} Volltexte (${r.status})`).join(" · ")}
      {errors.length > 0 && (
        <ul className="errors">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      {(result.newJobs.length > 0 || result.updatedJobs.length > 0) && (
        <>
          {" "}
          <button className="link" onClick={() => setOpen((o) => !o)}>
            {open ? "Details ausblenden" : "neue/aktualisierte anzeigen"}
          </button>
          {open && (
            <div className="importlists">
              {result.newJobs.length > 0 && (
                <div>
                  <b>Neu</b>
                  <ul>{result.newJobs.map((j) => <li key={j.id}>{j.title} – {j.company ?? "unbekannt"}</li>)}</ul>
                </div>
              )}
              {result.updatedJobs.length > 0 && (
                <div>
                  <b>Aktualisiert</b>
                  <ul>{result.updatedJobs.map((j) => <li key={j.id}>{j.title} – {j.company ?? "unbekannt"}</li>)}</ul>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SettingsPanel({ onSaved }: { onSaved: () => void }) {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [roles, setRoles] = useState("");
  const [keywords, setKeywords] = useState("");
  const [excludes, setExcludes] = useState("");

  useEffect(() => {
    fetch("/api/settings", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: Settings) => {
        setS(d);
        setRoles(d.roles.join("\n"));
        setKeywords(d.keywords.join("\n"));
        setExcludes(d.excludeTerms.join("\n"));
      });
  }, []);

  if (!s) return <section className="settings">Lade Einstellungen …</section>;

  const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);

  async function save() {
    if (!s) return;
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...s, roles: lines(roles), keywords: lines(keywords), excludeTerms: lines(excludes) }),
    });
    const data = await res.json();
    if (!res.ok) return setMsg({ kind: "error", text: data.error });
    setS(data);
    setMsg({ kind: "ok", text: "Gespeichert. Keywords/Ausschlüsse gelten sofort; Region und Rollen beim nächsten Import." });
    onSaved();
  }

  return (
    <section className="settings">
      <div className="grid">
        <label>
          Rollen (eine pro Zeile, je Rolle eine Suche)
          <textarea rows={9} value={roles} onChange={(e) => setRoles(e.target.value)} />
        </label>
        <label>
          Keywords (eine pro Zeile, Synonyme mit | trennen)
          <textarea rows={9} value={keywords} onChange={(e) => setKeywords(e.target.value)} />
        </label>
        <label>
          Ausschlussbegriffe (im Titel, eine pro Zeile)
          <textarea rows={9} value={excludes} onChange={(e) => setExcludes(e.target.value)} />
        </label>
        <div className="region">
          <label>
            Ort
            <input value={s.location} onChange={(e) => setS({ ...s, location: e.target.value })} />
          </label>
          <label>
            Umkreis (km)
            <input type="number" min={0} max={200} value={s.radiusKm} onChange={(e) => setS({ ...s, radiusKm: Number(e.target.value) })} />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={s.includeRemoteGermany}
              onChange={(e) => setS({ ...s, includeRemoteGermany: e.target.checked })}
            />
            zusätzlich Remote/Homeoffice in ganz Deutschland
          </label>
          <label>
            nur Anzeigen der letzten … Tage (0 = alle)
            <input
              type="number"
              min={0}
              max={100}
              value={s.publishedWithinDays}
              onChange={(e) => setS({ ...s, publishedWithinDays: Number(e.target.value) })}
            />
          </label>
        </div>
      </div>
      <div className="actions">
        <button className="primary" onClick={save}>
          Speichern
        </button>
        {msg && <span className={msg.kind === "ok" ? "okText" : "errText"}>{msg.text}</span>}
      </div>
    </section>
  );
}
