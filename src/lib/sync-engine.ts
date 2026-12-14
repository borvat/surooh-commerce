// Shared engine contracts and a dependency-injected single-step runner.
// No network, database credentials or timers are owned by this module.
export type SyncState =
  | "queued"
  | "running"
  | "retry_wait"
  | "awaiting_confirmation"
  | "succeeded"
  | "partial"
  | "failed"
  | "cancelled";
export type SyncPhase = "snapshot" | "catalog";
export type SyncErrorCode =
  | "RATE_LIMIT"
  | "UPSTREAM_UNAVAILABLE"
  | "NETWORK"
  | "AUTHORIZATION"
  | "INVALID_RESPONSE"
  | "INTERNAL";
export type SyncFailure = { code: SyncErrorCode; retryAfterSeconds: number };
export type SyncClaim =
  | { claimed: false; state: SyncState }
  | {
      claimed: true;
      state: "running";
      phase: SyncPhase;
      lease: string;
      version: string;
      retailer: string;
      snapshotAt: string | null;
      cursor: string | null;
      force: boolean;
    };
export type ClaimedStep = Extract<SyncClaim, { claimed: true }>;
export type SyncStepResult = { state: SyncState; progressed: boolean };

export const activeSyncStates = [
  "queued",
  "running",
  "retry_wait",
  "awaiting_confirmation",
] as const;
export function isActiveSync(state: string) {
  return activeSyncStates.some((s) => s === state);
}

// Error shape is emitted by the trusted Bol adapter, not a caller payload.
// Never log or persist raw error messages, upstream bodies, tokens or cursors.
export function classifySyncFailure(error: unknown): SyncFailure {
  const e = error as { name?: string; status?: number; retryAfterSeconds?: number } | null;
  const retryAfterSeconds =
    typeof e?.retryAfterSeconds === "number" && Number.isFinite(e.retryAfterSeconds)
      ? Math.min(2_147_483_647, Math.max(0, Math.ceil(e.retryAfterSeconds)))
      : 0;
  let code: SyncErrorCode = "INTERNAL";
  if (e?.name === "BolNetworkError") code = "NETWORK";
  else if (e?.name === "BolIdentityError") code = "AUTHORIZATION";
  else if (e?.name === "BolHttpError") {
    if (e.status === 429) code = "RATE_LIMIT";
    else if ([500, 502, 503, 504].includes(e.status ?? 0)) code = "UPSTREAM_UNAVAILABLE";
    else if ([401, 403].includes(e.status ?? 0)) code = "AUTHORIZATION";
    else code = "INVALID_RESPONSE";
  }
  return { code, retryAfterSeconds };
}
export function isGlobalReadFailure(error: unknown) {
  return ["RATE_LIMIT", "UPSTREAM_UNAVAILABLE", "NETWORK", "AUTHORIZATION"].includes(
    classifySyncFailure(error).code,
  );
}

export async function runSyncStep<S, C>(deps: {
  claim: () => Promise<SyncClaim>;
  readSnapshot: (claim: ClaimedStep) => Promise<S>;
  commitSnapshot: (claim: ClaimedStep, snapshot: S) => Promise<SyncState>;
  readCatalog: (claim: ClaimedStep) => Promise<C>;
  commitCatalog: (claim: ClaimedStep, batch: C) => Promise<SyncState>;
  fail: (claim: ClaimedStep, failure: SyncFailure) => Promise<SyncState>;
}): Promise<SyncStepResult> {
  const claim = await deps.claim();
  if (!claim.claimed) return { state: claim.state, progressed: false };
  try {
    const state =
      claim.phase === "snapshot"
        ? await deps.commitSnapshot(claim, await deps.readSnapshot(claim))
        : await deps.commitCatalog(claim, await deps.readCatalog(claim));
    return { state, progressed: true };
  } catch (error) {
    // A failed commit may actually have succeeded remotely (lost response).
    // The fenced failure RPC will refuse to overwrite any newer/terminal state.
    const state = await deps.fail(claim, classifySyncFailure(error));
    return { state, progressed: true };
  }
}
