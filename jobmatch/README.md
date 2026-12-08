# JobMatch

Lokale Web-App für die eigene Jobsuche: holt Stellenanzeigen aus der Jobbörse der
Bundesagentur für Arbeit, speichert sie in SQLite und zeigt sie als kompakte Liste
mit gefundenen Keywords, Filtern und Markierungen (Merken / Beworben / Ausblenden).

Stack: Next.js 16 (App Router), TypeScript, SQLite über das in Node eingebaute `node:sqlite`
(kein Kompilieren nötig, also auch kein Visual Studio unter Windows).

## Starten

Voraussetzung: Node.js ≥ 22.13 (empfohlen: aktuelle LTS).

```bash
cd jobmatch
npm install
npm run build
npm start          # http://localhost:3000
```

Windows PowerShell 5.1 kennt kein `&&` – die Befehle einzeln nacheinander ausführen.
Die Meldung `ExperimentalWarning: SQLite is an experimental feature` ist harmlos.
Die `npm warn ERESOLVE ... eslint`-Warnungen beim Installieren ebenfalls.

Für die Entwicklung reicht `npm run dev`.

Die Datenbank liegt in `jobmatch/data/jobmatch.db` (wird beim ersten Start angelegt,
ist per `.gitignore` ausgeschlossen). Markierungen, Einstellungen und Jobs bleiben
über Neustarts erhalten. Anderer Pfad: `JOBMATCH_DB=/pfad/zur/datei.db`.

## Erster Import

1. App öffnen, oben rechts **Einstellungen** prüfen (Rollen, Keywords,
   Ausschlussbegriffe, Ort/Umkreis, Remote Deutschland) und speichern.
2. **Jobs aktualisieren** klicken. Der Import dauert ca. 30–90 Sekunden, weil
   die Abfragen bewusst langsam hintereinander laufen.
3. Danach erscheint eine Zusammenfassung: neue, aktualisierte, unveränderte
   Treffer, abgerufene Volltexte und ggf. Fehler pro Quelle.

Ohne Oberfläche: `curl -X POST http://localhost:3000/api/import`

## Quelle konfigurieren

Aktuell gibt es eine echte Quelle: **Jobsuche-API der Bundesagentur für Arbeit**
(`src/lib/sources/arbeitsagentur.ts`, Community-Doku: https://jobsuche.api.bund.dev,
https://github.com/bundesAPI/jobsuche-api).

- Je Rolle eine Umkreissuche um den Ort und – falls aktiviert – eine
  deutschlandweite Suche, von der nur Stellen mit Homeoffice/Remote übernommen werden.
- Für den Keyword-Abgleich werden die Volltexte neuer Anzeigen nachgeladen
  (max. 100 pro Import; der Rest folgt bei den nächsten Importen). Solange kein
  Volltext da ist, steht in der Liste „– (nur Titel)“.

Umgebungsvariablen (alle optional):

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `JOBMATCH_SOURCES` | `arbeitsagentur` | aktive Quellen, kommagetrennt (`sample` = Beispieldaten) |
| `BA_API_KEY` | `jobboerse-jobsuche` | öffentlicher Client-Key der Jobbörse |
| `BA_API_BASE` | `https://rest.arbeitsagentur.de/jobboerse/jobsuche-service` | API-Basis-URL |
| `BA_MAX_PAGES` | `2` | Seiten (à 100) pro Suchanfrage |
| `BA_MIN_INTERVAL_MS` | `600` | Mindestabstand zwischen zwei Requests |
| `JOBMATCH_MAX_DETAILS` | `100` | Volltext-Abrufe pro Import |
| `NODE_USE_ENV_PROXY` | – | `1` setzen, wenn ausgehender Verkehr über `HTTPS_PROXY` laufen muss |

**Beispieldaten:** `JOBMATCH_SOURCES=sample npm start` lädt drei fiktive Einträge,
die als „[BEISPIEL]“ / „Beispieldaten“ gekennzeichnet sind – nur zum Testen ohne Internet.

### Verhalten bei Fehlern und Limits

- Requests laufen nacheinander mit Mindestabstand; bei 429/5xx wird mit
  `Retry-After` bzw. Backoff wiederholt.
- Antwortet die Quelle mit 401/403, `X-API-BLOCKED` oder einem langen
  Abruflimit, wird sie für diesen Import übersprungen (Status „skipped“).
- Ein fehlgeschlagener Abruf löscht nie etwas: bisherige Jobs bleiben sichtbar.
- Ein Job, der nicht mehr gefunden wird, bleibt gespeichert (`last_seen_at` zeigt,
  wann er zuletzt gesehen wurde).

### Weitere Quelle ergänzen

1. Neue Datei in `src/lib/sources/` anlegen, die das Interface `JobSource`
   (`src/lib/sources/types.ts`) implementiert und `NormalizedJob`s liefert.
   Unbekannte Angaben als `null` bzw. `remoteStatus: "unknown"`.
2. In `src/lib/sources/index.ts` registrieren und über `JOBMATCH_SOURCES` aktivieren.

## Datenmodell (Tabelle `jobs`)

Titel, Firma, Ort, PLZ, Remote-Status (`remote` / `hybrid` = Homeoffice möglich /
`onsite` / `unknown`), Link bei der Quelle, Original-Link (extern, falls von der
Quelle geliefert), Quelle + Quellen-ID, Veröffentlichungsdatum (falls geliefert),
erste und letzte Sichtung, Status.

Abgleich beim Import: zuerst über (Quelle, Quellen-ID), ersatzweise über die URL.
Bestehende Einträge werden aktualisiert, **Status wird nie überschrieben**.

## Keywords und Ausschlüsse

- Keywords werden in Titel, Berufsbezeichnungen und Volltext gesucht (ganze Wörter,
  Groß-/Kleinschreibung egal). Synonyme mit `|`: `Kubernetes|K8s|AKS` – angezeigt
  wird der erste Begriff.
- Ausschlussbegriffe werden nur im **Titel** gesucht. Betroffene Jobs werden
  ausgeblendet, solange sie unmarkiert sind („Ausgeschlossene zeigen“ blendet sie ein).
- Änderungen an Keywords/Ausschlüssen gelten sofort für alle gespeicherten Jobs;
  Rollen und Region wirken beim nächsten Import.

## Bewusst nicht enthalten (erstes Release)

Automatische Bewerbungen, KI-Bewertungen, geplante/automatische Abrufe.
