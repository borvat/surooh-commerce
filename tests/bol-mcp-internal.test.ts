import { describe, expect, test } from "bun:test";
import {
  BOL_MCP_READONLY_TOOLS,
  BOL_MCP_TOOLS,
  BOL_MCP_WRITE_TOOLS,
  assertBolMcpReadOnly,
  buildBolMcpRequest,
} from "../src/lib/bol-mcp";
import { callBolMcpTool, pullBolMcpReadonly } from "../src/lib/bol-mcp.server";

describe("internal bol MCP registry (inside surooh-commerce)", () => {
  test("76 tools: 53 read allowed, 23 write blocked", () => {
    expect(BOL_MCP_TOOLS.length).toBe(76);
    expect(BOL_MCP_READONLY_TOOLS.size).toBe(53);
    expect(BOL_MCP_WRITE_TOOLS.size).toBe(23);
    for (const t of BOL_MCP_TOOLS) expect(BOL_MCP_READONLY_TOOLS.has(t.name)).toBe(t.readOnly);
  });

  test("every write tool and unknown tool is refused before network", async () => {
    let fetched = 0;
    const fakeFetch = (async () => {
      fetched++;
      return new Response("{}");
    }) as typeof fetch;
    for (const tool of [...BOL_MCP_WRITE_TOOLS, "drop_everything"]) {
      expect(() => assertBolMcpReadOnly(tool)).toThrow();
      await expect(callBolMcpTool("tok", tool, {}, fakeFetch)).rejects.toThrow();
    }
    expect(fetched).toBe(0);
  });

  test("read tools map to Retailer API v10 paths", () => {
    expect(buildBolMcpRequest("list_orders", { page: 2, status: "OPEN" })).toEqual({
      method: "GET",
      path: "/retailer/orders?page=2&status=OPEN",
      headers: {},
    });
    expect(buildBolMcpRequest("get_order", { orderId: "123" }).path).toBe("/retailer/orders/123");
    expect(buildBolMcpRequest("get_retailer_information").path).toBe("/retailer/retailers/current");
    expect(
      buildBolMcpRequest("list_invoices", {
        periodStartDate: "2026-11-20",
        periodEndDate: "2026-12-20",
      }).path,
    ).toBe("/retailer/invoices?period-start-date=2026-11-20&period-end-date=2026-12-20");
    expect(buildBolMcpRequest("get_bulk_commissions", { products: [] }).method).toBe("POST");
    expect(() => buildBolMcpRequest("get_offer", {})).toThrow();
  });
});

describe("MCP read-only pull feeds home (orders value, best-sellers, invoices)", () => {
  test("list+detail orders, shipments, returns, invoices, inventory", async () => {
    const seen: string[] = [];
    const fakeFetch = (async (url: string) => {
      const u = String(url);
      seen.push(u);
      const json = (v: unknown) =>
        new Response(JSON.stringify(v), {
          headers: { "content-type": "application/json" },
        });
      if (u.includes("/retailers/current")) return json({ retailerId: 1, displayName: "IBBO" });
      if (u.includes("/orders?") && u.includes("status=OPEN"))
        return json({
          orders: [
            {
              orderId: "A1",
              orderPlacedDateTime: "2026-12-20T06:00:00+01:00",
              orderItems: [{ quantity: 2, product: { ean: "111" } }],
            },
          ],
        });
      if (u.includes("/orders?")) return json({ orders: [] });
      if (u.endsWith("/orders/A1"))
        return json({
          orderId: "A1",
          orderPlacedDateTime: "2026-12-20T06:00:00+01:00",
          orderItems: [{ quantity: 2, unitPrice: 9.99, product: { ean: "111", title: "Kam" } }],
        });
      if (u.includes("/shipments?"))
        return json({
          shipments: [{ shipmentId: "S1", shipmentDateTime: "2026-12-20T07:00:00+01:00" }],
        });
      if (u.includes("/returns?")) return json({ returns: [{ returnId: "R1", handled: false }] });
      if (u.includes("/invoices?")) {
        expect(u).toContain("period-start-date=");
        return json({
          invoiceListItems: [
            {
              invoiceId: "INV1",
              invoiceType: "INVOICE",
              issueDate: "2026-12-01",
              legalMonetaryTotal: { payableAmount: 123.45 },
            },
          ],
        });
      }
      if (u.includes("/inventory?")) return json({ inventory: [{ ean: "111", regularStock: 5 }] });
      return new Response("{}", { status: 404 });
    }) as typeof fetch;

    const pull = await pullBolMcpReadonly("tok", fakeFetch);
    expect(pull.errors).toEqual([]);
    expect(pull.retailer?.["displayName"]).toBe("IBBO");
    const order = pull.records.find((r) => r.kind === "order");
    expect(order?.amountCents).toBe(1998);
    expect(
      (order?.raw as { orderItems: { product: { title: string } }[] }).orderItems[0]!.product.title,
    ).toBe("Kam");
    expect(pull.records.filter((r) => r.kind === "shipment").length).toBe(1);
    expect(pull.records.filter((r) => r.kind === "return").length).toBe(1);
    const invoice = pull.records.find((r) => r.kind === "invoice");
    expect(invoice?.amountCents).toBe(12345);
    expect(pull.inventory.length).toBe(1);
    // No write endpoint was ever touched.
    expect(seen.some((u) => /cancellation|export|unpublished/.test(u))).toBe(false);
  });
});

describe("bol product photos (get_product_assets)", () => {
  test("assets request is a read-only GET with usage=PRIMARY", () => {
    expect(
      buildBolMcpRequest("get_product_assets", { ean: "8721033127879", usage: "PRIMARY" }),
    ).toEqual({
      method: "GET",
      path: "/retailer/products/8721033127879/assets?usage=PRIMARY",
      headers: {},
    });
  });

  test("pickBolPrimaryImageUrl prefers PRIMARY medium, falls back, null when none", async () => {
    const { pickBolPrimaryImageUrl } = await import("../src/lib/bol-mcp");
    expect(
      pickBolPrimaryImageUrl({
        assets: [
          { usage: "SECONDARY", variants: [{ size: "medium", url: "https://x/sec.jpg" }] },
          {
            usage: "PRIMARY",
            variants: [
              { size: "small", url: "https://x/small.jpg" },
              { size: "medium", url: "https://x/medium.jpg" },
            ],
          },
        ],
      }),
    ).toBe("https://x/medium.jpg");
    expect(pickBolPrimaryImageUrl({ assets: [{ variants: [{ url: "https://x/a.jpg" }] }] })).toBe(
      "https://x/a.jpg",
    );
    expect(pickBolPrimaryImageUrl({ assets: [] })).toBeNull();
    expect(pickBolPrimaryImageUrl(null)).toBeNull();
  });
});

describe("open orders cover FBR + FBB", () => {
  test("list_orders request carries fulfilment-method=ALL", () => {
    expect(
      buildBolMcpRequest("list_orders", { page: 1, status: "OPEN", fulfilmentMethod: "ALL" }).path,
    ).toBe("/retailer/orders?page=1&status=OPEN&fulfilment-method=ALL");
  });
});

describe("bol 429 rate limit respect", () => {
  test("retryAfterMs honours header and caps", async () => {
    const { retryAfterMs } = await import("../src/lib/bol-mcp.server");
    expect(retryAfterMs("2", 0)).toBe(2000);
    expect(retryAfterMs("999", 0)).toBe(30_000);
    expect(retryAfterMs(null, 0)).toBeGreaterThanOrEqual(1000);
  });
  test("429 retries then succeeds, never bursts", async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls++;
      if (calls < 3)
        return new Response("slow down", { status: 429, headers: { "retry-after": "0" } });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const r = await callBolMcpTool("t", "get_retailer_information", {}, fetchFn as never);
    expect(r).toEqual({ ok: true });
    expect(calls).toBe(3);
  });
});
