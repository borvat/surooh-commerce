// Public v10 reference and invoice demo describe distinct envelopes.
export type SourceRow = Record<string, unknown>;
export function objectRow(v: unknown): SourceRow {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new Error("Unrecognized retailer record");
  return v as SourceRow;
}
export function sourceArray(v: unknown, key: string): SourceRow[] {
  const list = objectRow(v)[key];
  if (!Array.isArray(list)) throw new Error("Missing " + key + " array");
  return list.map(objectRow);
}
export function sourceId(value: unknown) {
  if ((typeof value !== "string" && typeof value !== "number") || !String(value).trim())
    throw new Error("Missing retailer identifier");
  return String(value);
}
export function sourceDate(value: unknown) {
  if (value == null || value === "") return null;
  const epoch =
    typeof value === "number" || (typeof value === "string" && /^\d{10,13}$/.test(value))
      ? Number(value)
      : null;
  const date =
    epoch == null
      ? new Date(String(value))
      : new Date(Math.abs(epoch) < 1e11 ? epoch * 1000 : epoch);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid retailer timestamp");
  return date.toISOString();
}
export function invoiceWindows(now: Date, number = 6) {
  const endDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam" }).format(now);
  const base = Date.parse(endDay + "T00:00:00Z");
  const day = (offset: number) => new Date(base - offset * 86400000).toISOString().slice(0, 10);
  return Array.from({ length: number }, (_, n) => ({
    periodStartDate: day(n * 31 + 30),
    periodEndDate: day(n * 31),
  }));
}
export function invoiceRows(v: unknown) {
  if (typeof v === "string") {
    try {
      const json = v.trim().startsWith("{")
        ? v
        : new TextDecoder().decode(Uint8Array.from(atob(v), (c) => c.charCodeAt(0)));
      v = JSON.parse(json);
    } catch {
      throw new Error("Unknown invoice payload");
    }
  }
  if (Array.isArray(v)) return v.map(objectRow);
  const page = objectRow(v);
  return sourceArray(page, "invoiceListItems" in page ? "invoiceListItems" : "invoices");
}
export function normalizeInvoice(inv: SourceRow) {
  const legal = inv["legalMonetaryTotal"] != null ? objectRow(inv["legalMonetaryTotal"]) : null;
  const value = legal?.["payableAmount"] ?? inv["invoiceAmount"] ?? inv["amount"];
  const part = typeof value === "object" && value !== null ? objectRow(value) : null;
  const amount = part ? (part["amount"] ?? part["value"]) : value;
  if (part && String(part["currencyID"] ?? part["currency"] ?? "EUR").toUpperCase() !== "EUR")
    throw new Error("Unsupported invoice currency");
  if (
    amount != null &&
    ((typeof amount !== "number" && typeof amount !== "string") ||
      !String(amount).trim() ||
      !Number.isFinite(Number(amount)))
  )
    throw new Error("Unknown invoice amount");
  return {
    kind: "invoice" as const,
    externalId: sourceId(inv["invoiceId"] ?? inv["id"]),
    status: inv["invoiceType"] != null ? String(inv["invoiceType"]) : null,
    amountCents: amount != null ? Math.round(Number(amount) * 100) : null,
    occurredAt: sourceDate(inv["issueDate"] ?? inv["invoiceDate"]),
    raw: inv,
  };
}
export const asText = (v: unknown) => (typeof v === "string" && v.length ? v : null);
export function deliveredEvent(code?: string) {
  return [
    "DELIVERED",
    "DELIVERED_AT_CUSTOMER",
    "DELIVERED_AT_NEIGHBOURS",
    "PICKED_UP_AT_PICK_UP_POINT",
  ].includes(code ?? "");
}
export function normalizeShipment(s: SourceRow, previous?: SourceRow) {
  const latest = s["transport"] ? objectRow(s["transport"]) : {};
  const stored = previous?.["transport"] ? objectRow(previous["transport"]) : {};
  const same =
    latest["transportId"] == null ||
    String(latest["transportId"]) === String(stored["transportId"]);
  const transport = same ? { ...stored, ...latest } : latest;
  // Shipment detail includes customer addresses. Keep only the fields used for
  // fulfillment, and merge reduced list rows by stable item id, never index.
  const source = { ...previous, ...s };
  const saved = new Map(
    same && Array.isArray(previous?.["shipmentItems"])
      ? sourceArray(previous, "shipmentItems")
          .filter((r) => r["orderItemId"] != null)
          .map((r) => [String(r["orderItemId"]), r] as const)
      : [],
  );
  const items = Array.isArray(source["shipmentItems"])
    ? sourceArray(source, "shipmentItems").map((r) => ({
        ...saved.get(String(r["orderItemId"])),
        ...r,
      }))
    : [];
  // List payloads can omit transport. Only a different shipment carrier
  // record supersedes the saved label and the previous delivery scan.
  return {
    kind: "shipment" as const,
    externalId: sourceId(s["shipmentId"] ?? s["id"]),
    status: asText(transport["trackAndTrace"] ?? s["shipmentReference"]),
    amountCents: null,
    occurredAt: sourceDate(s["shipmentDateTime"]),
    raw: {
      shipmentId: source["shipmentId"] ?? source["id"],
      shipmentReference: source["shipmentReference"],
      shipmentDateTime: source["shipmentDateTime"],
      status: source["status"],
      orderId: source["orderId"],
      order: source["order"],
      shipmentItems: items,
      transport,
      _detailAt: s["_detailAt"] ?? (same ? previous?.["_detailAt"] : null),
    },
  };
}
export function normalizeReturn(r: SourceRow) {
  const items = Array.isArray(r["returnItems"]) ? sourceArray(r, "returnItems") : [];
  const done = items.length ? items.every((i) => i["handled"] === true) : r["handled"] === true;
  return {
    kind: "return" as const,
    externalId: sourceId(r["returnId"] ?? r["id"]),
    status: asText(r["handledResult"]) ?? (done ? "handled" : "open"),
    amountCents: null,
    occurredAt: sourceDate(r["registrationDateTime"]),
    raw: {
      returnId: r["returnId"] ?? r["id"],
      orderId: r["orderId"],
      registrationDateTime: r["registrationDateTime"],
      fulfilmentMethod: r["fulfilmentMethod"],
      returnItems: items.map((item) => {
        const out = { ...item };
        delete out["customerDetails"];
        if (out["returnReason"] && typeof out["returnReason"] === "object") {
          const reason = { ...objectRow(out["returnReason"]) };
          delete reason["customerComments"];
          out["returnReason"] = reason;
        }
        return out;
      }),
    },
  };
}
export async function collectSourcePages(
  key: string,
  getPage: (page: number) => Promise<unknown>,
  identity: (row: SourceRow) => string,
) {
  const result = new Map<string, SourceRow>();
  for (let page = 1; ; page++) {
    const list = sourceArray(await getPage(page), key);
    const mark = result.size;
    for (const entry of list) result.set(identity(entry), entry);
    if (list.length < 50) break;
    if (result.size === mark) throw new Error("Repeated retailer page");
  }
  return [...result.values()];
}

export type FeeQuote = { offer: string; ean: string; unitPrice: number; condition: string };
export function normalizedFees(requests: FeeQuote[], result: unknown) {
  const amounts = new Map<string, number>();
  const key = (ean: string, condition: string, price: number) =>
    [ean, condition, Math.round(price * 100)].join("|");
  for (const row of sourceArray(result, "commissions")) {
    const charge = row["totalCost"],
      price = row["unitPrice"];
    if (
      typeof charge !== "number" ||
      typeof price !== "number" ||
      charge < 0 ||
      !Number.isFinite(charge)
    )
      continue;
    amounts.set(
      key(sourceId(row["ean"]), String(row["condition"] ?? "NEW"), price),
      Math.round(charge * 100),
    );
  }
  return requests.flatMap((r) => {
    const cents = amounts.get(key(r.ean, r.condition, r.unitPrice));
    return cents == null
      ? []
      : [{ offer: r.offer, ean: r.ean, cents, price: Math.round(r.unitPrice * 100) }];
  });
}
