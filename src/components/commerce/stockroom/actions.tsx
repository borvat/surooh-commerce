import { useState, useRef } from "react";
import { ScanBarcode } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { Mother, Offer } from "@/lib/commerce";
import { textField } from "@/lib/commerce-ui";
import { useChange, valueOf } from "@/lib/commerce-queries";
import { scanMatches, type Place, type Warehouse, type Count } from "@/lib/stockroom";
import { Field, Input, FormEnd } from "../fields";
import { Btn, Modal, Notice, Thumb } from "../kit";

const titles = {
  warehouse: "إضافة مستودع",
  location: "إضافة موقع تخزين",
  count: "جرد بالباركود",
  move: "نقل موقع المنتج",
  approve: "اعتماد وتصحيح الجرد",
  reject: "رفض نتيجة الجرد",
};
export type Work = { type: keyof typeof titles; m?: Mother; count?: Count };
export function Operation({
  task,
  products,
  org,
  offers,
  locations,
  warehouses,
  close,
}: {
  task: Work;
  products: Mother[];
  org: string;
  offers: Offer[];
  locations: Place[];
  warehouses: Warehouse[];
  close: () => void;
}) {
  const { type } = task;
  const [requestId] = useState(() => crypto.randomUUID()),
    change = useChange();
  const [selected, select] = useState(task.m);
  const [scan, input] = useState(""),
    [barcode, setBarcode] = useState(
      task.m?.internal_barcode || task.m?.sku || task.m?.platform_code || "",
    );
  const [quantity, qty] = useState(""),
    [last, hint] = useState("");
  const [place, choose] = useState("");
  const target = locations.find((l) => l.id === place);
  const reader = useRef<HTMLInputElement>(null);
  const n = Number(quantity);
  function read() {
    const code = scan.trim(),
      matches = scanMatches(products, offers, code);
    if (matches.length !== 1) {
      toast.error(
        matches.length ? "الباركود مشترك. امسح رمز الأمية المحدد." : "لم يُعثر على باركود مطابق",
      );
      return;
    }
    const { m, pieces } = matches[0]!;
    if (selected && m.id !== selected.id) {
      toast.error("احفظ جرد المنتج الأول قبل الانتقال إلى منتج آخر");
      return;
    }
    select(m);
    setBarcode(code);
    qty(String(n + pieces));
    input("");
    hint("أضيف " + pieces + " قطعة من الرمز " + code);
    reader.current?.focus();
  }
  return (
    <Modal title={titles[type]} open close={close}>
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault();
          if (type === "count" && scan.trim()) {
            read();
            return;
          }
          const fd = new FormData(e.currentTarget);
          change.run(
            async () => {
              const data: Record<string, Json> = { request_id: requestId };
              for (const name of fd.keys()) data[name] = textField(fd, name);
              if (type === "location") data["cold"] = fd.has("cold");
              if (type === "count") {
                data["counted_qty"] = n;
                data["barcode"] = barcode;
              }
              if (type === "move") {
                data["confirm"] = true;
                data["location_id"] = place;
              }
              if (task.count) data["count_id"] = task.count.id;
              if (selected) {
                data["mother_id"] = selected.id;
                data["version"] = selected.updated_at;
                data["system_qty"] = selected.on_hand;
              }
              await valueOf(
                supabase.rpc("inventory_action", { _org: org, _event: type, _data: data }),
              );
              close();
            },
            type === "count" && n !== selected?.on_hand
              ? "حُفظ فرق الجرد بانتظار الاعتماد"
              : "تم تسجيل العملية",
          );
        }}
      >
        {type === "count" && (
          <>
            <div className="wide toolbar stock-scan">
              <Input
                label="الباركود أو SKU أو رقم الأمية"
                value={scan}
                onChange={(e) => input(e.target.value)}
                ref={reader}
                autoFocus
                dir="ltr"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    read();
                  }
                }}
              />
              <Btn onClick={read} disabled={!scan.trim()}>
                <ScanBarcode size={17} />
                إضافة المسح
              </Btn>
            </div>
            {last && (
              <small className="wide good" role="status">
                {last}
              </small>
            )}
            {!selected && (
              <Field label="أو اختيار الأمية يدويًا" wide>
                <select
                  value=""
                  onChange={(e) => {
                    const m = products.find((x) => x.id === e.target.value);
                    select(m);
                    setBarcode(m?.platform_code ?? "");
                  }}
                >
                  <option value="">اختر المنتج</option>
                  {products.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.sku}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </>
        )}
        {selected && (
          <div className="item-cell wide">
            <Thumb size={65} src={selected.image_url} />
            <div>
              <b>{selected.name}</b>
              <small>
                {selected.sku} · {selected.warehouse_location ?? "بلا موقع"}
              </small>
            </div>
          </div>
        )}
        {type === "count" && selected && (
          <>
            <Input
              label="العدد الفعلي شامل المحجوز"
              min={0}
              required
              type="number"
              value={quantity}
              onChange={(e) => qty(e.target.value)}
            />
            <div className="field">
              <span>العدد المسجّل</span>
              <strong>
                {selected.on_hand} قطعة · {selected.reserved} محجوزة
              </strong>
            </div>
            {quantity !== "" && (
              <div className="wide">
                <Notice color={n !== selected.on_hand ? "amber" : "green"}>
                  {n === selected.on_hand
                    ? "مطابق للرصيد"
                    : `فرق الجرد ${n - selected.on_hand} قطعة، بانتظار مراجعة المشرف قبل تصحيح الرصيد.`}
                </Notice>
              </div>
            )}
            <Input label="ملاحظة الجرد" name="reason" wide maxLength={300} />
          </>
        )}
        {task.count && (
          <>
            <div className="wide">
              <Notice color="amber">
                العدد عند الجرد {task.count.system_qty} · الفعلي {task.count.counted_qty} · الفرق{" "}
                {task.count.variance}
              </Notice>
            </div>
            <Input label="سبب القرار" required name="reason" wide maxLength={300} />
          </>
        )}
        {type === "move" && (
          <>
            <Field label="الموقع الجديد" wide>
              <select required value={place} onChange={(e) => choose(e.target.value)}>
                <option value="">اختر الموقع</option>
                {locations
                  .filter((l) => l.id !== selected?.warehouse_location_id)
                  .map((l) => (
                    <option value={l.id} key={l.id}>
                      {l.code} · {l.name ?? warehouses.find((w) => w.id === l.warehouse_id)?.name}
                    </option>
                  ))}
              </select>
            </Field>
            {target && (
              <div className="wide">
                <Notice>
                  تأكيد نقل {selected?.name} من {selected?.warehouse_location ?? "موقع غير محدد"}{" "}
                  إلى <bdi>{target.code}</bdi> دون تغيير الكمية.
                </Notice>
              </div>
            )}
          </>
        )}
        {(type === "location" || type === "warehouse") && (
          <>
            {type === "location" && (
              <Field label="المستودع" wide>
                <select required name="warehouse_id">
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Input
              label={type === "warehouse" ? "رمز المستودع" : "رمز الموقع"}
              name="code"
              dir="ltr"
              required
              placeholder={type === "warehouse" ? "WH1" : "A-01-03"}
            />
            <Input label="الاسم" required name="name" />
            {type === "location" && (
              <>
                <Input name="zone" label="المنطقة" placeholder="A" />
                <Input name="rack" label="الرف" placeholder="A-01" />
                <Input name="barcode" label="باركود الموقع" dir="ltr" />
                <label className="line-up">
                  <input name="cold" type="checkbox" />
                  تخزين بارد
                </label>
              </>
            )}
          </>
        )}
        <FormEnd
          cancel={close}
          disabled={type === "count" && !selected}
          pending={change.pending}
          label={
            type === "count"
              ? "تسجيل الجرد"
              : type === "move"
                ? "تأكيد النقل"
                : type === "approve"
                  ? "اعتماد التصحيح"
                  : type === "reject"
                    ? "تأكيد الرفض"
                    : "حفظ"
          }
        />
      </form>
    </Modal>
  );
}
