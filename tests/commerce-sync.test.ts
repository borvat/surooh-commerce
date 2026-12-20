import { describe, expect, test } from "bun:test";
import {
  groupOrderPages,
  bolOrderAmountCents,
  mergeOrderItems,
  orderState,
  unshipped,
  isFbb,
} from "../src/lib/bol-order-items";
import { buildBolMcpRequest, pickBolPrimaryImageUrl } from "../src/lib/bol-mcp";
import { pullBolMcpReadonly } from "../src/lib/bol-mcp.server";
import { startOfferExport, updateOffer } from "../src/lib/bol.server";
import { syncStatusLabel } from "../src/lib/auto-sync";

describe("read-only synchronisation", () => {
  const price = {
    orderItemId: "1",
    quantity: 2,
    unitPrice: 9.99,
    product: { ean: "111", title: "Cotton" },
  };
  const original = { orderId: "x", orderItems: [price] };
  test("joined and partially cancelled lines retain the correct prices and fulfilment", () => {
    const a = groupOrderPages([
      { order: original, status: "OPEN" },
      {
        order: {
          orderId: "x",
          orderItems: [{ ...price, orderItemId: "2", fulfilment: { method: "FBB" } }],
        },
        status: "SHIPPED",
      },
    ]);
    const lines = a[0]!.orderItems!;
    expect(lines.length).toBe(2);
    expect(orderState(lines)).toBe("OPEN");
    expect(lines.map(unshipped)).toEqual([2, 0]);
    expect(lines.map(isFbb)).toEqual([false, true]);
    const items = mergeOrderItems(lines, [
      { orderItemId: "1", quantityCancelled: 1, product: { ean: "111" } },
    ]);
    expect(items[0]!.product?.title).toBe("Cotton");
    expect(bolOrderAmountCents(items)).toBe(2997);
    expect(orderState(mergeOrderItems(items, [{ orderItemId: "1", quantityCancelled: 2 }]))).toBe(
      "SHIPPED",
    );
    expect(orderState([{ quantity: 1, quantityCancelled: 1 }])).toBe("CANCELLED");
    expect(bolOrderAmountCents([price, { quantity: 3 }])).toBeNull();
  });
  test("a rejected list keeps the successful source and does not manufacture a full refresh", async () => {
    const requested: string[] = [];
    const fake = async (url: string) => {
      const u = new URL(url);
      if (u.pathname === "/retailer/orders") {
        const status = u.searchParams.get("status")!;
        requested.push(status);
        if (status === "OPEN")
          return Response.json({
            orders: [
              {
                orderId: "x",
                orderPlacedDateTime: "2026-03-05T07:00:00Z",
                orderItems: [
                  { orderItemId: "1", quantity: 2, quantityCancelled: 1, product: { ean: "111" } },
                ],
              },
            ],
          });
        if (status === "SHIPPED")
          return new Response("sensitive upstream message", { status: 400 });
        return Response.json({ orders: [] });
      }
      if (u.pathname === "/retailer/orders/x") throw Error("do not refetch known prices");
      return Response.json({});
    };
    const pull = await pullBolMcpReadonly("isolated", fake as never, new Map([["x", 1998]]), {
      knownOrderItems: new Map([["x", [price]]]),
      full: false,
    });
    expect(requested).toEqual(["OPEN", "SHIPPED", "ALL"]);
    expect(pull.records[0]?.amountCents).toBe(999);
    expect(pull.errors.join("")).toContain("[400]");
    expect(pull.errors.join("")).not.toContain("sensitive");
    expect(pull.successful).not.toContain("orders");
    expect(syncStatusLabel({ sync_status: "partial" })).toContain("جزئية");
  });
  test("legacy flags cannot open outbound retailer writes or request new exports", async () => {
    const prev = process.env.BOL_WRITE_ENABLED;
    try {
      process.env.BOL_WRITE_ENABLED = "true";
      await expect(startOfferExport("isolated")).rejects.toThrow("للقراءة فقط");
      await expect(updateOffer("isolated", "example", { stock: 0 })).rejects.toThrow("للقراءة فقط");
    } finally {
      if (prev === undefined) delete process.env.BOL_WRITE_ENABLED;
      else process.env.BOL_WRITE_ENABLED = prev;
    }
    expect(() => buildBolMcpRequest("list_orders", { status: "CANCELLED" })).toThrow();
    expect(
      pickBolPrimaryImageUrl({
        assets: [{ usage: "SECONDARY", variants: [{ url: "secondary" }] }],
      }),
    ).toBeNull();
  });
});

test("stored order totals do not mask missing lines, and a later thin page cannot erase the repaired detail", async () => {
  const entry = {
    orderId: "history",
    orderPlacedDateTime: "2026-03-05T07:00:00Z",
    orderItems: [{ orderItemId: "item", ean: "example", quantity: 2, fulfilmentMethod: "FBR" }],
  };
  let detailedCalls = 0;
  const read = async (raw: string) => {
    const u = new URL(String(raw));
    if (u.pathname === "/retailer/orders")
      return Response.json({ orders: u.searchParams.get("status") === "SHIPPED" ? [] : [entry] });
    if (u.pathname === "/retailer/orders/history") {
      detailedCalls++;
      return Response.json({
        ...entry,
        orderItems: [
          {
            ...entry.orderItems[0],
            product: { ean: "example", title: "Restored" },
            unitPrice: 13.41,
          },
        ],
      });
    }
    if (u.pathname === "/retailer/retailers/current") return Response.json({ retailerId: 1 });
    return Response.json({ returns: [], shipments: [] });
  };
  const headers = new Map([["history", 2682]]);
  const first = await pullBolMcpReadonly("test", read as never, headers, {
    full: false,
    knownOrderItems: new Map([["history", entry.orderItems]]),
    now: new Date("2026-03-05T12:04Z"),
  });
  expect(first.errors).toEqual([]);
  expect(detailedCalls).toBe(1);
  const items = first.records[0]!.raw["orderItems"] as unknown[];
  const second = await pullBolMcpReadonly("test", read as never, headers, {
    full: false,
    knownOrderItems: new Map([["history", items]]),
    now: new Date("2026-03-05T12:05Z"),
  });
  expect(detailedCalls).toBe(1);
  expect(second.records[0]?.amountCents).toBe(2682);
  expect(second.records[0]?.raw["orderItems"]).toMatchObject([
    { unitPrice: 13.41, product: { title: "Restored" } },
  ]);
  const merged = mergeOrderItems(items as never, [
    { orderItemId: "item", unitPrice: null as never, product: { title: null as never } },
  ]);
  expect(merged[0]?.product?.title).toBe("Restored");
  expect(merged[0]?.unitPrice).toBe(13.41);
});
