import { connection } from "next/server";
import { listJobs } from "@/lib/jobs";

export async function GET(request: Request) {
  await connection();
  const p = new URL(request.url).searchParams;
  const data = listJobs({
    q: p.get("q") ?? undefined,
    location: p.get("location") ?? undefined,
    remote: p.get("remote") ?? undefined,
    status: p.get("status") ?? undefined,
    showExcluded: p.get("showExcluded") === "1",
    onlyWithKeywords: p.get("onlyWithKeywords") === "1",
    sort: p.get("sort") === "neueste" ? "neueste" : "relevanz",
  });
  return Response.json(data);
}
