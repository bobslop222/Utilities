import { connection } from "next/server";
import { lastImport, runImport } from "@/lib/importer";

/** Letztes Importergebnis */
export async function GET() {
  await connection();
  return Response.json({ last: lastImport() });
}

/** Import auslösen ("Jobs aktualisieren") */
export async function POST() {
  try {
    const result = await runImport();
    return Response.json(result);
  } catch (e) {
    // Unerwarteter Fehler: Datenbank bleibt unverändert, bisherige Jobs bleiben verfügbar
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
