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
