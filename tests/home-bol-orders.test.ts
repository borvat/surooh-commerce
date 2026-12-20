import { describe, expect, test } from "bun:test";
import { bolHomeStats } from "../src/lib/home-bol-orders";

const now = new Date("2026-12-20T09:00:00");
const rec = (status: string, amount: number, at: string, items: unknown[] = []) => ({
  status,
  amount_cents: amount,
  occurred_at: at,
  raw: { orderItems: items as never },
});

describe("home bol orders", () => {
  test("real bol orders drive counter, sales, open and total", () => {
    const s = bolHomeStats(
      [
        rec("OPEN", 1999, "2026-12-20T07:00:00", [
          { quantity: 2, unitPrice: 9.99, product: { ean: "111" } },
        ]),
        rec("SHIPPED", 5000, "2026-12-20T08:00:00", [
          { quantity: 1, unitPrice: 50, product: { ean: "222" } },
        ]),
        rec("SHIPPED", 3000, "2026-12-19T08:00:00"),
        rec("OPEN", 1000, "2026-12-15T08:00:00", [
          { quantity: 1, latestDeliveryDate: "2026-12-18", product: { ean: "333" } },
        ]),
      ],
      now,
    );
    expect(s.total).toBe(4);
    expect(s.open).toBe(2);
    expect(s.todayCount).toBe(2);
    expect(s.yesterdayCount).toBe(1);
    expect(s.todaySalesCents).toBe(6999);
    expect(s.lateCount).toBe(1);
    expect(s.bestToday[0]).toMatchObject({ ean: "111", quantity: 2, amountCents: 1998 });
  });
  test("empty = zeros, never demo", () => {
    const s = bolHomeStats([], now);
    expect(s).toMatchObject({ total: 0, todayCount: 0, todaySalesCents: 0, lateCount: 0 });
    expect(s.bestToday).toEqual([]);
  });
});

import { bolOrderAmountCents } from "../src/lib/bol-order-items";

describe("bol order amount from detail items", () => {
  test("unitPrice × quantity, totalPrice preferred, cancelled excluded", () => {
    expect(
      bolOrderAmountCents([
        { quantity: 2, unitPrice: 9.99 },
        { quantity: 1, unitPrice: 50, totalPrice: 49.5 },
        { quantity: 3, quantityCancelled: 3, unitPrice: 10 },
      ]),
    ).toBe(1998 + 4950);
  });
  test("list payload without prices = null, home sales fall back to raw", () => {
    expect(bolOrderAmountCents([{ quantity: 1 }])).toBeNull();
    const s = bolHomeStats(
      [
        {
          status: "OPEN",
          amount_cents: null,
          occurred_at: "2026-12-20T07:00:00",
          raw: {
            orderItems: [{ quantity: 2, unitPrice: 12.5, product: { ean: "999", title: "منتج" } }],
          },
        },
      ],
      now,
    );
    expect(s.todaySalesCents).toBe(2500);
    expect(s.bestToday[0]).toMatchObject({
      ean: "999",
      title: "منتج",
      quantity: 2,
      amountCents: 2500,
    });
  });
});

describe("live regression 2026-12-20", () => {
  test("15 orders today = 296.85 EUR, best Home Defense Spray x3", () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({
      status: i < 5 ? "OPEN" : "SHIPPED",
      amount_cents: i === 0 ? 29685 - 14 * 1000 : 1000,
      occurred_at: i === 1 ? null : `2026-12-20T0${i % 9}:15:00`,
      raw: {
        orderPlacedDateTime: "2026-12-20T06:15:00",
        orderItems:
          i < 3
            ? [
                {
                  quantity: 1,
                  unitPrice: 19.95,
                  product: { ean: "8719327", title: "Home Defense Spray" },
                },
              ]
            : [{ quantity: 1, unitPrice: 10, product: { ean: `900${i}`, title: `P${i}` } }],
      },
    }));
    const s = bolHomeStats(rows as never, now);
    expect(s.todayCount).toBe(15);
    expect(s.todaySalesCents).toBe(29685);
    expect(s.bestToday[0]).toMatchObject({ title: "Home Defense Spray", quantity: 3 });
  });
});

describe("best sellers scramble fixes 2026-12-20", () => {
  const at = "2026-12-20T08:00:00+01:00";
  test("duplicate order record counts once, priced copy wins", () => {
    const s = bolHomeStats(
      [
        {
          external_id: "A1",
          status: "OPEN",
          amount_cents: 4485,
          occurred_at: at,
          raw: { orderItems: [{ quantity: 3, product: { ean: "615" } }] },
        },
        {
          external_id: "A1",
          status: "SHIPPED",
          amount_cents: 4485,
          occurred_at: at,
          raw: {
            orderItems: [
              { quantity: 3, unitPrice: 14.95, product: { ean: "615", title: "Home Defense" } },
            ],
          },
        },
      ] as never,
      new Date("2026-12-20T10:53:00+03:00"),
    );
    expect(s.todayCount).toBe(1);
    expect(s.bestToday[0]).toMatchObject({ quantity: 3, amountCents: 4485 });
  });
  test("cancelled order and partial cancellation excluded from value", () => {
    const s = bolHomeStats(
      [
        {
          external_id: "C1",
          status: "CANCELLED",
          amount_cents: 9999,
          occurred_at: at,
          raw: { orderItems: [{ quantity: 5, unitPrice: 19.99, product: { ean: "111" } }] },
        },
        {
          external_id: "C2",
          status: "OPEN",
          amount_cents: null,
          occurred_at: at,
          raw: {
            orderItems: [
              {
                quantity: 4,
                quantityCancelled: 3,
                unitPrice: 10,
                totalPrice: 40,
                product: { ean: "222" },
              },
            ],
          },
        },
      ] as never,
      new Date("2026-12-20T10:53:00+03:00"),
    );
    expect(s.todayCount).toBe(1);
    expect(s.todaySalesCents).toBe(1000);
    expect(s.bestToday).toEqual([{ ean: "222", title: null, quantity: 1, amountCents: 1000 }]);
  });
  test("today is Amsterdam day, not viewer (Syria) day", () => {
    // 23:30 Amsterdam Dec 20 = 00:30 Syria Dec 21: still today for bol.
    const s = bolHomeStats(
      [
        {
          external_id: "N1",
          status: "OPEN",
          amount_cents: 100,
          occurred_at: "2026-12-20T23:30:00+01:00",
          raw: { orderItems: [{ quantity: 1, unitPrice: 1, product: { ean: "333" } }] },
        },
      ] as never,
      new Date("2026-12-21T00:45:00+03:00"),
    );
    expect(s.todayCount).toBe(1);
    expect(s.bestToday[0]?.quantity).toBe(1);
  });
  test("ties rank deterministically regardless of record order", () => {
    const mk = (ean: string) => ({
      external_id: ean,
      status: "OPEN",
      amount_cents: 1000,
      occurred_at: at,
      raw: { orderItems: [{ quantity: 2, unitPrice: 5, product: { ean } }] },
    });
    const a = bolHomeStats([mk("222"), mk("111")] as never, new Date("2026-12-20T10:53:00+03:00"));
    const b = bolHomeStats([mk("111"), mk("222")] as never, new Date("2026-12-20T10:53:00+03:00"));
    expect(a.bestToday.map((x) => x.ean)).toEqual(["111", "222"]);
    expect(b.bestToday.map((x) => x.ean)).toEqual(["111", "222"]);
  });
});
