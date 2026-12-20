import { PDFDocument } from "pdf-lib";
import { Sheet } from "./documents";
import { labels, reportDate } from "./report-language";
import { euro } from "./commerce";
import type { SellerDoc } from "./finance-report";

export async function makeInvoiceFile(d: SellerDoc, original?: string) {
  const text = labels(d.document_language);
  const money = (v: number | null) => (v == null ? text.unknown : euro(v));
  await document.fonts.ready;
  const doc = await PDFDocument.create();
  doc.setTitle(d.document_no);
  // Always render the frozen seller fields and original lines. Looking up
  // current product/brand information here would silently change a reprint.
  const seller = d.seller as Record<string, string | null>;
  const rows = d.items as { name: string; sku?: string; amount: number | null; qty: number }[];
  const credit = d.kind === "credit",
    compact = seller["template"] === "compact";
  const ink = "#0a2146",
    blue = seller["accent"] || "#0058dc",
    muted = "#445976";
  const size = compact ? 13 : 9,
    step = compact ? 65 : 92,
    pages = Math.max(1, Math.ceil(rows.length / size));
  for (let i = 0; i < pages; i++) {
    const sheet = new Sheet();
    sheet.box(0, 0, 1240, 22, blue);
    const logo = seller["logo"];
    if (logo?.startsWith("data:image/")) await sheet.image(logo, 69, 55, 248, 122);
    sheet.text(credit ? text.credit : text.invoice, 1164, 135, 60, 700, ink);
    sheet.text(d.document_no, 1160, 210, 41, 600, blue, 580);
    sheet.text(reportDate(d.created_at, d.document_language), 378, 221, 31, 500, muted, 302);
    sheet.text(`${text.order} ${d.order_reference}`, 1160, 269, 29, 500, muted, 670);
    if (original) sheet.text(text.original + " " + original, 78, 269, 27, 600, muted, 458, true);
    sheet.box(70, 316, 1100, 178, "#f2f6fc");
    sheet.text(seller["name"] || text.missingCompany, 544, 375, 37, 700, ink, 610, true);
    sheet.text(seller["address"] || "—", 1140, 427, 25, 500, ink, 605);
    sheet.text(seller["email"] || "—", 1140, 465, 25, 500, muted, 605);
    for (const [k, key] of ["kvk", "vat", "iban"].entries())
      sheet.text(
        key.toUpperCase() + "    " + (seller[key] || "—"),
        96,
        375 + 45 * k,
        25,
        600,
        ink,
        446,
        true,
      );
    sheet.box(70, 534, 1100, 66, blue);
    const white = "#ffffff";
    sheet.text(text.product, 1138, 578, 29, 600, white);
    sheet.text(text.qty, 605, 578, 29, 600, white);
    sheet.text(text.price, 457, 578, 29, 600, white);
    sheet.text(text.subtotal, 260, 578, 29, 600, white);
    for (const [n, l] of rows.slice(i * size, (i + 1) * size).entries()) {
      const y = 610 + n * step;
      if (n % 2 === 0) sheet.box(70, y, 1100, step, "#f7f9fd");
      sheet.text(l.name ?? "—", 1138, y + (compact ? 42 : 40), 28, 600, ink, 487);
      if (!compact && l.sku) sheet.text(l.sku, 1138, y + 74, 22, 500, muted, 487);
      sheet.text(String(l.qty), 586, y + 43, 26, 500, ink);
      sheet.text(
        money(l.amount != null && l.qty > 0 ? l.amount / l.qty : null),
        460,
        y + 43,
        26,
        500,
        ink,
        165,
      );
      sheet.text(money(l.amount), 260, y + 43, 26, 600, ink, 170);
    }
    if (i === pages - 1) {
      sheet.box(70, 1480, 1100, 86, "#ebf3ff");
      sheet.text(credit ? text.creditTotal : text.total, 1138, 1537, 36, 700);
      sheet.text(money(d.amount_cents), 420, 1537, 37, 700, blue, 308);
      if (seller["thank_you"]) sheet.text(seller["thank_you"], 1163, 1614, 28, 500, ink, 1080);
    }
    if (d.draft) sheet.text(text.draft, 1166, 1663, 26, 700, "#b84c06");
    sheet.text(`${i + 1} / ${pages}   ·   ${d.document_no}`, 70, 1663, 23, 500, muted, 494, true);
    await sheet.add(doc);
  }
  return new Blob([new Uint8Array(await doc.save())], { type: "application/pdf" });
}
