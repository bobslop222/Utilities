import { setJobStatus } from "@/lib/jobs";

export async function PATCH(request: Request, ctx: RouteContext<"/api/jobs/[id]">) {
  const { id } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as { status?: string };
  try {
    const ok = setJobStatus(Number(id), String(body.status));
    if (!ok) return Response.json({ error: "Job nicht gefunden" }, { status: 404 });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
