import { useState, type FormEvent } from "react";
import { PackagePlus, Plus, Trash2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useMarket, useChange, valueOf } from "@/lib/commerce-queries";
import { useMe, usePermissions } from "@/lib/auth";
import { amsterdamDayStart } from "@/lib/home-bol-orders";
import { textField, moneyInput } from "@/lib/commerce-ui";
import { euro, type Catalog } from "@/lib/commerce";
import { listingStore } from "@/lib/catalog-view";
import {
  Btn,
  EmptyState,
  IconBtn,
  Jump,
  Notice,
  Panel,
  SearchBox,
  SourceHealth,
  Thumb,
} from "../kit";
import { Field, Input, FormEnd } from "../fields";
import { urlProps } from "../ui-tools";

type Choice = {
  key: string;
  mother: string;
  child: string;
  units: number;
  qty: number;
  price: string;
};
const empty = (): Choice => ({
  key: crypto.randomUUID(),
  mother: "",
  child: "",
  units: 1,
  qty: 1,
  price: "",
});
function OrderItem({
  org,
  catalog,
  choice,
  change,
  remove,
}: {
  org: string;
  catalog: Catalog;
  choice: Choice;
  change: (patch: Partial<Choice>) => void;
  remove: (() => void) | null;
}) {
  const [query, search] = useState("");
  const m = catalog.byId.get(choice.mother);
  const matches = catalog.items
    .filter(
      (row) =>
        row.organization_id === org &&
        row.status === "active" &&
        catalog.keywords(row).includes(query.trim().toLowerCase()),
    )
    .slice(0, 20);
  const children = m
    ? catalog
        .children(m)
        .filter(
          (c) =>
            c.fulfillment === "FBR" &&
            c.mapping_status === "CONFIRMED" &&
            !c.paused &&
            !c.locally_paused,
        )
    : [];
  const child = children.find((c) => c.id === choice.child);
  const update = (patch: Partial<Choice>) => {
    const price =
      child?.price_cents ??
      (m?.base_price_cents == null ? null : m.base_price_cents * (patch.units ?? choice.units));
    change({
      ...patch,
      price: moneyInput(price == null ? null : price * (patch.qty ?? choice.qty)),
    });
  };
  return (
    <div className="order-entry stack">
      <div className="line-up">
        {m ? (
          <div className="item-cell">
            <Thumb src={m.image_url} size={46} />
            <div>
              <b>{m.name}</b>
              <small className="muted">
                {m.sku} · المتاح {catalog.quantity(m)}
              </small>
            </div>
          </div>
        ) : (
          <b>اختر المنتج</b>
        )}
        <div className="controls">
          {m && (
            <Btn onClick={() => change({ mother: "", child: "", units: 1, qty: 1, price: "" })}>
              تغيير المنتج
            </Btn>
          )}
          {remove && (
            <IconBtn title="إزالة البند" onClick={remove}>
              <Trash2 size={16} />
            </IconBtn>
          )}
        </div>
      </div>
      {!m ? (
        <>
          <SearchBox label="اسم الأم أو رقمها أو SKU أو EAN" value={query} change={search} />
          <div className="picker">
            {matches.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() =>
                  change({ mother: item.id, child: "", price: moneyInput(item.base_price_cents) })
                }
              >
                <Thumb src={item.image_url} size={36} />
                <span>
                  <b>{item.name}</b>
                  <small>
                    {item.sku} · {item.platform_code} · المتاح {catalog.quantity(item)}
                  </small>
                </span>
              </button>
            ))}
            {!matches.length && <p>لا يوجد منتج نشط مطابق</p>}
          </div>
        </>
      ) : (
        <div className="fields three">
          <Field label="العرض">
            <select
              value={choice.child}
              onChange={(e) => {
                const c = children.find((r) => r.id === e.target.value);
                const amount =
                  c?.price_cents ??
                  (m.base_price_cents != null
                    ? m.base_price_cents * (c?.pieces_from_mother ?? 1)
                    : null);
                change({
                  child: c?.id ?? "",
                  units: c?.pieces_from_mother ?? 1,
                  price: moneyInput(amount == null ? null : amount * choice.qty),
                });
              }}
            >
              <option value="">من الأم مباشرة</option>
              {children.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.child_sku} · {listingStore(c)} · {c.ean}
                </option>
              ))}
            </select>
          </Field>
          <Input
            label="قطع العرض الواحد"
            min={1}
            required
            type="number"
            disabled={!!child}
            value={choice.units || ""}
            onChange={(e) => update({ units: Number(e.target.value) })}
          />
          <Input
            label="الكمية المطلوبة"
            min={1}
            required
            type="number"
            value={choice.qty || ""}
            onChange={(e) => update({ qty: Number(e.target.value) })}
          />
          <Input
            label="إجمالي البند (€)"
            min={0}
            required
            type="number"
            step=".01"
            value={choice.price}
            onChange={(e) => change({ price: e.target.value })}
          />
          <div className="field">
            <span>للتجهيز</span>
            <strong className={choice.qty * choice.units > catalog.quantity(m) ? "bad" : "good"}>
              {choice.qty * choice.units} {m.kind === "composite" ? "مجموعة" : "قطعة"}
            </strong>
          </div>
        </div>
      )}
    </div>
  );
}
export function ManualOrder() {
  const { data: me } = useMe();
  const { canEdit, allowed } = usePermissions();
  const { catalog, sources } = useMarket();
  const [items, setItems] = useState([empty()]);
  const [ref] = useState(() => `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`);
  const change = useChange();
  const navigate = useNavigate();
  if (!canEdit || !allowed("المنتجات")) return <EmptyState>ليست لديك صلاحية إضافة طلب</EmptyState>;
  const org = me!.orgId;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const date = textField(fd, "due");
    change.run(async () => {
      const result = await valueOf(
        supabase.rpc("create_manual_order", {
          _org: org,
          _data: {
            ref: textField(fd, "ref"),
            customer: textField(fd, "customer"),
            store: textField(fd, "store"),
            ship_by: date
              ? new Date(
                  amsterdamDayStart(new Date(date + "T12:00:00Z"), 1).getTime() - 1,
                ).toISOString()
              : null,
            lines: items.map((x) => ({
              mother_id: x.mother,
              child_id: x.child || null,
              qty: x.qty,
              pieces: x.units,
              amount: Math.round(Number(x.price) * 100),
            })),
          },
        }),
      );
      if (result) void navigate(urlProps("/orders?source=manual&item=" + result));
    }, "تم إنشاء الطلب وحجز القطع");
  };
  const total = items.reduce((s, x) => s + Math.round(Number(x.price) * 100), 0);
  return (
    <div className="stack">
      <SourceHealth sources={sources} />
      <Panel
        title="إضافة طلب يدوي"
        icon={PackagePlus}
        hint={me?.company?.name}
        tools={
          <Jump href="/orders" className="control">
            الطلبات
          </Jump>
        }
      >
        <form className="stack pad" onSubmit={submit}>
          <div className="fields">
            <Input
              dir="ltr"
              name="ref"
              label="رقم الطلب"
              required
              defaultValue={ref}
              maxLength={70}
            />
            <Input name="customer" label="اسم العميل" required maxLength={180} />
            <Input name="store" label="المتجر" defaultValue="يدوي" required />
            <Input name="due" label="آخر يوم للشحن في أمستردام" type="date" />
          </div>
          {items.map((choice) => (
            <OrderItem
              key={choice.key}
              org={org}
              catalog={catalog}
              choice={choice}
              change={(patch) =>
                setItems((prev) => prev.map((x) => (x.key === choice.key ? { ...x, ...patch } : x)))
              }
              remove={
                items.length > 1
                  ? () => setItems((prev) => prev.filter((x) => x.key !== choice.key))
                  : null
              }
            />
          ))}
          <div className="line-up">
            <Btn
              onClick={() => setItems((prev) => [...prev, empty()])}
              disabled={items.length >= 100}
            >
              <Plus size={17} />
              إضافة بند
            </Btn>
            <b className="subtitle">
              الإجمالي <bdi>{euro(total)}</bdi>
            </b>
          </div>
          <Notice>عند حفظ الطلب تُحجز القطع من المتاح. يُخصم الرصيد الفعلي عند الشحن.</Notice>
          <FormEnd
            cancel={() => void navigate({ to: "/orders" })}
            disabled={items.some(
              (x) =>
                !x.mother ||
                !x.price ||
                x.qty * x.units >
                  (catalog.byId.get(x.mother) ? catalog.quantity(catalog.byId.get(x.mother)!) : 0),
            )}
            pending={change.pending}
            label="حفظ الطلب"
          />
        </form>
      </Panel>
    </div>
  );
}
