// Pure runner: all database and Bol operations are injected mocks.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

async function source(path) {
  return import(
    "data:text/javascript;base64," +
      Buffer.from(stripTypeScriptTypes(readFileSync(path, "utf8"), { mode: "transform" })).toString(
        "base64",
      )
  );
}
const { runSyncStep, classifySyncFailure, isGlobalReadFailure } =
  await source("src/lib/sync-engine.ts");
const { BolHttpError, BolNetworkError, BolIdentityError } = await source("src/lib/bol.server.ts");
const claim = {
  claimed: true,
  state: "running",
  phase: "snapshot",
  lease: "fence",
  version: "version",
  retailer: "1",
  force: false,
  cursor: null,
  snapshotAt: null,
};

function fixture(overrides = {}) {
  const calls = [];
  const deps = {
    claim: async () => (calls.push("claim"), claim),
    readSnapshot: async (c) => (calls.push(["snapshot", c.lease]), { snapshot: true }),
    commitSnapshot: async (c, payload) => (calls.push(["commit", c.lease, payload]), "queued"),
    readCatalog: async (c) => (calls.push(["catalog", c.cursor]), []),
    commitCatalog: async (c, payload) => (
      calls.push(["catalog-commit", c.lease, payload]),
      "succeeded"
    ),
    fail: async (c, failure) => (calls.push(["fail", c.lease, failure]), "retry_wait"),
    ...overrides,
  };
  return { calls, deps };
}

test("no claim means no network or database write", async () => {
  const { calls, deps } = fixture({ claim: async () => ({ claimed: false, state: "retry_wait" }) });
  assert.deepEqual(await runSyncStep(deps), { state: "retry_wait", progressed: false });
  assert.deepEqual(calls, []);
});
test("snapshot and catalog are independently checkpointed with the lease", async () => {
  let { calls, deps } = fixture();
  assert.deepEqual(await runSyncStep(deps), { state: "queued", progressed: true });
  assert.deepEqual(calls, [
    "claim",
    ["snapshot", "fence"],
    ["commit", "fence", { snapshot: true }],
  ]);
  ({ calls, deps } = fixture({
    claim: async () => ({ ...claim, phase: "catalog", cursor: "saved" }),
  }));
  assert.deepEqual(await runSyncStep(deps), { state: "succeeded", progressed: true });
  assert.deepEqual(calls, [
    ["catalog", "saved"],
    ["catalog-commit", "fence", []],
  ]);
});
test("a failed remote read never commits partial data; retry code and server delay only", async () => {
  const { calls, deps } = fixture({
    readSnapshot: async () => {
      throw new BolHttpError(429, "private operation", 90);
    },
  });
  assert.deepEqual(await runSyncStep(deps), { state: "retry_wait", progressed: true });
  assert.deepEqual(calls, [
    "claim",
    ["fail", "fence", { code: "RATE_LIMIT", retryAfterSeconds: 90 }],
  ]);
});
test("a lost commit response cannot pretend success or overwrite newer state", async () => {
  const { deps } = fixture({
    commitSnapshot: async () => {
      throw Error("response lost");
    },
    fail: async () => {
      throw Error("Sync lease expired or replaced");
    },
  });
  await assert.rejects(runSyncStep(deps), /lease expired/);
});
test("typed failure policy does not retry authorization or arbitrary errors", () => {
  assert.deepEqual(classifySyncFailure(new BolNetworkError("offers")), {
    code: "NETWORK",
    retryAfterSeconds: 0,
  });
  assert.equal(classifySyncFailure(new BolIdentityError("mismatch")).code, "AUTHORIZATION");
  assert.equal(classifySyncFailure(new BolHttpError(403, "offers")).code, "AUTHORIZATION");
  assert.equal(classifySyncFailure(new BolHttpError(503, "offers")).code, "UPSTREAM_UNAVAILABLE");
  assert.equal(classifySyncFailure(new BolHttpError(400, "offers")).code, "INVALID_RESPONSE");
  assert.equal(classifySyncFailure(Error("429 with secret text")).code, "INTERNAL");
  assert.equal(isGlobalReadFailure(new BolHttpError(429, "catalog")), true);
  assert.equal(isGlobalReadFailure(new BolHttpError(404, "catalog")), false);
});
