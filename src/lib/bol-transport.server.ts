// All retailer requests share one gate per server process. The database lease
// separately prevents duplicate scheduled pulls in different processes.
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
let active = 0,
  nextStart = 0,
  blockedUntil = 0;
const waiting: (() => void)[] = [];
export function retryAfterMs(header: string | null, attempt: number) {
  const cap = 30000;
  if (header) {
    const n = Number(header);
    if (Number.isFinite(n)) return Math.min(cap, Math.max(0, n * 1000));
    const date = Date.parse(header);
    if (Number.isFinite(date)) return Math.min(cap, Math.max(0, date - Date.now()));
  }
  return Math.min(cap, 1000 * 2 ** attempt + Math.random() * 500);
}
export type RequestOptions = {
  until?: number | undefined;
  limited?: (() => void) | undefined;
  stop?: (() => boolean) | undefined;
};
function remaining(opts: RequestOptions, delay = 0) {
  if (opts.stop?.()) throw new Error("انتهت دفعة القراءة");
  const time = (opts.until ?? Infinity) - Date.now() - delay;
  if (time <= 0) throw new Error("انتهت مهلة دفعة القراءة");
  return Math.min(time, 20000);
}
async function atGate<T>(run: (timeout: number) => Promise<T>, opts: RequestOptions) {
  while (active >= 2) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    // Recheck the latest cooldown after waking, even for calls that were
    // already in the queue when another call received HTTP 429.
    for (;;) {
      const delay = Math.max(nextStart, blockedUntil) - Date.now();
      if (delay <= 0) break;
      if (delay > 30000) throw new Error("انتهت دفعة القراءة بسبب حد النداءات [429]");
      remaining(opts, delay);
      await pause(delay);
    }
    const timeout = remaining(opts);
    nextStart = Date.now() + 200;
    return await run(timeout);
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export async function retailerRead<T>(
  label: string,
  send: (signal: AbortSignal) => Promise<Response>,
  decode: (response: Response) => Promise<T>,
  opts: RequestOptions = {},
): Promise<T> {
  for (let n = 0; ; n++) {
    const result = await atGate(async (timeout) => {
      const response = await send(AbortSignal.timeout(Math.ceil(timeout)));
      if (response.ok) return { value: await decode(response) } as const;
      const code = response.status;
      const retry = code === 429 || code >= 500;
      const header = response.headers.get("retry-after");
      const delay = retryAfterMs(header, n);
      if (code === 429) {
        // A longer Retry-After must never be shortened into an early retry.
        const exact = header
          ? Number.isFinite(Number(header))
            ? Number(header) * 1000
            : Date.parse(header) - Date.now()
          : NaN;
        blockedUntil = Math.max(
          blockedUntil,
          Date.now() + Math.max(delay, Number.isFinite(exact) ? exact : 0),
        );
        opts.limited?.();
      }
      await response.body?.cancel().catch(() => {});
      if (!retry || n >= 2 || blockedUntil > Date.now() + 30000)
        throw new Error(`bol ${label} failed [${code}]`);
      return { delay } as const;
    }, opts);
    if ("value" in result) return result.value as T;
    remaining(opts, result.delay);
    await pause(result.delay);
  }
}
