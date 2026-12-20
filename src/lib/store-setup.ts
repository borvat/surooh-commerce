import type { Tables } from "@/integrations/supabase/types";
export type Store = Tables<"sales_channels">;
export type InvoiceSetup = Tables<"company_invoicing">;
export const onboarding: Record<string, string> = {
  draft: "مسودة",
  review: "قيد التفعيل",
  active: "نشط",
  paused: "موقوف",
};
export const storeEvents: Record<string, string> = {
  profile: "تعديل ملف المتجر",
  review: "مراجعة البيانات",
  activate: "تفعيل المتجر",
  pause: "إيقاف المتجر",
  supervisor: "تعيين المشرف",
  invoicing: "تعديل قالب الفاتورة",
  sync_start: "تشغيل المزامنة",
  sync_stop: "إيقاف المزامنة",
};
export function storeReadiness(s: Partial<Store>) {
  const attached = s.status === "connected" || s.status === "paused",
    pulled = attached && !!s.last_order_sync_at && !!s.retailer_synced_at;
  const groups = [
    {
      name: "البيانات الأساسية",
      fields: [
        ["اسم المتجر", s.store_name],
        ["اسم الشركة", s.legal_name],
        ["رقم KvK", /^\d{8}$/.test(s.kvk_number ?? "")],
        ["رقم BTW", /^(NL\d{9}B\d{2}|BE[01]\d{9})$/i.test(s.vat_number ?? "")],
      ],
    },
    {
      name: "العنوان والتواصل",
      fields: [
        ["عنوان المتجر", s.address_line1],
        ["المدينة", s.city],
        ["الدولة", s.country],
        ["الرمز البريدي", s.postal_code],
        ["هاتف خدمة العملاء", s.contact_phone],
        ["البريد الإلكتروني", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.contact_email ?? "")],
      ],
    },
    { name: "الشعار", fields: [["شعار المتجر", s.logo_data]] },
    { name: "بيانات الإرجاع", fields: [["عنوان الإرجاع", s.returns_address]] },
    {
      name: "الحساب البنكي",
      fields: [
        ["اسم البنك", s.bank_name],
        ["رقم IBAN", /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/i.test((s.iban ?? "").replaceAll(" ", ""))],
      ],
    },
  ] as const;
  const results = groups.map((g) => ({
    name: g.name,
    missing: g.fields
      .filter((f) => !(typeof f[1] === "string" ? f[1].trim() : f[1]))
      .map((f) => ({
        label: f[0],
        source:
          g.name === "البيانات الأساسية" || (f[0] === "البريد الإلكتروني" && !!s.official_email),
      })),
  }));
  const count = groups.reduce((a, g) => a + g.fields.length, 0) + 2;
  const missing = results.flatMap((g) => g.missing);
  const complete = pulled && !missing.length;
  return {
    attached,
    pulled,
    groups: results,
    missing,
    complete,
    percent: Math.round(
      ((count - missing.length - Number(!attached) - Number(!pulled)) * 100) / count,
    ),
    step: !attached
      ? 0
      : !pulled
        ? 1
        : !complete
          ? 2
          : s.onboarding_state === "active"
            ? 5
            : s.onboarding_state === "review"
              ? 4
              : 3,
  };
}
export const sources: Record<string, string> = {
  retailer: "هوية المتجر",
  offers: "العروض",
  orders: "الطلبات",
  shipments: "الشحنات",
  returns: "المرتجعات",
  inventory: "مخزون bol",
  tracking: "تتبّع الشحنات",
  commissions: "عمولات العروض",
  invoices: "فواتير القناة",
  invoice_requests: "طلبات الفواتير",
};
export function syncTimes(store: Store) {
  const times = store.sync_sources as Record<string, unknown> | null;
  return Object.entries(sources).map(([k, label]) => {
    const entry =
      times?.[k] ??
      (
        {
          retailer: store.retailer_synced_at,
          orders: store.last_order_sync_at,
          offers: store.last_product_sync_at,
        } as Record<string, string | null>
      )[k];
    return {
      k,
      label,
      time: typeof entry === "string" && Number.isFinite(Date.parse(entry)) ? entry : null,
    };
  });
}
