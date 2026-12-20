// Client-side documents. Browser shaping keeps Arabic, LTR references and
// decimal numbers readable without inserting untrusted strings into HTML.
import { PDFDocument, PageSizes } from "pdf-lib";
import JsBarcode from "jsbarcode";
import { retailCustomerName } from "./bol-order-items";
import { packRows, packageTypes } from "./order-view";
import { pendingPackingLines, type ShippingGroup } from "./shipping-print";
import type { Line, Sale } from "./commerce";

const blue = "#0054ca",
  ink = "#0b2249",
  pale = "#edf4fe",
  slate = "#486080";
const width = 1240,
  height = 1754;
export class Sheet {
  canvas = document.createElement("canvas");
  ctx: CanvasRenderingContext2D;
  constructor() {
    this.canvas.width = width;
    this.canvas.height = height;
    const context = this.canvas.getContext("2d");
    if (!context) throw new Error("تعذّر تجهيز ملف الطباعة");
    this.ctx = context;
    this.box(0, 0, width, height, "#ffffff");
    if (import.meta.env["VITE_ISOLATED_DEMO"] === "true")
      this.text("اختبار معزول · بيانات تجريبية", 1170, 1710, 24, 500, "#ad392f");
  }
  box(x: number, y: number, w: number, h: number, color = pale) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
  }
  text(
    value: string,
    x: number,
    y: number,
    size = 32,
    weight = 500,
    color = ink,
    max = 1060,
    ltr = false,
  ) {
    const c = this.ctx;
    c.textAlign = ltr ? "left" : "right";
    c.direction = ltr ? "ltr" : "rtl";
    c.fillStyle = color;
    c.font = `${weight} ${size}px "IBM Plex Sans Arabic",sans-serif`;
    c.fillText(value, x, y, max);
  }
  async image(url: string | null, x: number, y: number, w: number, h = w) {
    const c = this.ctx;
    if (url) {
      const pic = new Image();
      pic.referrerPolicy = "no-referrer";
      pic.crossOrigin = "anonymous";
      pic.src = url;
      try {
        const loaded = await Promise.race([
          pic.decode().then(() => true),
          new Promise((resolve) => setTimeout(() => resolve(false), 4000)),
        ]);
        if (loaded && pic.naturalHeight) {
          const f = Math.min(w / pic.naturalWidth, h / pic.naturalHeight);
          c.drawImage(
            pic,
            x + (w - pic.naturalWidth * f) / 2,
            y + (h - pic.naturalHeight * f) / 2,
            pic.naturalWidth * f,
            pic.naturalHeight * f,
          );
          return;
        }
      } catch {
        /* An unavailable remote asset must not erase the order. */
      }
    }
    this.box(x, y, w, h);
    this.text("بلا صورة", x + w - 15, y + h / 2 + 7, 20, 500, slate, w - 30);
  }
  barcode(value: string) {
    const code = document.createElement("canvas");
    JsBarcode(code, value, {
      format: "CODE128",
      height: 84,
      width: 3,
      displayValue: false,
      margin: 10,
    });
    this.ctx.drawImage(code, 68, 170, Math.min(code.width, 516), 100);
    this.text(value, 76, 306, 25, 500, slate, 520, true);
  }
  async add(doc: PDFDocument) {
    const blob = await new Promise<Blob | null>((resolve) =>
      this.canvas.toBlob(resolve, "image/jpeg", 0.965),
    );
    if (!blob) throw new Error("تعذّر تجهيز صفحة للطباعة");
    const picture = await doc.embedJpg(await blob.arrayBuffer());
    const page = doc.addPage(PageSizes.A4);
    page.drawImage(picture, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
    this.canvas.width = 1;
  }
}

export async function makePackingFile(orders: Sale[], lines: Line[], packaging?: string) {
  await document.fonts.ready;
  const doc = await PDFDocument.create();
  doc.setTitle("Warehouse packing list");
  for (const order of orders)
    await addPackingPages(doc, order, pendingPackingLines(order, lines), packaging);
  return new Blob([new Uint8Array(await doc.save())], { type: "application/pdf" });
}

export async function makeShippingFile(
  groups: ShippingGroup[],
  readLabel: (id: string, label: string) => Promise<Uint8Array>,
) {
  if (
    !groups.length ||
    groups.length > 50 ||
    new Set(groups.map((g) => g.shipmentId)).size !== groups.length ||
    new Set(groups.map((g) => g.order.org)).size !== 1
  )
    throw new Error("حدّد من 1 إلى 50 شحنة مختلفة لشركة واحدة");
  await document.fonts.ready;
  const doc = await PDFDocument.create();
  doc.setTitle("Shipping labels and picking lists");
  for (const { order, shipmentId, label, lines } of groups) {
    const bytes = await readLabel(shipmentId, label);
    const original = await PDFDocument.load(bytes);
    if (!original.getPageCount()) throw new Error("لم يصل الملصق");
    for (const page of await doc.copyPages(original, original.getPageIndices())) doc.addPage(page);
    await addPackingPages(doc, order, lines, order.workflow?.package_type ?? "شحنة bol", label);
  }
  return new Blob([new Uint8Array(await doc.save())], { type: "application/pdf" });
}

async function addPackingPages(
  doc: PDFDocument,
  order: Sale,
  lines: Line[],
  packaging?: string,
  label?: string,
) {
  const orderId = order.workflow?.id;
  const pkg = packaging ?? order.workflow?.package_type;
  const items = packRows(lines.filter((l) => l.workflow_id === orderId));
  if (!items.length || !pkg || !orderId) throw new Error("راجع بيانات التجهيز ونوع التغليف");
  const pages = Math.ceil(items.length / 6);
  for (let n = 0; n < pages; n++) {
    const sheet = new Sheet();
    sheet.box(62, 60, 1116, 76, "#fff0dd");
    sheet.text(
      label
        ? `ملصق bol المرفق · ${label}`
        : "بطاقة مستودع داخلية · ليست ملصق شحن من bol أو Sendcloud",
      1145,
      110,
      31,
      600,
      "#893c10",
    );
    sheet.text(`طلب ${order.ref}`, 1165, 215, 44, 700, ink, 548);
    sheet.text(order.store, 1165, 271, 30, 500, slate, 560);
    sheet.text(
      order.workflow?.customer_name ?? retailCustomerName(order.record?.raw) ?? "تجهيز المستودع",
      1165,
      325,
      32,
      500,
      ink,
      570,
    );
    sheet.barcode(/^[A-Za-z0-9._-]{1,28}$/.test(order.ref) ? order.ref : orderId);
    sheet.box(64, 389, 1112, 2, "#acbdd7");
    sheet.text("قائمة التجهيز", 1165, 480, 49, 700);
    sheet.text(packageTypes[pkg] ?? pkg, 1165, 542, 36, 600, blue);
    sheet.text(`${n + 1} / ${pages}`, 72, 498, 31, 500, slate, 200, true);
    sheet.box(62, 580, 1116, 58);
    sheet.text("المنتج والمواصفات", 1140, 620, 27, 600);
    sheet.text("الموقع", 463, 620, 27, 600);
    sheet.text("القطع", 203, 620, 27, 600);
    const slice = items.slice(n * 6, (n + 1) * 6);
    for (const [i, item] of slice.entries()) {
      const y = 658 + i * 151;
      await sheet.image(item.image, 1032, y, 119);
      sheet.text(item.name, 998, y + 34, 30, 600, ink, 482);
      sheet.text(item.sku, 998, y + 77, 26, 500, slate, 482);
      sheet.text(
        [item.color, item.size].filter(Boolean).join(" · "),
        998,
        y + 115,
        24,
        500,
        slate,
        482,
      );
      sheet.text(item.location ?? "غير محدد", 460, y + 69, 29, 600, ink, 212);
      sheet.text(String(item.pieces), 195, y + 75, 48, 700, blue, 124);
      sheet.box(64, y + 133, 1112, 1, "#c7d7e9");
    }
    sheet.text(`الإجمالي ${items.reduce((acc, r) => acc + r.pieces, 0)} قطعة`, 1165, 1624, 33, 600);
    sheet.text(orderId, 74, 1658, 21, 400, slate, 610, true);
    await sheet.add(doc);
  }
}
