// Server-only internal bol MCP client. The MCP lives inside this project
// (src/lib/bol-mcp.ts registry + this executor): no external repository,
// branch, or hosted gateway. Read-only during the build phase — every call
// passes buildBolMcpRequest, which refuses write/unknown tools before any
// network traffic. Credentials are the channel's own encrypted bol login,
// decrypted server-side exactly like the rest of the platform.
import { buildBolMcpRequest } from "./bol-mcp";
import {
  bolOrderAmountCents,
  groupOrderPages,
  mergeOrderItems,
  orderState,
  type BolOrderItem,
  type ListedOrder,
  type OrderListStatus,
} from "./bol-order-items";

const API = "https://api.bol.com";
const V10_JSON = "application/vnd.retailer.v10+json";

export type BolMcpFetch = typeof fetch;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Retry-After header (seconds or HTTP date) -> ms, capped at 30s. */
export function retryAfterMs(header: string | null, attempt: number): number {
  const cap = 30_000;
  if (header) {
    const secs = Number(header);
    if (Number.isFinite(secs)) return Math.min(cap, Math.max(0, secs * 1000));
    const at = Date.parse(header);
    if (!Number.isNaN(at)) return Math.min(cap, Math.max(0, at - Date.now()));
  }
  // Exponential backoff with jitter when bol sends no Retry-After.
  return Math.min(cap, 1000 * 2 ** attempt + Math.random() * 500);
}

// Global bol rate gate: at most 2 calls in flight and >=200ms between
// call starts, across every source and the offer/photo phase. Parallel
// sources + 4 order details + 5 offers x3 calls burst past bol's limit
// and earned HTTP 429 live (Sam 2026-12-20); the gate is the fix, not
// hoping each caller stays polite.
let bolInFlight = 0;
let bolLastStart = 0;
const bolWaiters: (() => void)[] = [];
async function bolGate<T>(run: () => Promise<T>): Promise<T> {
  while (bolInFlight >= 2) await new Promise<void>((r) => bolWaiters.push(r));
  bolInFlight++;
  try {
    const wait = bolLastStart + 200 - Date.now();
    if (wait > 0) await sleep(wait);
    bolLastStart = Date.now();
    return await run();
  } finally {
    bolInFlight--;
    bolWaiters.shift()?.();
  }
}

/** Call one internal bol MCP read tool. Write tools throw before fetch.
 *  HTTP 429/5xx retry with Retry-After / exponential backoff (3 tries). */
export async function callBolMcpTool<T = unknown>(
  token: string,
  tool: string,
  args: Record<string, unknown> = {},
  fetchFn: BolMcpFetch = fetch,
): Promise<T> {
  const req = buildBolMcpRequest(tool, args);
  for (let attempt = 0; ; attempt++) {
    const res = await bolGate(() =>
      fetchFn(`${API}${req.path}`, {
        method: req.method,
        // A hung bol request must never wedge the whole 1-minute sync.
        signal: AbortSignal.timeout(20_000),
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: V10_JSON,
          ...(req.body !== undefined ? { "Content-Type": V10_JSON } : {}),
          ...(req.headers ?? {}),
        },
        ...(req.body !== undefined ? { body: JSON.stringify(req.body) } : {}),
      }),
    );
    const text = await res.text();
    if (res.ok) {
      if (!text) return null as T;
      try {
        return JSON.parse(text) as T;
      } catch {
        return text as T; // CSV/text tools (exports, labels, pick lists)
      }
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= 2)
      throw new Error(`bol MCP ${tool} failed [${res.status}]: ${text.slice(0, 300)}`);
    await sleep(retryAfterMs(res.headers?.get?.("retry-after") ?? null, attempt));
  }
}

export type BolMcpRecord = {
  kind: "order" | "shipment" | "return" | "invoice";
  externalId: string;
  status: string | null;
  amountCents: number | null;
  occurredAt: string | null;
  raw: Record<string, unknown>;
};

export type BolMcpPull = {
  ordersComplete: boolean;
  retailer: Record<string, unknown> | null;
  records: BolMcpRecord[];
  inventory: Record<string, unknown>[];
  errors: string[];
};

const cents = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) : null;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

// Never turn a truncated or malformed response into an apparent sale or cancellation.
function validOrder(order: ListedOrder) {
  return (
    !!order?.orderId &&
    Array.isArray(order.orderItems) &&
    order.orderItems.length > 0 &&
    order.orderItems.every((item) => {
      const { quantity, quantityShipped = 0, quantityCancelled = 0 } = item ?? {};
      return (
        typeof quantity === "number" &&
        Number.isSafeInteger(quantity) &&
        quantity > 0 &&
        Number.isSafeInteger(quantityShipped) &&
        quantityShipped >= 0 &&
        Number.isSafeInteger(quantityCancelled) &&
        quantityCancelled >= 0 &&
        quantityShipped + quantityCancelled <= quantity
      );
    })
  );
}

/**
 * Pull everything home reads, directly through the internal MCP read tools:
 * retailer identity, orders (list + detail for value/best-sellers),
 * shipments/labels, returns, invoices (last 31 days — bol requires a
 * period, a bare page param returned nothing), LVB inventory.
 * Each source is independent; a failing tool is reported, never fatal,
 * and nothing is ever written back to bol.
 */
export async function pullBolMcpReadonly(
  token: string,
  fetchFn: BolMcpFetch = fetch,
  knownOrderAmounts: Map<string, number> = new Map(),
  opts: {
    full?: boolean;
    /** Stored detail orderItems per order id. Without these, a sync
     * that skips detail (amount already known) upserted the LIST
     * payload over the stored DETAIL raw, erasing unitPrice/title —
     * best-sellers lost their values and ranks scrambled every run. */
    knownOrderItems?: Map<string, unknown[]>;
    knownOpenIds?: Set<string>;
    knownDates?: Map<string, string>;
  } = {},
): Promise<BolMcpPull> {
  // Auto runs every minute: heavy/rare sources rotate instead of all
  // firing every run (that burst is what earned 429 + a 6-minute run).
  // Manual/connect runs pull everything.
  const minute = new Date().getMinutes();
  const full = opts.full ?? true;
  const want = {
    shipments: full || minute % 2 === 0,
    returns: full || minute % 2 === 1,
    invoices: full || minute % 15 === 0,
    inventory: full || minute % 15 === 7,
  };
  const records: BolMcpRecord[] = [];
  const inventory: Record<string, unknown>[] = [];
  const errors: string[] = [];
  let retailer: Record<string, unknown> | null = null;
  let ordersComplete = false;
  // Avoid exposing upstream payloads (including customer data) in run logs.
  const orderError = (source: string, error: unknown) => {
    const status = error instanceof Error ? error.message.match(/\[\d{3}\]/)?.[0] : null;
    errors.push("orders " + source + ": " + (status ?? "incomplete response"));
  };
  const call = <T>(tool: string, args?: Record<string, unknown>) =>
    callBolMcpTool<T>(token, tool, args, fetchFn);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = (v: any, key: string): any[] => (Array.isArray(v?.[key]) ? v[key] : []);

  const sources: [string, () => Promise<void>][] = [
    [
      "retailer",
      async () => {
        retailer = await call<Record<string, unknown>>("get_retailer_information");
      },
    ],
    [
      "orders",
      async () => {
        const startErrors = errors.length;
        const listed: { order: ListedOrder; status: OrderListStatus }[] = [];
        const open = new Set<string>();
        let openComplete = false;
        // CANCELLED is not a v10 listing status. Read cancellations on
        // ALL and inspect line quantities, including mixed-status orders.
        for (const status of ["OPEN", "SHIPPED", "ALL"] as const) {
          try {
            const visited = new Set<string>();
            for (let page = 1; ; page++) {
              if (page > 200) throw new Error("Page limit reached");
              const result = await call<{ orders?: ListedOrder[] }>("list_orders", {
                page,
                status,
                fulfilmentMethod: "ALL",
              });
              if (!Array.isArray(result?.orders)) throw new Error("Missing orders array");
              const orders = result.orders;
              const signature = JSON.stringify(orders.map((o) => o?.orderId));
              if (visited.has(signature)) throw new Error("Repeated page");
              visited.add(signature);
              for (const order of orders) {
                if (!validOrder(order)) {
                  orderError(status, new Error("Incomplete order"));
                  continue;
                }
                listed.push({ order, status });
                if (status === "OPEN") open.add(String(order.orderId));
              }
              if (orders.length < 50) break;
            }
            if (status === "OPEN") openComplete = errors.length === startErrors;
          } catch (error) {
            orderError(status, error);
            if (errors.at(-1)?.includes("[429]")) break;
          }
        }
        const unique = groupOrderPages(listed);
        const seen = new Set(unique.map((o) => o.orderId));
        // An order can age out of the list. Only a fresh detail may
        // close it. Absence, timeouts and failed pages never cancel it.
        const missing = openComplete
          ? [...(opts.knownOpenIds ?? [])].filter((id) => !seen.has(id))
          : [];
        const known = (id: string) => (opts.knownOrderItems?.get(id) ?? []) as BolOrderItem[];
        // A stored order total is not evidence that the unit amounts
        // survived an earlier list-only refresh. Repair those lines too.
        const need = unique.filter(
          (o) =>
            bolOrderAmountCents(mergeOrderItems(known(o.orderId), o.orderItems ?? [], false)) ==
            null,
        );
        const detailIds = [
          ...missing.slice(0, 10),
          ...need.map((o) => o.orderId),
          ...missing.slice(10),
        ].slice(0, 50);
        if (missing.length + need.length > detailIds.length)
          errors.push(
            "orders: " +
              (missing.length + need.length - detailIds.length) +
              " تفاصيل بانتظار الدفعة التالية",
          );
        const detailed = new Map<string, ListedOrder>();
        for (let i = 0; i < detailIds.length; i += 2) {
          if (errors.slice(startErrors).some((e) => e.includes("[429]"))) break;
          await Promise.all(
            detailIds.slice(i, i + 2).map(async (id) => {
              try {
                const order = await call<ListedOrder>("get_order", { orderId: id });
                if (!validOrder(order) || String(order.orderId) !== id)
                  throw new Error("Invalid order detail");
                detailed.set(id, order);
                if (!seen.has(id)) unique.push(order);
              } catch (e) {
                orderError("get_order", e);
              }
            }),
          );
        }
        for (const o of unique) {
          const id = String(o.orderId);
          const detail = detailed.get(id);
          // Fresh detail wins. Keep historical unit prices/title only for
          // matching lines; cancelled and shipped quantities stay current.
          let items = mergeOrderItems(known(id), o.orderItems ?? [], true);
          if (detail) items = mergeOrderItems(items, detail.orderItems ?? [], false);
          if (!items.length) {
            errors.push("orders: missing line details");
            continue;
          }
          if (!openComplete && opts.knownOpenIds?.has(id) && !detail && !open.has(id)) continue;
          // Store only fields used by the order and home views, never
          // persist the shipping or billing contacts from a detail.
          const at =
            detail?.orderPlacedDateTime ??
            detail?.dateTimeOrderPlaced ??
            o.orderPlacedDateTime ??
            o.dateTimeOrderPlaced ??
            opts.knownDates?.get(id);
          if (!at || !Number.isFinite(Date.parse(at))) {
            errors.push("orders: missing order date");
            continue;
          }
          const raw = { orderId: id, orderPlacedDateTime: at, orderItems: items };
          const amount = bolOrderAmountCents(items);
          if (amount == null && !errors.some((e) => e.startsWith("orders: ")))
            errors.push("orders: مبالغ بعض البنود غير مثبتة");
          const status = orderState(items);
          records.push({
            kind: "order",
            externalId: id,
            status,
            amountCents:
              amount ??
              (items.some((i) => i.quantityCancelled) ? null : (knownOrderAmounts.get(id) ?? null)),
            occurredAt: raw.orderPlacedDateTime,
            raw,
          });
        }
        ordersComplete = errors.length === startErrors;
      },
    ],
    [
      "shipments",
      async () => {
        for (let page = 1; page <= (full ? 10 : 3); page++) {
          const j = await call("list_shipments", { page });
          const list = rows(j, "shipments");
          for (const s of list) {
            const id = s.shipmentId ?? s.id;
            if (id == null) continue;
            records.push({
              kind: "shipment",
              externalId: String(id),
              status: s.transport?.trackAndTrace ?? s.shipmentReference ?? null,
              amountCents: null,
              occurredAt: s.shipmentDateTime ?? null,
              raw: s,
            });
          }
          if (list.length < 50) break;
        }
      },
    ],
    [
      "returns",
      async () => {
        for (let page = 1; page <= (full ? 10 : 3); page++) {
          const j = await call("list_returns", { page });
          const list = rows(j, "returns");
          for (const r of list) {
            const id = r.returnId ?? r.id;
            if (id == null) continue;
            records.push({
              kind: "return",
              externalId: String(id),
              status: r.handledResult ?? (r.handled ? "handled" : "open"),
              amountCents: null,
              occurredAt: r.registrationDateTime ?? null,
              raw: r,
            });
          }
          if (list.length < 50) break;
        }
      },
    ],
    [
      "invoices",
      async () => {
        // bol caps one call at 31 days and issues retailer invoices at
        // month end, so walk 6 windows back (~6 months) — a single
        // 30-day window can legitimately hold none and looked like zero.
        const seen = new Set<string>();
        for (let w = 0; w < (full ? 6 : 1); w++) {
          const end = new Date(Date.now() - w * 31 * 86_400_000);
          const start = new Date(end.getTime() - 30 * 86_400_000);
          const j = await call("list_invoices", {
            periodStartDate: isoDay(start),
            periodEndDate: isoDay(end),
          });
          const list = Array.isArray(j)
            ? j
            : rows(j, "invoiceListItems").length
              ? rows(j, "invoiceListItems")
              : rows(j, "invoices");
          for (const inv of list) {
            const id = inv.invoiceId ?? inv.id;
            if (id == null || seen.has(String(id))) continue;
            seen.add(String(id));
            const payable =
              inv.legalMonetaryTotal?.payableAmount ?? inv.invoiceAmount ?? inv.amount;
            records.push({
              kind: "invoice",
              externalId: String(id),
              status: inv.invoiceType ?? null,
              amountCents: cents(
                typeof payable === "object" && payable !== null ? payable.value : payable,
              ),
              occurredAt: inv.issueDate ?? inv.invoiceDate ?? null,
              raw: inv,
            });
          }
        }
      },
    ],
    [
      "inventory",
      async () => {
        for (let page = 1; page <= (full ? 20 : 5); page++) {
          const j = await call("get_inventory", { page });
          const list = rows(j, "inventory");
          inventory.push(...list);
          if (list.length < 50) break;
        }
      },
    ],
  ];

  // Sequential, orders first: parallel sources burst past bol's rate
  // limit (429 live). Each source still independent — a failure is
  // reported and the rest still pull, records already stored stay.
  for (const [name, run] of sources) {
    if (name in want && !want[name as keyof typeof want]) continue;
    try {
      await run();
    } catch (e) {
      if (name === "orders") orderError("read", e);
      else errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { retailer, records, inventory, errors, ordersComplete };
}
