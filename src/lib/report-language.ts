import type { Tables } from "@/integrations/supabase/types";
export type Options = Tables<"display_preferences">;
export const currencies = ["EUR", "USD", "GBP", "SAR", "AED"];
export const languages = { ar: "العربية", nl: "Nederlands", en: "English" };
export const dictionary = {
  ar: {
    invoice: "فاتورة",
    credit: "إشعار دائن",
    order: "الطلب",
    original: "عن الفاتورة",
    missingCompany: "اسم الشركة غير مكتمل",
    product: "المنتج",
    qty: "الكمية",
    price: "سعر الوحدة",
    subtotal: "المجموع",
    total: "إجمالي الفاتورة",
    creditTotal: "قيمة الإشعار",
    draft: "مسودة · بيانات المتجر قيد المراجعة",
    unknown: "غير مثبت",
    headers: [
      "الرقم",
      "الأمية",
      "الوحدات",
      "القطع",
      "المبيعات EUR",
      "الشراء",
      "العمولة",
      "الشحن",
      "المرتجعات",
      "استرداد تكلفة",
      "الربح",
      "المدة",
    ],
    locale: "ar-EG-u-nu-latn",
  },
  nl: {
    invoice: "Factuur",
    credit: "Creditnota",
    order: "Bestelling",
    original: "Voor factuur",
    missingCompany: "Bedrijfsnaam ontbreekt",
    product: "Product",
    qty: "Aantal",
    price: "Stukprijs",
    subtotal: "Totaal",
    total: "Factuurbedrag",
    creditTotal: "Totaal credit",
    draft: "Concept · Winkelgegevens worden gecontroleerd",
    unknown: "Onbekend",
    headers: [
      "Code",
      "Hoofdproduct",
      "Eenheden",
      "Stuks",
      "Omzet EUR",
      "Inkoop",
      "Commissie",
      "Verzending",
      "Retouren",
      "Kostenterugwinning",
      "Winst",
      "Periode",
    ],
    locale: "nl-NL",
  },
  en: {
    invoice: "Invoice",
    credit: "Credit note",
    order: "Order",
    original: "For invoice",
    missingCompany: "Missing company name",
    product: "Product",
    qty: "Quantity",
    price: "Unit price",
    subtotal: "Total",
    total: "Invoice total",
    creditTotal: "Total credit",
    draft: "Draft · Store details under review",
    unknown: "Unknown",
    headers: [
      "Code",
      "Parent product",
      "Units",
      "Pieces",
      "Sales EUR",
      "Purchases",
      "Commission",
      "Shipping",
      "Returns",
      "Cost recovery",
      "Profit",
      "Period",
    ],
    locale: "en-GB",
  },
};
export function labels(language: string | null | undefined) {
  return language === "en" || language === "nl" ? dictionary[language] : dictionary.ar;
}
export function reportDate(at: Date | string, language?: string | null) {
  return new Intl.DateTimeFormat(labels(language).locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Europe/Amsterdam",
  }).format(new Date(at));
}
export function secondaryValue(
  cents: number | null,
  p?: Pick<Options, "currency" | "reporting_rate" | "rate_date" | "language"> | null,
) {
  if (
    cents == null ||
    !p ||
    !p.currency ||
    !currencies.includes(p.currency) ||
    p.currency === "EUR" ||
    !p.reporting_rate ||
    p.reporting_rate <= 0 ||
    !p.rate_date
  )
    return null;
  return (
    "≈ " +
    new Intl.NumberFormat(labels(p.language).locale, {
      style: "currency",
      currency: p.currency,
      currencyDisplay: "code",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format((cents * p.reporting_rate) / 100)
  );
}
