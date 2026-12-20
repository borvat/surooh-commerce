import { useState, type FormEvent } from "react";
import { CirclePause, Link2, PackageOpen, Pencil, Plus, Store } from "lucide-react";
import type { Json } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/lib/auth";
import { useChange, valueOf } from "@/lib/commerce-queries";
import { moneyField, numeric, textField, useFilters } from "@/lib/commerce-ui";
import { listingStore, type CatalogDialog } from "@/lib/catalog-view";
import type { Catalog } from "@/lib/commerce";
import { Btn, Jump, Modal, Notice, SearchBox, Thumb } from "../kit";
import { FormEnd, Input } from "../fields";
import { ProductForm } from "./product-form";

type Props = {
  catalog: Catalog;
  action: CatalogDialog;
  open: (action: CatalogDialog | null) => void;
};
export function ProductDialog({ action, catalog, open }: Props) {
  const { product, offer, part, action: mode } = action;
  const p = product!;
  const m = product?.m;
  const { canEdit, isAdmin, allowed } = usePermissions();
  const f = useFilters();
  const change = useChange();
  const close = () => open(null);
  const [requestId] = useState(() => crypto.randomUUID());
  const [query, search] = useState("");
  const [choice, choose] = useState("");
  const [ack, setAck] = useState(false);
  const [correction, correct] = useState(false);
  if (mode === "create")
    return (
      <Modal open close={close} title="إضافة منتج">
        <ProductForm close={close} />
      </Modal>
    );
  if (!m) return null;
  if (mode === "edit")
    return (
      <Modal open close={close} title="تعديل المنتج">
        <ProductForm product={p} close={close} />
      </Modal>
    );
  const pause = offer?.paused || offer?.locally_paused;
  const titles: Record<string, string> = {
    status: p.flags["paused"] ? "تفعيل الأمية" : "إيقاف الأمية",
    bundle: "ربطها مع غيرها كبندل",
    link: "إضافة منتج فرعي",
    pack: offer ? "تعديل عدد القطع" : "إضافة متغير باكيت",
    pause: pause ? "تفعيل البيع محليًا" : "إيقاف بيع هذا المنتج",
    detach: "إزالة من الأمية",
    barcode: "إكمال الباركود",
    unbundle_part: "فك المكوّن",
  };
  if (mode === "menu")
    return (
      <Modal open close={close} title={m.name}>
        {p.reasons.length > 0 && (
          <Notice color="amber">
            <b>لازم مراجعة</b>
            <p>{p.reasons.join(" · ")}</p>
          </Notice>
        )}
        <div className="picker">
          {canEdit && (
            <>
              <button type="button" onClick={() => open({ action: "edit", product: p })}>
                <Pencil size={17} />
                تعديل البيانات
              </button>
              <button type="button" onClick={() => open({ action: "bundle", product: p })}>
                <Link2 size={17} />
                {titles["bundle"]}
              </button>
              <button type="button" onClick={() => open({ action: "link", product: p })}>
                <Plus size={17} />
                {titles["link"]}
              </button>
              <button type="button" onClick={() => open({ action: "pack", product: p })}>
                <PackageOpen size={17} />
                {titles["pack"]}
              </button>
              <button type="button" onClick={() => open({ action: "status", product: p })}>
                <CirclePause size={17} />
                {titles["status"]}
              </button>
            </>
          )}
          {allowed("التجار") && m.kind !== "composite" && (
            <Jump href={"/traders?mother=" + m.id} className="control">
              <Store size={17} />
              سعر الشراء والتاجر
            </Jump>
          )}
          <Jump href={f.href({ item: m.id })} className="control">
            بطاقة الأمية
          </Jump>
        </div>
      </Modal>
    );
  const key = query.trim().toLowerCase();
  const source = key
    ? catalog.items.find(
        (o) => o.organization_id === m.organization_id && o.platform_code?.toLowerCase() === key,
      )
    : null;
  const choices = source
    ? catalog.children(source)
    : (catalog.byEan.get(key) ?? []).filter((c) => c.organization_id === m.organization_id);
  const child = offer ?? choices.find((c) => c.id === choice);
  const origin = child?.mother_id ? catalog.byId.get(child.mother_id) : null;
  const moving = origin != null && origin.id !== m.id;
  const last = moving && catalog.children(origin).length === 1;
  const parts =
    mode === "bundle" && key
      ? catalog.items
          .filter(
            (c) =>
              c.id !== m.id &&
              c.organization_id === m.organization_id &&
              c.kind === "standard" &&
              c.status === "active" &&
              catalog.keywords(c).includes(key),
          )
          .slice(0, 20)
      : [];
  const component = part ?? parts.find((c) => c.id === choice);
  const linking = mode === "link" || mode === "pack";
  const free = linking && !child && !choices.length && /^\d{8,14}$/.test(key) && !/^0+$/.test(key);
  const blocked =
    mode === "bundle" &&
    m.kind === "standard" &&
    (m.on_hand > 0 || m.reserved > 0 || !!catalog.parents.get(m.id)?.length);
  const code = component?.id;
  const disabled =
    blocked || (linking && !child && !free) || (moving && !ack) || (mode === "bundle" && !code);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (disabled) return;
    const data = new FormData(e.currentTarget);
    const payload: Record<string, Json> = {
      request_id: requestId,
      id: m.id,
      updated_at: m.updated_at,
    };
    if (mode === "bundle" || linking) payload["pieces"] = numeric(data, "pieces");
    if (mode === "status") payload["status"] = p.flags["paused"] ? "active" : "paused";
    if (mode === "pause") payload["paused"] = !pause;
    if (mode === "barcode") payload["ean"] = textField(data, "ean");
    if (code) payload["component_id"] = code;
    if (child) {
      payload["child_id"] = child.id;
      payload["from_id"] = child.mother_id;
      payload["confirm"] = ack;
      payload["keep_history"] = ack;
    }
    if (free) {
      payload["ean"] = key;
      payload["seller_account"] = textField(data, "seller");
      payload["price_cents"] = moneyField(data, "price");
    }
    if (mode === "detach" && correction) {
      payload["correction"] = numeric(data, "correction");
      payload["reason"] = textField(data, "reason");
    }
    change.run(
      async () => {
        const result = await valueOf(
          supabase.rpc("catalog_action", {
            _org: m.organization_id,
            _action: linking ? "link" : mode,
            _data: payload,
          }),
        );
        close();
        if (result && mode === "detach") f.update({ item: result }, false);
      },
      mode === "detach" ? "تم إنشاء أمية جديدة وتسجيل فك الارتباط" : "تم حفظ التغيير محليًا",
    );
  };
  return (
    <Modal open close={close} title={titles[mode] ?? "خيارات المنتج"}>
      <form onSubmit={submit} className="stack">
        <div className="item-cell">
          <Thumb src={p.image} />
          <div>
            <b>{m.name}</b>
            <small className="muted">
              {m.platform_code} · {m.sku}
            </small>
          </div>
        </div>
        {linking && !offer && (
          <>
            <SearchBox
              value={query}
              change={(v) => {
                search(v);
                choose("");
                setAck(false);
              }}
              label="أدخل EAN أو رقم المنصة"
            />
            {choices.length > 0 ? (
              <div className="picker">
                {choices.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    aria-pressed={choice === c.id}
                    onClick={() => {
                      choose(c.id);
                      setAck(false);
                    }}
                  >
                    <Thumb size={32} src={c.bol_image_url} />
                    <span>
                      {c.bol_name ?? c.child_sku}
                      <small>
                        {listingStore(c)} · {c.fulfillment} · {c.ean ?? "بلا باركود"} ·{" "}
                        {c.pieces_from_mother} قطعة
                      </small>
                    </span>
                  </button>
                ))}
              </div>
            ) : free ? (
              <>
                <Notice>الباركود جديد. سيُحفظ كعرض يدوي محلي.</Notice>
                <div className="fields">
                  <Input label="حساب العرض" name="seller" defaultValue="يدوي" required />
                  <Input label="سعر العرض (€)" type="number" step=".01" min="0" name="price" />
                </div>
              </>
            ) : (
              key && (
                <p className="muted">أدخل رقم منصة كاملًا أو باركود صالحًا من 8 إلى 14 رقمًا.</p>
              )
            )}
            {moving && (
              <>
                <Notice color="amber">
                  <b>
                    العرض مرتبط حاليًا بـ {origin.name} · {origin.platform_code}
                  </b>
                  <p>
                    {last
                      ? `هذا آخر ولد. ستتوقف الأم السابقة ويُحفظ رصيدها (${origin.on_hand}) في سجلها دون إضافته تلقائيًا للأم الجديدة.`
                      : "سينتقل هذا العرض فقط وتبقى العروض الأخرى مع أمّها."}
                  </p>
                </Notice>
                <label className="checkbox">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  أؤكد نقل العرض مع حفظ سجل الأم السابقة
                </label>
              </>
            )}
          </>
        )}
        {mode === "bundle" &&
          (blocked ? (
            <Notice color="amber">
              يجب تسوية رصيد الأم وإزالة حجوزاتها وارتباطها كمكوّن قبل تحويلها إلى مجمّعة.
            </Notice>
          ) : (
            <>
              {m.kind === "standard" && (
                <Notice color="amber">
                  ستُستمد كمية المجمّعة من المكوّنات. ستحتفظ الأم بالاسم والأكواد، وتتوقف أسعارها
                  وأرصدتها المستقلة.
                </Notice>
              )}
              {!part && (
                <>
                  <SearchBox
                    label="اسم أو رقم المنتج المكوّن"
                    value={query}
                    change={(v) => {
                      search(v);
                      choose("");
                    }}
                  />
                  <div className="picker">
                    {parts.map((c) => (
                      <button
                        type="button"
                        key={c.id}
                        aria-pressed={choice === c.id}
                        onClick={() => choose(c.id)}
                      >
                        <Thumb size={36} src={c.image_url} />
                        {c.name} · {c.platform_code} · المتاح {catalog.quantity(c)}
                      </button>
                    ))}
                    {key && !parts.length && <p>لا يوجد مكوّن مطابق</p>}
                  </div>
                </>
              )}
              {part && <b>{part.name}</b>}
            </>
          ))}
        {offer && (
          <b>
            {offer.bol_name ?? offer.child_sku} · {offer.ean}
          </b>
        )}
        {(linking || (mode === "bundle" && !blocked)) && (
          <Input
            key={choice}
            type="number"
            name="pieces"
            label="عدد القطع في الوحدة"
            min={mode === "pack" && !offer ? 2 : 1}
            max={100000}
            required
            defaultValue={
              child?.pieces_from_mother ??
              catalog.components(m).find((r) => r.component_mother_id === code)?.qty_per_unit ??
              (mode === "pack" ? 2 : 1)
            }
          />
        )}
        {mode === "barcode" && (
          <Input name="ean" label="EAN / الباركود" required pattern="[0-9]{8,14}" />
        )}
        {mode === "detach" && (
          <>
            <Notice color="amber">
              سيتحوّل العرض إلى أمية برقم منصة وSKU جديدين. يُحفظ تاريخ الأم الحالية وتبقى الطلبات
              المسجلة على تركيبتها الأصلية.
            </Notice>
            {isAdmin && m.kind === "standard" && (
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={correction}
                  onChange={(e) => correct(e.target.checked)}
                />
                سجّل تصحيح نقص موثّق على الأم الحالية
              </label>
            )}
            {correction && (
              <div className="fields">
                <Input type="number" name="correction" label="القطع المستعادة" min="1" required />
                <Input name="reason" label="سبب التصحيح ومرجعه" required />
              </div>
            )}
          </>
        )}
        {mode === "unbundle_part" && (
          <p>سيُفك المكوّن {component?.name} وتُعاد حساب الكمية المتاحة للطلبات الجديدة.</p>
        )}
        {(mode === "pause" || mode === "status") && (
          <Notice>
            التغيير محلي. ستبقى البيانات والتاريخ محفوظين ولن تُرسل أي عملية إلى المنصة.
          </Notice>
        )}
        <FormEnd pending={change.pending} disabled={disabled} cancel={close} label="تأكيد" />
      </form>
    </Modal>
  );
}
