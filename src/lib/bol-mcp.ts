/**
 * Internal bol MCP (76 tools) — built inside surooh-commerce itself.
 *
 * Sam 2026-12-20: this project is independent; everything lives inside it.
 * No external MCP repository, branch, or hosted gateway service is used.
 * The 76-tool surface mirrors the bol Retailer API v10 tool set Sam named;
 * during the build phase ONLY the 53 read tools may run. Every write tool
 * (and any unknown tool) is refused here, before any network call, so a
 * wrong sync can never write to bol.
 */

export type BolMcpTool = { name: string; readOnly: boolean };

const READ_TOOLS = [
  "get_bulk_commissions",
  "get_catalog_product",
  "get_chunk_recommendations",
  "get_commission",
  "get_commission_rates",
  "get_competing_offers",
  "get_delivery_dates",
  "get_delivery_options",
  "get_inventory",
  "get_invoice",
  "get_invoice_requests",
  "get_invoice_specification",
  "get_load_carrier_labels",
  "get_offer",
  "get_offer_export",
  "get_offer_insights",
  "get_order",
  "get_performance_indicators",
  "get_pick_list",
  "get_pickup_time_slots",
  "get_price_star_boundaries",
  "get_process_status",
  "get_process_status_bulk",
  "get_process_status_by_entity",
  "get_product_assets",
  "get_product_categories",
  "get_product_destinations",
  "get_product_ids",
  "get_product_list",
  "get_product_list_filters",
  "get_product_placement",
  "get_product_ranks",
  "get_product_ratings",
  "get_promotion",
  "get_promotion_products",
  "get_replenishment",
  "get_retailer_information",
  "get_return",
  "get_sales_forecast",
  "get_search_terms",
  "get_shipment",
  "get_shipping_label",
  "get_signature_keys",
  "get_subscription",
  "get_unpublished_offer_report",
  "get_upload_report",
  "list_invoices",
  "list_orders",
  "list_promotions",
  "list_replenishments",
  "list_returns",
  "list_shipments",
  "list_subscriptions",
] as const;

const WRITE_TOOLS = [
  "cancel_order_item",
  "create_offer",
  "create_product_content",
  "create_replenishment",
  "create_return",
  "create_shipment",
  "create_shipping_label",
  "create_subscription",
  "delete_offer",
  "delete_subscription",
  "handle_return",
  "request_offer_export",
  "request_product_destinations",
  "request_product_labels",
  "request_unpublished_offer_report",
  "test_subscription",
  "update_offer",
  "update_offer_price",
  "update_offer_stock",
  "update_replenishment",
  "update_subscription",
  "update_transport",
  "upload_shipment_invoice",
] as const;

export const BOL_MCP_TOOLS: BolMcpTool[] = [
  ...READ_TOOLS.map((name) => ({ name, readOnly: true })),
  ...WRITE_TOOLS.map((name) => ({ name, readOnly: false })),
];

export const BOL_MCP_READONLY_TOOLS: ReadonlySet<string> = new Set(READ_TOOLS);
export const BOL_MCP_WRITE_TOOLS: ReadonlySet<string> = new Set(WRITE_TOOLS);

/** Refuse every write/unknown tool before any network call. */
export function assertBolMcpReadOnly(tool: string): void {
  if (BOL_MCP_READONLY_TOOLS.has(tool)) return;
  if (BOL_MCP_WRITE_TOOLS.has(tool))
    throw new Error(
      `bol MCP قراءة فقط أثناء البناء — أداة الكتابة ${tool} محظورة، لم يُرسل شيء إلى bol`,
    );
  throw new Error(`bol MCP: أداة غير معروفة ${tool} — محظورة (قائمة سماح قراءة فقط)`);
}

export type BolMcpRequest = {
  method: "GET" | "POST";
  /** Full path under https://api.bol.com (starts /retailer or /shared). */
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
};

/**
 * Read tools whose bol endpoint is a POST *query* (no state change on bol):
 * commission calculation, product list, chunk recommendations, delivery
 * options, pickup slots, bulk process status. Everything else is GET.
 */
const POST_QUERY_TOOLS = new Set([
  "get_bulk_commissions",
  "get_commission_rates",
  "get_product_list",
  "get_chunk_recommendations",
  "get_delivery_options",
  "get_pickup_time_slots",
  "get_process_status_bulk",
]);

/** Path template per read tool; {param} is filled from args, rest is query/body. */
const PATHS: Record<string, string> = {
  list_orders: "/retailer/orders",
  get_order: "/retailer/orders/{orderId}",
  get_offer: "/retailer/offers/{offerId}",
  get_offer_export: "/retailer/offers/export/{reportId}",
  get_unpublished_offer_report: "/retailer/offers/unpublished/{reportId}",
  list_shipments: "/retailer/shipments",
  get_shipment: "/retailer/shipments/{shipmentId}",
  get_invoice_requests: "/retailer/shipments/invoices/requests",
  list_returns: "/retailer/returns",
  get_return: "/retailer/returns/{returnId}",
  list_invoices: "/retailer/invoices",
  get_invoice: "/retailer/invoices/{invoiceId}",
  get_invoice_specification: "/retailer/invoices/{invoiceId}/specification",
  get_commission: "/retailer/commission/{ean}",
  get_bulk_commissions: "/retailer/commission",
  get_commission_rates: "/retailer/commissions",
  get_product_categories: "/retailer/products/categories",
  get_product_list: "/retailer/products/list",
  get_product_list_filters: "/retailer/products/list-filters",
  get_product_assets: "/retailer/products/{ean}/assets",
  get_competing_offers: "/retailer/products/{ean}/offers",
  get_product_placement: "/retailer/products/{ean}/placement",
  get_price_star_boundaries: "/retailer/products/{ean}/price-star-boundaries",
  get_product_ids: "/retailer/products/{ean}/product-ids",
  get_product_ratings: "/retailer/products/{ean}/ratings",
  get_catalog_product: "/retailer/content/catalog-products/{ean}",
  get_upload_report: "/retailer/content/upload-report/{uploadId}",
  get_chunk_recommendations: "/retailer/content/chunk-recommendations",
  get_offer_insights: "/retailer/insights/offer",
  get_performance_indicators: "/retailer/insights/performance/indicator",
  get_product_ranks: "/retailer/insights/product-ranks",
  get_sales_forecast: "/retailer/insights/sales-forecast",
  get_search_terms: "/retailer/insights/search-terms",
  get_inventory: "/retailer/inventory",
  list_promotions: "/retailer/promotions",
  get_promotion: "/retailer/promotions/{promotionId}",
  get_promotion_products: "/retailer/promotions/{promotionId}/products",
  list_replenishments: "/retailer/replenishments",
  get_replenishment: "/retailer/replenishments/{replenishmentId}",
  get_delivery_dates: "/retailer/replenishments/delivery-dates",
  get_pickup_time_slots: "/retailer/replenishments/pickup-time-slots",
  get_product_destinations: "/retailer/replenishments/product-destinations/{productDestinationsId}",
  get_load_carrier_labels: "/retailer/replenishments/{replenishmentId}/load-carrier-labels",
  get_pick_list: "/retailer/replenishments/{replenishmentId}/pick-list",
  get_retailer_information: "/retailer/retailers/{retailerId}",
  get_delivery_options: "/retailer/shipping-labels/delivery-options",
  get_shipping_label: "/retailer/shipping-labels/{shippingLabelId}",
  list_subscriptions: "/retailer/subscriptions",
  get_subscription: "/retailer/subscriptions/{subscriptionId}",
  get_signature_keys: "/retailer/subscriptions/signature-keys",
  get_process_status: "/shared/process-status/{processStatusId}",
  get_process_status_by_entity: "/shared/process-status",
  get_process_status_bulk: "/shared/process-status",
};

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

/**
 * Build the Retailer API v10 request for a read tool. Throws for write or
 * unknown tools — this is the single gate every MCP call passes through.
 */
export function buildBolMcpRequest(
  tool: string,
  args: Record<string, unknown> = {},
): BolMcpRequest {
  assertBolMcpReadOnly(tool);
  if (
    tool === "list_orders" &&
    args["status"] != null &&
    !["ALL", "OPEN", "SHIPPED"].includes(String(args["status"]))
  )
    throw new Error("Unsupported bol list status");
  const template = PATHS[tool];
  if (!template) throw new Error(`bol MCP: لا مسار معروف للأداة ${tool}`);
  const rest: Record<string, unknown> = { ...args };
  if (tool === "get_retailer_information" && rest["retailerId"] == null)
    rest["retailerId"] = "current";
  const path = template.replace(/\{(\w+)\}/g, (_m, key: string) => {
    const v = rest[key];
    if (v == null || v === "") throw new Error(`bol MCP ${tool}: ينقص ${key}`);
    delete rest[key];
    return encodeURIComponent(String(v));
  });
  const headers: Record<string, string> = {};
  if (typeof rest["language"] === "string") {
    headers["Accept-Language"] = rest["language"];
    delete rest["language"];
  }
  if (POST_QUERY_TOOLS.has(tool)) {
    const body =
      tool === "get_process_status_bulk" && Array.isArray(rest["processStatusIds"])
        ? {
            processStatusQueries: (rest["processStatusIds"] as unknown[]).map((id) => ({
              processStatusId: String(id),
            })),
          }
        : rest;
    return { method: "POST", path, body, headers };
  }
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(rest)) {
    if (v == null) continue;
    if (Array.isArray(v)) {
      // bol repeats array filters as singular params (state, not states)
      const key = kebab(k).replace(/s$/, "");
      for (const item of v) query.append(key, String(item));
    } else {
      query.set(kebab(k), String(v));
    }
  }
  const qs = query.toString();
  return { method: "GET", path: qs ? `${path}?${qs}` : path, headers };
}

/**
 * Pick the official bol product photo from a get_product_assets payload:
 * PRIMARY asset first, medium > large > small variant (same choice the
 * manual enrichment always made). Null when bol has no photo for the EAN.
 */
export function pickBolPrimaryImageUrl(payload: unknown): string | null {
  const assets =
    (payload as { assets?: { usage?: string; variants?: { size?: string; url?: string }[] }[] })
      ?.assets ?? [];
  const ordered = [
    ...assets.filter((a) => (a.usage ?? "").toUpperCase() === "PRIMARY"),
    ...assets.filter((a) => (a.usage ?? "").toUpperCase() !== "PRIMARY"),
  ];
  for (const asset of ordered) {
    const variants = asset.variants ?? [];
    const best =
      ["medium", "large", "small"]
        .map((s) => variants.find((v) => v.size === s && v.url))
        .find(Boolean) ?? variants.find((v) => v.url);
    if (best?.url) return best.url;
  }
  return null;
}
