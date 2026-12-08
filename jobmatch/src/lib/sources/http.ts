/**
 * Höflicher HTTP-Client: Mindestabstand zwischen Requests, Timeout,
 * Beachtung von Retry-After bei 429/503 und Erkennung blockierter Abrufe.
 */

export class SourceBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceBlockedError";
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export interface PoliteFetcher {
  getJson<T>(url: string, headers?: Record<string, string>): Promise<T>;
  requestCount: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createPoliteFetcher(opts: {
  minIntervalMs: number;
  timeoutMs?: number;
  maxRetries?: number;
}): PoliteFetcher {
  let last = 0;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const maxRetries = opts.maxRetries ?? 2;

  const fetcher: PoliteFetcher = {
    requestCount: 0,
    async getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
      for (let attempt = 0; ; attempt++) {
        const wait = last + opts.minIntervalMs - Date.now();
        if (wait > 0) await sleep(wait);
        last = Date.now();
        fetcher.requestCount++;

        let res: Response;
        try {
          res = await fetch(url, {
            headers: { Accept: "application/json", "User-Agent": "JobMatch/0.1 (private Jobsuche)", ...headers },
            signal: AbortSignal.timeout(timeoutMs),
            cache: "no-store",
          });
        } catch (e) {
          const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          if (attempt < maxRetries) {
            await sleep(1000 * (attempt + 1));
            continue;
          }
          throw new Error(`Netzwerkfehler bei ${new URL(url).host}: ${msg}`);
        }

        if (res.headers.get("x-api-blocked") && res.headers.get("x-api-blocked") !== "0") {
          throw new SourceBlockedError(`Quelle meldet X-API-BLOCKED=${res.headers.get("x-api-blocked")}`);
        }
        if (res.status === 401 || res.status === 403) {
          throw new SourceBlockedError(`Zugriff verweigert (HTTP ${res.status})`);
        }
        if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
          const ra = Number(res.headers.get("retry-after"));
          // Bei zu langer Wartezeit lieber abbrechen als den Import endlos hängen lassen
          if (res.status === 429 && ra > 60) throw new SourceBlockedError(`Abruflimit erreicht (Retry-After ${ra}s)`);
          await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : 2000 * (attempt + 1));
          continue;
        }
        if (res.status === 429) throw new SourceBlockedError("Abruflimit erreicht (HTTP 429)");
        if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status} bei ${new URL(url).pathname}`);
        return (await res.json()) as T;
      }
    },
  };
  return fetcher;
}
