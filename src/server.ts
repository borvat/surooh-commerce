import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    // External scheduler hook for automatic bol sync (Render Cron / any
    // scheduler): POST /api/cron/bol-sync with header x-cron-secret matching
    // env SYNC_CRON_SECRET. Syncs every due connected channel, no user needed.
    const url = new URL(request.url);
    if (url.pathname === "/api/cron/bol-sync") {
      const secret = process.env["SYNC_CRON_SECRET"];
      if (!secret || request.headers.get("x-cron-secret") !== secret)
        return new Response(JSON.stringify({ ok: false, error: "unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      try {
        const { runDueAutoSyncs } = await import("./lib/auto-sync.server");
        const results = await runDueAutoSyncs("cron");
        return new Response(
          JSON.stringify({
            ok: results.every((r) => r.ok),
            ran: results.filter((r) => !r.skipped).length,
            results,
          }),
          {
            status: results.some((r) => !r.ok) ? 502 : 200,
            headers: { "content-type": "application/json" },
          },
        );
      } catch (e) {
        return new Response(
          JSON.stringify({ ok: false, error: e instanceof Error ? e.message : String(e) }),
          { status: 500, headers: { "content-type": "application/json" } },
        );
      }
    }
    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
