/**
 * Surooh store (own webshop) as a sales channel beside bol + BORVAT.
 * Store platform is غير مثبت in records (no Shopify/WooCommerce proof),
 * so this adapter is channel-neutral with Shopify/WooCommerce-shaped
 * payloads. Simulated only: no live connection, no publish.
 * Same mother rules; bol labels only for bol orders, own carrier here.
 */
import { MotherStockEngine, type ChildOffer } from "./mother-stock";

export interface StoreChild extends ChildOffer {
  channel: "SUROOH_STORE";
  storeSlug: string;
  /** Read-only mirror of the store listing. */
  listingName: string | null;
  listingImageUrl: string | null;
  paymentFeeCents: number | null;
  shippingCostCents: number | null;
}

export class SuroohStoreAdapter {
  outbox: { idempotencyKey: string; body: Record<string, unknown>; simulated: true }[] = [];
  private seen = new Set<string>();
  constructor(private engine: MotherStockEngine) {}

  /** Shopify-shaped inventory level + WooCommerce-shaped stock update. */
  pushInventory(child: StoreChild) {
    const qty = this.engine.offerAvailability(child);
    const key = `surooh-stock:${child.storeSlug}:${child.id}:${qty}`;
    const body = {
      shopify: { inventory_item_id: child.bolOfferId, available: qty },
      woocommerce: { id: child.bolOfferId, stock_quantity: qty, manage_stock: true },
      motherReference: this.engine.inheritedReference(child),
      priceCents: child.priceCents ?? null,
    };
    if (!this.seen.has(key)) {
      this.seen.add(key);
      this.outbox.push({ idempotencyKey: key, body, simulated: true });
    }
    return body;
  }

  importOrder(child: StoreChild, orderId: string, units: number) {
    return this.engine.reserve(child.ean, units, orderId, child.sellerAccount);
  }
  cancelOrder(child: StoreChild, orderId: string) {
    return this.engine.cancel(orderId, child.ean);
  }

  /** Own carrier only — bol labels are eligible for bol orders alone. */
  shippingMethod(): "own_carrier" {
    return "own_carrier";
  }

  losingFlag(child: StoreChild): {
    losing: boolean | null;
    marginCents: number | null;
    missing: string[];
  } {
    const missing: string[] = [];
    if (child.paymentFeeCents == null) missing.push("betaalkosten");
    if (child.shippingCostCents == null) missing.push("verzendkosten");
    const base = this.engine.childCostBaseCents(child);
    if (base == null) missing.push("moeder-basisprijs");
    if (child.priceCents == null) missing.push("verkoopprijs");
    if (missing.length > 0) return { losing: null, marginCents: null, missing };
    const margin =
      (child.priceCents as number) -
      (base as number) -
      (child.paymentFeeCents as number) -
      (child.shippingCostCents as number);
    return { losing: margin < 0, marginCents: margin, missing };
  }
}
