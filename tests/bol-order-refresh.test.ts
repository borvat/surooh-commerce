import { describe, expect, test } from "bun:test";
import { buildBolMcpRequest } from "../src/lib/bol-mcp";
import { pullBolMcpReadonly } from "../src/lib/bol-mcp.server";
import { openRetailerLines } from "../src/lib/bol-order-items";

const line = {
  orderItemId: "item",
  quantity: 2,
  ean: "123",
  fulfilmentMethod: "FBR",
  quantityShipped: 0,
  quantityCancelled: 0,
};
const row = { orderId: "example", orderPlacedDateTime: "2026-01-02T03:04:05Z", orderItems: [line] };
const priced = {
  ...line,
  product: { ean: "123", title: "Test" },
  unitPrice: 3.35,
  totalPrice: 6.7,
};

function transport(
  list: (status: string, page: number) => Response,
  detail?: (id: string) => Response,
) {
  const calls: string[] = [];
  const details: string[] = [];
  const methods = new Set<string>();
  const fetcher = (async (input, init) => {
    const u = new URL(String(input));
    methods.add(init?.method ?? "GET");
    if (u.pathname === "/retailer/orders") {
      const status = u.searchParams.get("status")!;
      calls.push(status);
      if (u.searchParams.get("fulfilment-method") !== "ALL" || status === "CANCELLED")
        return new Response("Unsupported filter", { status: 400 });
      return list(status, Number(u.searchParams.get("page")));
    }
    if (u.pathname.startsWith("/retailer/orders/")) {
      const id = u.pathname.split("/").pop()!;
      details.push(id);
      return detail?.(id) ?? new Response("Unexpected detail", { status: 400 });
    }
    return Response.json({
      retailerId: "test",
      shipments: [],
      returns: [],
      inventory: [],
      invoiceListItems: [],
    });
  }) as typeof fetch;
  return { calls, methods, details, fetcher };
}

describe("Retailer API v10 orders", () => {
  test("rejects unsupported status before transport", () => {
    expect(() => buildBolMcpRequest("list_orders", { status: "CANCELLED" })).toThrow();
  });

  test("only supported filters, both fulfilments, restores missing prices even for a known total", async () => {
    const t = transport(
      (status) => Response.json({ orders: status === "SHIPPED" ? [] : [row] }),
      (id) =>
        Response.json({
          orderId: id,
          orderItems: [priced],
          billingDetails: { email: "private@example.test" },
        }),
    );
    const p = await pullBolMcpReadonly("test", t.fetcher, new Map([["example", 670]]), {
      full: false,
      knownOrderItems: new Map([["example", [line]]]),
    });
    expect(t.calls).toEqual(["OPEN", "SHIPPED", "ALL"]);
    expect([...t.methods]).toEqual(["GET"]);
    expect(t.details).toEqual(["example"]);
    expect(p.errors).toEqual([]);
    expect(p.ordersComplete).toBe(true);
    expect(p.records).toHaveLength(1);
    expect(p.records[0]).toMatchObject({
      status: "OPEN",
      amountCents: 670,
      raw: { orderItems: [{ unitPrice: 3.35 }] },
    });
    expect(JSON.stringify(p.records)).not.toContain("private@example.test");
  });

  test("a failed page does not discard other orders or report a complete read", async () => {
    const t = transport((status) =>
      status === "ALL"
        ? new Response("private response", { status: 400 })
        : Response.json({ orders: status === "OPEN" ? [{ ...row, orderItems: [priced] }] : [] }),
    );
    const p = await pullBolMcpReadonly("test", t.fetcher, new Map(), { full: false });
    expect(p.records).toHaveLength(1);
    expect(p.ordersComplete).toBe(false);
    expect(p.errors.join(" ")).toContain("400");
    expect(p.errors.join(" ")).not.toContain("private response");
  });
});

describe("order reconciliation", () => {
  test("combines split listings, preserves line amounts and respects current quantities", async () => {
    const shipped = { ...line, orderItemId: "shipped", quantityShipped: 2 };
    const open = { ...line, quantityCancelled: 1 };
    const lost = { ...row, orderId: "cancelled", orderItems: [{ ...line, quantityCancelled: 2 }] };
    const t = transport((status) =>
      Response.json({
        orders:
          status === "ALL"
            ? [lost, { ...row, orderItems: [open, shipped] }]
            : [{ ...row, orderItems: [status === "OPEN" ? open : shipped] }],
      }),
    );
    const p = await pullBolMcpReadonly(
      "test",
      t.fetcher,
      new Map([
        ["example", 1340],
        ["cancelled", 670],
      ]),
      {
        full: false,
        knownOrderItems: new Map([
          ["example", [priced, { ...priced, orderItemId: "shipped" }]],
          ["cancelled", [priced]],
        ]),
      },
    );
    expect(p.ordersComplete).toBe(true);
    expect(p.records).toHaveLength(2);
    expect(p.records.find((r) => r.externalId === "example")).toMatchObject({
      status: "OPEN",
      amountCents: 1005,
      raw: {
        orderItems: [{ quantityCancelled: 1, product: { title: "Test" } }, { quantityShipped: 2 }],
      },
    });
    expect(p.records.find((r) => r.externalId === "cancelled")).toMatchObject({
      status: "CANCELLED",
      amountCents: 0,
    });
    expect(t.details).toEqual([]);
  });

  test("a previously open order needs matching detail before closure", async () => {
    const t = transport(
      () => Response.json({ orders: [] }),
      (id) =>
        Response.json({
          orderId: id === "bad" ? "unrelated" : id,
          orderItems: [{ ...priced, quantityShipped: 2 }],
        }),
    );
    const p = await pullBolMcpReadonly("test", t.fetcher, new Map(), {
      full: false,
      knownOpenIds: new Set(["bad", "good"]),
      knownDates: new Map([["good", row.orderPlacedDateTime]]),
    });
    expect(p.ordersComplete).toBe(false);
    expect(p.records).toHaveLength(1);
    expect(p.records[0]).toMatchObject({ externalId: "good", status: "SHIPPED", amountCents: 670 });
  });

  test("an incomplete open listing never closes an old order based on absence", async () => {
    const t = transport((status) => Response.json(status === "OPEN" ? {} : { orders: [] }));
    const p = await pullBolMcpReadonly("test", t.fetcher, new Map(), {
      full: false,
      knownOpenIds: new Set(["old"]),
    });
    expect(p.ordersComplete).toBe(false);
    expect(p.records).toEqual([]);
    expect(t.details).toEqual([]);
  });

  test("repeated page terminates without duplicates and signals a partial read", async () => {
    const orders = Array.from({ length: 50 }, (_, i) => ({
      ...row,
      orderId: String(i),
      orderItems: [priced],
    }));
    const t = transport((status) => Response.json({ orders: status === "OPEN" ? orders : [] }));
    const p = await pullBolMcpReadonly("test", t.fetcher, new Map(), { full: false });
    expect(t.calls).toEqual(["OPEN", "OPEN", "SHIPPED", "ALL"]);
    expect(p.ordersComplete).toBe(false);
    expect(p.records).toHaveLength(50);
    expect(t.details).toHaveLength(0);
  });

  test("only the unshipped seller quantity reaches the order/EAN review entry", () => {
    expect(
      openRetailerLines([
        { ...line, quantityCancelled: 1 },
        { ...line, orderItemId: "other", quantityShipped: 1 },
        { ...line, orderItemId: "sent", quantityShipped: 2 },
        { ...line, orderItemId: "void", quantityCancelled: 2 },
        { ...line, orderItemId: "market", fulfilmentMethod: "FBB" },
        { ...line, orderItemId: "platform", fulfilment: { method: "LVB" } },
      ]),
    ).toEqual([{ ean: "123", quantity: 2 }]);
  });
});

test("invalid line quantities cannot create sales or hide valid orders on the page", async () => {
  const t = transport((status) =>
    Response.json({
      orders:
        status === "OPEN"
          ? [
              { ...row, orderId: "partial", orderItems: [{ ...priced, quantityCancelled: 3 }] },
              { ...row, orderItems: [priced] },
            ]
          : [],
    }),
  );
  const p = await pullBolMcpReadonly("test", t.fetcher, new Map(), { full: false });
  expect(p.ordersComplete).toBe(false);
  expect(p.records.map((r) => r.externalId)).toEqual(["example"]);
});
