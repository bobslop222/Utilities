import { connection } from "next/server";
import { getSettings, saveSettings } from "@/lib/settings";
import type { Settings } from "@/lib/types";

export async function GET() {
  await connection();
  return Response.json(getSettings());
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as Partial<Settings>;
    return Response.json(saveSettings(body));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
