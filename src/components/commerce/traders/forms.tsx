import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { useChange, valueOf } from "@/lib/commerce-queries";
import { euro, type Mother, type Price } from "@/lib/commerce";
import { textField, numeric, moneyInput } from "@/lib/commerce-ui";
import { civilDay } from "@/lib/order-view";
import {
  sumLines,
  invoiceCSV,
  billLines,
  type SupplyLine,
  type Bill,
  type Supplier,
  type Purchase,
  latestPrices,
  supplyMethods,
} from "@/lib/suppliers";
import { Field, Input, FormEnd } from "../fields";
import { Btn, IconBtn, Modal, Notice, FileExport } from "../kit";

const titles = {
  supplier: "بيانات التاجر",
  link: "تسجيل سعر شراء",
  order: "طلب شراء جديد",
  invoice: "تسجيل فاتورة تاجر",
  receive: "تأكيد استلام البضاعة",
  payment: "تسجيل دفعة سابقة",
};
export type VendorAction = {
  mode: keyof typeof titles;
  bill?: Bill;
  po?: Purchase;
  mother?: string;
};
function readAttachment(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("تعذر قراءة الملف"));
    reader.readAsDataURL(file);
  });
}
function Details({ v }: { v: Supplier | undefined }) {
  return (
    <>
      <Input required label="اسم التاجر" name="name" defaultValue={v?.name} />
      <Input label="المالك أو المسؤول" name="contact_name" defaultValue={v?.contact_name ?? ""} />
      <Input label="نوع التاجر" name="category" defaultValue={v?.category ?? ""} />
      <Input label="رقم الهاتف" name="phone" type="tel" dir="ltr" defaultValue={v?.phone ?? ""} />
      <Input
        label="البريد الإلكتروني"
        name="email"
        type="email"
        dir="ltr"
        defaultValue={v?.email ?? ""}
      />
      <Input label="الرقم الضريبي" name="vat_number" dir="ltr" defaultValue={v?.vat_number ?? ""} />
      <Input label="الدولة" name="country" defaultValue={v?.country ?? ""} />
      <Input label="المدينة" name="city" defaultValue={v?.city ?? ""} />
      <Input label="العنوان" wide name="address" defaultValue={v?.address ?? ""} />
      <Input label="شروط الدفع" name="payment_terms" defaultValue={v?.payment_terms ?? ""} />
      <Input
        label="مهلة التوريد بالأيام"
        type="number"
        min={0}
        name="lead_time_days"
        defaultValue={v?.lead_time_days ?? ""}
      />
    </>
  );
}
export function SupplyForm({
  action,
  v,
  org,
  products,
  prices,
  close,
  saved,
}: {
  action: VendorAction;
  v: Supplier | undefined;
  org: string;
  products: Mother[];
  prices: Price[];
  close: () => void;
  saved: (id: string) => void;
}) {
  const { mode, po, bill } = action,
    change = useChange();
  const [requestId] = useState(() => crypto.randomUUID());
  const known = latestPrices(prices.filter((p) => p.supplier_id === v?.id));
  const defaults = (id = "") => {
    const price = known.find((p) => p.mother_id === id);
    return {
      mother_id: id,
      quantity: 1,
      unit_price_cents: price?.unit_price_cents ?? 0,
      shipping_type: price?.shipping_type ?? "pakket",
    };
  };
  const [lines, set] = useState<SupplyLine[]>(() => [
    po
      ? {
          ...defaults(po.mother_id ?? ""),
          quantity: po.quantity ?? 1,
          unit_price_cents: po.unit_price_cents ?? 0,
        }
      : defaults(action.mother),
  ]);
  const [file, attach] = useState<File | null>(null),
    [busy, wait] = useState(false);
  const [revision, key] = useState(0);
  const hasLines = ["order", "link", "invoice"].includes(mode);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    change.run(
      async () => {
        const data: Record<string, Json> = { supplier_id: v?.id ?? null, request_id: requestId };
        for (const name of form.keys()) data[name] = textField(form, name);
        if (hasLines) {
          if (lines.some((l) => l.unit_price_cents <= 0)) throw new Error("أدخل سعر الشراء");
          if (new Set(lines.map((l) => l.mother_id)).size !== lines.length)
            throw new Error("اجمع كميات الصنف نفسه في بند واحد");
          data["lines"] = lines;
        }
        if (mode === "invoice") {
          data["total_cents"] = sumLines(lines);
          if (file) {
            data["attachment"] = await readAttachment(file);
            data["file_name"] = file.name;
          }
          if (po) data["purchase_id"] = po.id;
        }
        if (bill) data["invoice_id"] = bill.id;
        if (mode === "payment") data["amount_cents"] = numeric(form, "amount_cents", 100);
        if (mode === "receive") data["confirm"] = true;
        const id = await valueOf(
          supabase.rpc("supplier_action", { _org: org, _event: mode, _data: data }),
        );
        if (id) saved(id);
        close();
      },
      mode === "order"
        ? "تم حفظ الطلب دون إرسال"
        : mode === "invoice"
          ? "سُجّلت الفاتورة. الاستلام خطوة مستقلة"
          : "تم الحفظ",
    );
  };
  async function upload(f: File | undefined) {
    attach(null);
    if (!f) return;
    wait(true);
    try {
      if (
        f.size > 2 * 1024 * 1024 ||
        !f.size ||
        !["image/png", "image/jpeg", "text/csv", "application/pdf"].includes(f.type)
      )
        throw new Error("اختر ملف PDF أو CSV أو صورة صالحة حتى 2 ميغابايت");
      if (f.type === "text/csv") {
        const parsed = invoiceCSV(await f.text(), products);
        set(parsed);
        key((n) => n + 1);
      }
      attach(f);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ملف غير صالح");
    } finally {
      wait(false);
    }
  }
  return (
    <Modal title={titles[mode]} open close={close}>
      <form className="fields" onSubmit={submit}>
        {mode === "supplier" ? (
          <Details v={v} />
        ) : (
          <div className="wide">
            <b>{v?.name}</b>
            {po && <> · {po.reference}</>}
            {bill && <> · {bill.invoice_number}</>}
          </div>
        )}
        {mode === "order" && (
          <>
            <Input
              label="مرجع الطلب"
              name="reference"
              placeholder="يُولّد تلقائيًا إن تُرك فارغًا"
            />
            <Input label="موعد التسليم المتوقع" name="expected_at" type="date" />
            <div className="wide">
              <Notice>
                يُحفظ الطلب للمراجعة دون شراء أو إرسال. تقدر تراجع نصه وبيانات المستلم من سجل
                الطلبات.
              </Notice>
            </div>
          </>
        )}
        {mode === "invoice" && (
          <>
            <Input label="رقم الفاتورة" name="reference" required maxLength={100} />
            <Input label="تاريخ الاستحقاق" name="due_date" type="date" />
            <Field
              label="إرفاق الفاتورة"
              wide
              hint="يُقرأ CSV تلقائيًا. مع PDF أو صورة، ثبّت البنود يدويًا قبل الحفظ."
            >
              <input
                type="file"
                accept=".csv,.pdf,.png,.jpeg,.jpg"
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </Field>
            <div className="toolbar wide">
              <span>{file?.name ?? "دون مرفق"}</span>
              <FileExport
                name="invoice-template"
                headers={["sku", "quantity", "unit_price", "shipping_type"]}
                rows={[[products[0]?.sku ?? "SKU", 1, 1, "pakket"]]}
              >
                قالب CSV
              </FileExport>
            </div>
          </>
        )}
        {hasLines &&
          lines.map((l, i) => {
            const previous = known.find((p) => p.mother_id === l.mother_id);
            function edit(data: Partial<SupplyLine>) {
              set((rows) => rows.map((entry, j) => (i === j ? { ...entry, ...data } : entry)));
            }
            return (
              <div key={i + "-" + revision} className="supply-line wide fields">
                <Field label="المنتج الأم" wide>
                  <select
                    required
                    value={l.mother_id}
                    disabled={!!po}
                    onChange={(e) => edit(defaults(e.target.value))}
                  >
                    <option value="">اختر المنتج</option>
                    {products.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.platform_code} · {m.sku}
                      </option>
                    ))}
                  </select>
                </Field>
                <Input
                  label="الكمية"
                  type="number"
                  required
                  min={mode === "link" ? 0 : 1}
                  readOnly={!!po}
                  value={l.quantity || ""}
                  onChange={(e) => edit({ quantity: Number(e.target.value) })}
                />
                <Input
                  key={l.mother_id}
                  label="سعر شراء القطعة (€)"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  defaultValue={l.unit_price_cents ? moneyInput(l.unit_price_cents) : ""}
                  onChange={(e) =>
                    edit({ unit_price_cents: Math.round(Number(e.target.value) * 100) })
                  }
                />
                <Field label="التغليف">
                  <select
                    value={l.shipping_type}
                    onChange={(e) => edit({ shipping_type: e.target.value })}
                  >
                    {Object.entries(supplyMethods).map(([v, n]) => (
                      <option key={v} value={v}>
                        {n}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="toolbar">
                  <b>{euro(l.quantity * l.unit_price_cents)}</b>
                  {lines.length > 1 && (
                    <IconBtn
                      title="إزالة بند"
                      onClick={() => set((x) => x.filter((_, idx) => idx !== i))}
                    >
                      <Trash2 size={17} />
                    </IconBtn>
                  )}
                </div>
                {previous && previous.unit_price_cents !== l.unit_price_cents && (
                  <div className="wide">
                    <Notice color="amber">
                      تغيّر سعر القطعة عن آخر شراء · {euro(previous.unit_price_cents)}
                    </Notice>
                  </div>
                )}
              </div>
            );
          })}
        {mode === "invoice" && (
          <div className="wide toolbar">
            {!po && (
              <Btn
                onClick={() => set((old) => [...old, defaults()])}
                disabled={lines.length >= 100}
              >
                <Plus size={16} />
                إضافة بند
              </Btn>
            )}
            <b>إجمالي الفاتورة · {euro(sumLines(lines))}</b>
          </div>
        )}
        {mode === "link" && (
          <div className="wide">
            <Notice>
              يُسجّل السعر والكمية السابقة دون زيادة الرصيد. سجّل فاتورة واستلامًا لإضافة بضاعة
              جديدة.
            </Notice>
          </div>
        )}
        {mode === "payment" && bill && (
          <>
            <Input
              name="amount_cents"
              label="المبلغ (€)"
              type="number"
              min="0.01"
              max={moneyInput(bill.total_cents - bill.paid_cents)}
              required
              step="0.01"
            />
            <Input
              name="paid_at"
              label="تاريخ السداد"
              type="date"
              max={civilDay(new Date().toISOString())}
              defaultValue={civilDay(new Date().toISOString())}
              required
            />
            <Input name="note" label="رقم الإيصال أو ملاحظة" wide maxLength={300} />
            <div className="wide">
              <Notice>
                المتبقي {euro(bill.total_cents - bill.paid_cents)}. هذا توثيق لسداد سابق فقط ولا
                ينفّذ أي تحويل.
              </Notice>
            </div>
          </>
        )}
        {mode === "receive" && bill && (
          <div className="wide stack">
            <Notice color="amber">
              بعد التأكيد سيزيد رصيد المنتجات بالكميات التالية. تأكّد من الاستلام الفعلي قبل
              التسجيل.
            </Notice>
            {billLines(bill).map((l) => (
              <div key={l.mother_id} className="toolbar">
                <b>{l.name}</b>
                <span>{l.quantity} قطعة</span>
              </div>
            ))}
          </div>
        )}
        <FormEnd
          cancel={close}
          pending={busy || change.pending}
          label={
            mode === "receive"
              ? "تأكيد الاستلام"
              : mode === "order"
                ? "حفظ الطلب"
                : mode === "invoice"
                  ? "تثبيت الفاتورة"
                  : "حفظ التغييرات"
          }
        />
      </form>
    </Modal>
  );
}
