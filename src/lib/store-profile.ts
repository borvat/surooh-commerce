/**
 * Store registration profile (step 1 of the platform): everything about a
 * store/channel — name, logo, legal company data, address, contact,
 * description. Pure helpers so completeness is testable without the DB.
 */

export type StoreProfile = {
  store_name?: string | null | undefined;
  store_description?: string | null;
  logo_data?: string | null;
  legal_name?: string | null | undefined;
  trade_name?: string | null | undefined;
  kvk_number?: string | null;
  vat_number?: string | null;
  eori_number?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  postal_code?: string | null;
  city?: string | null;
  country?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  website?: string | null;
  iban?: string | null;
  bic?: string | null;
  bank_name?: string | null | undefined;
  returns_address?: string | null;
};

export type StoreField = {
  key: keyof StoreProfile;
  label: string;
  required: boolean;
  ltr?: boolean;
  section: "store" | "company" | "address" | "contact" | "bank";
};

export const STORE_FIELDS: StoreField[] = [
  { key: "store_name", label: "اسم المتجر", required: true, section: "store" },
  { key: "store_description", label: "وصف المتجر", required: false, section: "store" },
  { key: "legal_name", label: "اسم الشركة النظامي", required: true, section: "company" },
  { key: "trade_name", label: "الاسم التجاري", required: false, section: "company" },
  { key: "kvk_number", label: "رقم KvK", required: true, ltr: true, section: "company" },
  {
    key: "vat_number",
    label: "رقم الضريبة (BTW / VAT)",
    required: true,
    ltr: true,
    section: "company",
  },
  {
    key: "eori_number",
    label: "رقم EORI (اختياري)",
    required: false,
    ltr: true,
    section: "company",
  },
  { key: "address_line1", label: "الشارع ورقم البناء", required: true, section: "address" },
  { key: "address_line2", label: "العنوان — سطر إضافي", required: false, section: "address" },
  { key: "postal_code", label: "الرمز البريدي", required: true, ltr: true, section: "address" },
  { key: "city", label: "المدينة", required: true, section: "address" },
  { key: "country", label: "الدولة", required: true, ltr: true, section: "address" },
  { key: "returns_address", label: "عنوان المرتجعات", required: false, section: "address" },
  {
    key: "contact_email",
    label: "البريد الإلكتروني",
    required: true,
    ltr: true,
    section: "contact",
  },
  { key: "contact_phone", label: "الهاتف", required: false, ltr: true, section: "contact" },
  { key: "website", label: "الموقع", required: false, ltr: true, section: "contact" },
  { key: "iban", label: "IBAN", required: false, ltr: true, section: "bank" },
  { key: "bic", label: "BIC", required: false, ltr: true, section: "bank" },
  { key: "bank_name", label: "اسم البنك", required: false, section: "bank" },
];

export const STORE_SECTIONS: { id: StoreField["section"]; label: string }[] = [
  { id: "store", label: "المتجر" },
  { id: "company", label: "بيانات الشركة القانونية" },
  { id: "address", label: "العنوان" },
  { id: "contact", label: "التواصل" },
  { id: "bank", label: "البنك (للفواتير)" },
];

const filled = (v: string | null | undefined) => !!v && v.trim().length > 0;

/** Required fields still missing (logo counts as required for a complete store). */
export function missingStoreFields(p: StoreProfile): string[] {
  const missing = STORE_FIELDS.filter((f) => f.required && !filled(p[f.key])).map((f) => f.label);
  if (!filled(p.logo_data)) missing.unshift("شعار المتجر (Logo)");
  return missing;
}

export function storeCompleteness(p: StoreProfile): {
  percent: number;
  missing: string[];
  complete: boolean;
} {
  const required = STORE_FIELDS.filter((f) => f.required);
  const total = required.length + 1; // + logo
  const done = required.filter((f) => filled(p[f.key])).length + (filled(p.logo_data) ? 1 : 0);
  const missing = missingStoreFields(p);
  return { percent: Math.round((done / total) * 100), missing, complete: missing.length === 0 };
}

/** Display name for a channel everywhere: registered store name first. */
export function storeDisplayName(c: {
  store_name?: string | null | undefined;
  retailer_name?: string | null | undefined;
  account_label?: string | null | undefined;
  name?: string | null | undefined;
}): string {
  return (
    [c.store_name, c.retailer_name, c.account_label, c.name].find((v) => filled(v))?.trim() ??
    "متجر بدون اسم"
  );
}
