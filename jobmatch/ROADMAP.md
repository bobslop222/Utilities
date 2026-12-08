# JobMatch – nächste Schritte

Stand: 08.12.2026. Release 1 (Import → Datenbank → Jobliste, lokal) ist fertig.
Die Punkte unten sind geplant, noch nicht umgesetzt.

## 1. Login und geschützter Zugriff (Voraussetzung für jeden Server-Betrieb)

Ziel: Ohne Anmeldung ist nichts zu sehen und nichts aufrufbar – weder die Oberfläche
noch die API.

- Single-User-Login (nur ich): Passwort-Hash aus Umgebungsvariable oder einmaliger
  Einrichtung, Session als httpOnly-/Secure-Cookie, Logout, Sperre nach mehreren
  Fehlversuchen.
- Serverseitige Prüfung zentral in `src/proxy.ts` (Next.js 16) **und** in jeder
  Route unter `/api/*` – nicht nur ausgeblendete Elemente im Frontend.
- Ohne Session: Seiten leiten auf `/login` um, API antwortet mit 401.
- Einstellungen, Lebenslauf, Interessen und API-Schlüssel nie in öffentlich
  auslieferbaren Dateien oder im Client-Bundle.

## 2. Bewertung der Jobs mit Claude (Lebenslauf + Interessen)

Hebt den Punkt „keine KI-Bewertungen“ aus Release 1 auf.

- Einstellungsbereich (nur nach Login):
  - Lebenslauf als Text oder PDF hochladen, Interessen/Prioritäten als Freitext.
  - **Anthropic-API-Schlüssel eintragen.** Er wird nur serverseitig gespeichert
    (verschlüsselt, Schlüssel zum Entschlüsseln aus Umgebungsvariable), nie an den
    Browser zurückgegeben – dort nur maskiert (`sk-ant-…abcd`) mit „ersetzen“/„löschen“.
  - Modellauswahl und Kostenlimit pro Lauf (max. Anzahl Bewertungen).
- Bewertung pro Job: Punktzahl (z. B. 0–100), kurze Begründung, passende und
  fehlende Anforderungen. Gespeichert in der DB mit Zeitpunkt und Modell, damit
  bereits bewertete Jobs nicht erneut Kosten verursachen.
- Auslösung manuell („Auswahl bewerten“ / „neue Jobs bewerten“), kein
  automatischer Lauf.
- Liste: Spalte „Passung“, Filter und Sortierung nach Bewertung.
- Keine automatischen Bewerbungen.

## 3. Deployment auf die eigenen Server

- Dockerfile (Next.js `standalone`, `node:22-alpine`), SQLite-Datei in einem
  persistenten Volume, Healthcheck-Route.
- Läuft getrennt von StreamHosting als eigener Dienst unter einer eigenen
  Subdomain hinter dem vorhandenen Reverse Proxy (aktuell Caddy).
- Erst nach Punkt 1 öffentlich erreichbar machen.
- Je nach Entscheidung zu Punkt 4: zunächst Docker Compose auf dem
  Control-Plane-Server oder direkt als Kubernetes-Deployment.

## 4. Kubernetes-Cluster aus den drei Servern

Ausgangslage (aus der StreamHosting-Session): drei Server, auf denen
streamhosting.live produktiv läuft – ein Control-Plane-Server mit Docker Compose
(Backend, Frontend, Worker, Monitor, PostgreSQL, Caddy), Auto-Deploy per GitHub
Actions bei jedem Push auf `main`, die übrigen Server als Relay-Nodes.

Vorschlag:
- Distribution: k3s, alle drei Nodes als Server-Nodes mit eingebettetem etcd
  (übersteht den Ausfall eines Nodes).
- Vernetzung über privates Netz oder WireGuard; Firewall nur für die nötigen Ports
  (6443, 10250, Flannel/WireGuard) zwischen den Nodes.
- Ingress: Traefik (k3s-Standard) oder Caddy weiterverwenden; TLS per cert-manager.
- Speicher: PostgreSQL und SQLite brauchen persistente Volumes – Longhorn
  (repliziert) oder `local-path` mit fester Node-Bindung plus Backups.
- Relays: per Label/Taint auf die Relay-Nodes gepinnt, ggf. `hostNetwork` für
  Streaming-Ports (RTMP/SRT) – Latenz und Bandbreite vorher messen.
- Deploy: GitHub Actions bauen Images in eine Registry (z. B. GHCR) und rollen per
  `kubectl`/Helm aus statt `docker compose up` per SSH.

Ablauf ohne Ausfall der laufenden Plattform:
1. Bestandsaufnahme: Hardware, OS, belegte Ports, Datenbankgröße, Backups prüfen.
2. Backup von PostgreSQL und `.env.production`, Rückweg festlegen.
3. k3s zuerst auf einem Relay-Node testen, dann Cluster aufbauen.
4. Dienste einzeln migrieren (JobMatch zuerst als risikoarmer Testfall),
   DNS erst nach erfolgreichem Test umstellen.
5. Docker-Compose-Stack erst abschalten, wenn alles im Cluster läuft.

Offene Fragen:
- Hardware je Server (CPU, RAM, Disk) und Betriebssystem?
- Sind die Server über ein privates Netz verbunden?
- Wie viel Ausfallzeit ist für streamhosting.live akzeptabel?
- Gehört der Cluster-Umbau ins StreamHosting-Repository (Infrastruktur) statt hierher?
