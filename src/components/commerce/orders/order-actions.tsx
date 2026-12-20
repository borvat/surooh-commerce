import { useState, type FormEvent } from "react";
import { Package, Mailbox, Truck, ChevronLeft } from "lucide-react";
import type { Sale, Line } from "@/lib/commerce";
import { useChange, valueOf } from "@/lib/commerce-queries";
import { packageTypes, packRows, possibleTasks, taskLabels, type Task } from "@/lib/order-view";
import { usePermissions } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { Btn, Modal, Notice, Pill, Thumb } from "../kit";
import { download } from "../ui-tools";
import { FormEnd, Input } from "../fields";
import type { Json } from "@/integrations/supabase/types";

type Props = { orders: Sale[]; lines: Line[]; onDone?: () => void };
export function OrderActions({ orders, lines, onDone }: Props) {
  const { canOperate, isAdmin } = usePermissions();
  const [task, setTask] = useState<Task | null>(null);
  if (!orders.length || !canOperate) return null;
  if (new Set(orders.map((o) => o.org)).size > 1)
    return <span className="bad">حدّد طلبات شركة واحدة</span>;
  const choices = possibleTasks(orders[0]!).filter(
    (action) =>
      orders.every((o) => possibleTasks(o).includes(action)) &&
      (action !== "retry" || isAdmin) &&
      (orders.length === 1 || !["retry", "tracking", "returned", "local_label"].includes(action)),
  );
  return (
    <div className="controls">
      {choices.map((action, i) => (
        <Btn
          key={action}
          onClick={() => setTask(action)}
          variant={action === "cancelled" ? "secondary" : i === 0 ? "primary" : "secondary"}
        >
          {taskLabels[action]}
        </Btn>
      ))}
      {!choices.length && orders.length > 1 && (
        <span className="muted">اختر طلبات في المرحلة نفسها</span>
      )}
      {task && (
        <TaskDialog
          key={task}
          orders={orders}
          lines={lines}
          action={task}
          close={() => setTask(null)}
          done={() => {
            setTask(null);
            onDone?.();
          }}
        />
      )}
    </div>
  );
}
function TaskDialog({
  orders,
  lines,
  action,
  close,
  done,
}: Props & { action: Task; close: () => void; done: () => void }) {
  const [pkg, setPkg] = useState("");
  const [outcome, setOutcome] = useState("");
  const change = useChange();
  const creating = action === "confirmed" || action === "local_label";
  const printing = ["print", "awaiting_shipment", "local_label"].includes(action);
  const first = orders[0]!;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const tracking = String(data.get("tracking") ?? "").trim();
    const options: Record<string, Json> = {};
    if (tracking) options["tracking_code"] = tracking;
    if (pkg) options["package_type"] = pkg;
    if (outcome) options["outcome"] = outcome;
    change.run(
      async () => {
        if (!orders.every((o) => possibleTasks(o).includes(action)))
          throw new Error("تغيّرت حالة الطلب. أعد فتحه قبل الإجراء");
        const file = printing
          ? await (await import("@/lib/documents")).makePackingFile(orders, lines, pkg || undefined)
          : null;
        if (action === "retry")
          await valueOf(
            supabase.rpc("retry_retail_reservation", {
              _org: first.org,
              _record: first.record!.id,
            }),
          );
        else if (action === "tracking" || action === "local_label") {
          await valueOf(
            supabase.rpc("shipping_details", {
              _org: first.org,
              _order: first.workflow!.id,
              _options: options,
            }),
          );
        } else if (action !== "print") {
          await valueOf(
            supabase.rpc("progress_orders", {
              _org: first.org,
              _orders: orders.map((o) => o.workflow!.id),
              _stage: action,
              _options: options,
            }),
          );
        }
        if (file)
          download(
            "packing-" + (orders.length === 1 ? first.ref : orders.length) + ".pdf",
            file,
            "application/pdf",
          );
        done();
      },
      printing ? "تم تجهيز ملف الطباعة" : "تم حفظ حالة الطلب",
    );
  };
  return (
    <Modal open close={close} title={taskLabels[action]}>
      <form className="stack" onSubmit={submit}>
        <p>
          {orders.length > 1
            ? `عدد الطلبات المحددة ${orders.length}`
            : `طلب ${first.ref} · ${first.store}`}
        </p>
        {creating && (
          <Fieldset label="اختر نوع التغليف" options={packageTypes} value={pkg} change={setPkg} />
        )}
        {action === "returned" && (
          <Fieldset
            label="نتيجة فحص كامل الطلب عند الوصول"
            options={{ restock: "صالح · إعادة إلى المخزون", dispose: "تالف · تسجيل إتلاف" }}
            value={outcome}
            change={setOutcome}
          />
        )}
        {(creating || printing) && (
          <Notice>
            سيُجهّز المستودع بطاقة داخلية وقائمة بالقطع النهائية. يتطلب ملصق الشحن الرسمي تفعيل
            الربط الخارجي.
          </Notice>
        )}
        {(action === "tracking" || (action === "shipped" && orders.length === 1)) && (
          <Input
            label="كود التتبع"
            name="tracking"
            dir="ltr"
            defaultValue={first.workflow?.tracking_code ?? ""}
            required={action === "tracking"}
            maxLength={96}
            hint={
              action === "shipped" ? "إذا تُرك فارغًا يظهر الطلب ضمن الطلبات التي تحتاج كودًا." : ""
            }
          />
        )}
        {action === "cancelled" && (
          <Notice color="amber">يُحرّر الحجز عن كل القطع المخصصة للطلبات المحددة.</Notice>
        )}
        {action === "shipped" && (
          <Notice>
            سيُخصم الرصيد المحجوز من المخزون الفعلي. لن يُرسل إشعار إلى أي جهة خارجية.
          </Notice>
        )}
        {action === "retry" && (
          <Notice color="amber">
            {first.record?.inventory_note ?? "تأكد من الربط قبل إعادة المطابقة"}
          </Notice>
        )}
        {action === "awaiting_shipment" && (
          <p>يتضمن ملف PDF واحد جميع الطلبات المحددة. تنتقل بعد التجهيز إلى انتظار الشحن.</p>
        )}
        <div className="picker document-preview">
          {orders.map((o) => (
            <div key={o.id}>
              <bdi>{o.ref}</bdi> ·{" "}
              {packageTypes[o.workflow?.package_type ?? ""] ?? packageTypes[pkg] ?? o.store}
              {packRows(lines.filter((l) => l.workflow_id === o.workflow?.id)).map((item, i) => (
                <div className="item-cell" key={i}>
                  <Thumb src={item.image} size={38} />
                  <div>
                    <b>
                      {item.pieces} × {item.name}
                    </b>
                    <small>
                      {[item.sku, item.color, item.size, item.location].filter(Boolean).join(" · ")}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
        <FormEnd
          pending={change.pending}
          disabled={(creating && !pkg) || (action === "returned" && !outcome)}
          cancel={close}
          label={printing ? "تنزيل PDF" : "تأكيد"}
        />
      </form>
    </Modal>
  );
}
function Fieldset({
  label,
  options,
  value,
  change,
}: {
  label: string;
  options: Record<string, string>;
  value: string;
  change: (v: string) => void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="picker">
        {Object.entries(options).map(([v, name]) => (
          <label key={v}>
            <input
              type="radio"
              name="choice"
              value={v}
              checked={value === v}
              onChange={() => change(v)}
            />
            {v === "pakket" ? (
              <Package size={18} />
            ) : v === "brievenbus" ? (
              <Mailbox size={18} />
            ) : null}
            {name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
export function OrderTracking({ order, code }: { order: Sale; code?: string | null | undefined }) {
  if (order.stage === "delivered") return <Pill color="green">تم التسليم</Pill>;
  if (order.stage !== "shipped") return null;
  return code ? (
    <span className="on-route">
      <Truck size={16} />
      بالطريق <bdi>{code}</bdi>
    </span>
  ) : (
    <Pill color="amber">بلا كود شحن</Pill>
  );
}
