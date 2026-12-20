import { expect, test } from "bun:test";
import { syncHook } from "../src/lib/sync-hook.server";

const secret = crypto.randomUUID();
const env = { SYNC_CRON_SECRET: secret };
const req = (method = "POST", value = secret) =>
  new Request("http://localhost/api/cron/bol-sync", {
    method,
    headers: { "x-cron-secret": value },
  });
test("scheduler dispatch requires POST, matching authorization and a non-isolated service", async () => {
  let runs = 0;
  const run = async () => {
    runs++;
    return [];
  };
  const refused = await syncHook(req("GET"), run, env);
  expect(refused.status).toBe(405);
  expect(refused.headers.get("allow")).toBe("POST");
  expect((await syncHook(req(), run, {})).status).toBe(401);
  expect((await syncHook(req("POST", ""), run, env)).status).toBe(401);
  expect((await syncHook(req(), run, { ...env, ISOLATED_COMMERCE: "true" })).status).toBe(403);
  expect((await syncHook(req(), run, { ...env, VITE_ISOLATED_DEMO: "true" })).status).toBe(403);
  expect(runs).toBe(0);
  const accepted = await syncHook(req(), run, env);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toMatchObject({ ok: true, ran: 0 });
  expect(runs).toBe(1);
});
test("scheduler distinguishes partial work, skipped jobs and failures without echoing private text", async () => {
  const response = await syncHook(
    req(),
    async () => [
      { ok: true, channelId: "a", skipped: "already running" },
      {
        ok: false,
        channelId: "b",
        ordersImported: 31,
        error: "provider notes",
        readonlyErrors: ["private values"],
      },
    ],
    env,
  );
  expect(response.status).toBe(502);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    ok: false,
    ran: 1,
    results: [
      { ok: true, skipped: true },
      { ok: false, skipped: false, ordersImported: 31 },
    ],
  });
  const down = await syncHook(
    req(),
    async () => {
      throw Error("operational context");
    },
    env,
  );
  expect(down.status).toBe(500);
  expect(await down.text()).not.toContain("operational context");
});
