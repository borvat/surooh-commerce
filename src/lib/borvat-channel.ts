/**
 * BORVAT marketplace as another sales channel beside bol accounts
 * (Sam 2026-12-19: «واحسبي يتكامل مع BORVAT كمان»).
 * Simulated/fake adapter only: no live connection, no publish, no merge
 * with the borvat-global-marketplace PR stack.
 * Same mother rules: mother owns SKU/reference + quantity; BORVAT child
 * copies reference, own price, name/image read-only mirror of listing.
 */
import { MotherStockEngine, type ChildOffer } from "./mother-stock";
import { allocateFairScarcity } from "./phase2";

export type BorvatCategory = "electronics" | "kitchen_home_tools" | "health_beauty" | "other";
/** Adopted BORVAT commission study 2026-12-19 (launch direction). */
export const BORVAT_COMMISSION: Record<BorvatCategory, number> = {
  electronics: 6,
  kitchen_home_tools: 8,
  health_beauty: 10,
  other: 9,
};
export function borvatCommissionCents(category: BorvatCategory, priceCents: number): number {
  const fixed = priceCents > 2000 ? 45 : 25;
  return Math.round((priceCents * BORVAT_COMMISSION[category]) / 100) + fixed;
}

export interface BorvatChild extends ChildOffer {
  channel: "BORVAT";
  storeSlug: string;
  category: BorvatCategory;
  /** Shoppable reel / product-page reference, if a reel exists. */
  reelRef: string | null;
  fulfilmentPath: "borvat_warehouse" | "borvat_arranged" | "seller_own";
}

export interface SyncPayload {
  direction: "platform_to_borvat" | "borvat_to_platform";
  idempotencyKey: string;
  body: Record<string, unknown>;
  simulated: true;
}

export class BorvatChannelAdapter {
  outbox: SyncPayload[] = [];
  private seen = new Set<string>();
  constructor(private engine: MotherStockEngine) {}

  /** Inventory sync out: child availability from mother quantity. */
  pushInventory(child: BorvatChild): SyncPayload {
    const qty = this.engine.offerAvailability(child);
    const payload: SyncPayload = {
      direction: "platform_to_borvat",
      idempotencyKey: `borvat-stock:${child.storeSlug}:${child.id}:${qty}`,
      body: {
        storeSlug: child.storeSlug,
        offerId: child.bolOfferId,
        motherReference: this.engine.inheritedReference(child),
        availableQuantity: qty,
        priceCents: child.priceCents,
        reelRef: child.reelRef,
      },
      simulated: true,
    };
    if (!this.seen.has(payload.idempotencyKey)) {
      this.seen.add(payload.idempotencyKey);
      this.outbox.push(payload);
    }
    return payload;
  }

  /** BORVAT order in: reserve/deduct mother exactly like a bol order. */
  importOrder(child: BorvatChild, orderId: string, units: number) {
    return this.engine.reserve(child.ean, units, orderId, child.sellerAccount);
  }
  cancelOrder(child: BorvatChild, orderId: string) {
    return this.engine.cancel(orderId, child.ean);
  }

  /** Losing-child flag with BORVAT commission + mother base price. */
  losingFlag(child: BorvatChild): { losing: boolean; marginCents: number } {
    const base = this.engine.childCostBaseCents(child) ?? 0;
    const price = child.priceCents ?? 0;
    const margin = price - base - borvatCommissionCents(child.category, price);
    return { losing: margin < 0, marginCents: margin };
  }
}

/** Fair scarcity across bol accounts + BORVAT as one channel among them. */
export function allocateAcrossChannels(
  availablePieces: number,
  channels: { channelId: string; demand: number; guaranteedReserve?: number }[],
) {
  return allocateFairScarcity(
    availablePieces,
    channels.map((c) => ({
      accountId: c.channelId,
      demand: c.demand,
      guaranteedReserve: c.guaranteedReserve ?? 0,
    })),
  );
}
