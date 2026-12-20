import type { SyncRunResult } from "./auto-sync.server";

/** A scheduler needs the outcome and counts. Keep individual provider and
 * database errors inside the authorized channel log, out of job responses. */
export async function syncHook(
  request: Request,
  run: () => Promise<SyncRunResult[]>,
  env: Record<string, string | undefined> = process.env,
) {
  const reply = (status: number, body: unknown, extra: Record<string, string> = {}) =>
    Response.json(body, { status, headers: { "cache-control": "no-store", ...extra } });
  if (request.method !== "POST")
    return reply(405, { ok: false, error: "method not allowed" }, { allow: "POST" });
  const secret = env["SYNC_CRON_SECRET"];
  if (!secret || request.headers.get("x-cron-secret") !== secret)
    return reply(401, { ok: false, error: "unauthorized" });
  if (env["ISOLATED_COMMERCE"] === "true" || env["VITE_ISOLATED_DEMO"] === "true")
    return reply(403, { ok: false, error: "isolated environment" });
  try {
    const result = await run();
    const ok = result.every((r) => r.ok);
    return reply(ok ? 200 : 502, {
      ok,
      ran: result.filter((r) => !r.skipped).length,
      results: result.map(
        ({ ok, skipped, ordersImported, offersImported, imagesImported, readonlyImported }) => ({
          ok,
          skipped: !!skipped,
          ordersImported,
          offersImported,
          imagesImported,
          readonlyImported,
        }),
      ),
    });
  } catch {
    return reply(500, { ok: false, error: "sync unavailable" });
  }
}
