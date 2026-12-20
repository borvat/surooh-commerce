import { useState, type FormEvent } from "react";
import { Check, Minus, Plus, UserRound } from "lucide-react";
import type { Json } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions, useMe } from "@/lib/auth";
import { useChange, useSource, valueOf } from "@/lib/commerce-queries";
import { euro } from "@/lib/commerce";
import { moneyField, moneyInput, numeric, textField, useFilters } from "@/lib/commerce-ui";
import type { Product } from "@/lib/catalog-view";
import { Btn, CopyText, IconBtn, Jump, Notice, SourceHealth } from "../kit";
import { Field, Input, ImageUpload } from "../fields";

export function ProductForm({
  product,
  close,
  formId = "create-mother",
  standalone = true,
  locked = false,
}: {
  product?: Product;
  close: () => void;
  formId?: string;
  standalone?: boolean;
  locked?: boolean;
}) {
  const m = product?.m;
  const { data: me } = useMe();
  const { isAdmin, allowed } = usePermissions();
  const change = useChange();
  const f = useFilters();
  const [requestId] = useState(() => crypto.randomUUID());
  const [quantity, qty] = useState(String(m?.on_hand ?? 0));
  const [photo, upload] = useState<string | null>();
  const suppliers = useSource(
    "supplier-names",
    () => supabase.from("suppliers").select("id,name,organization_id").order("id"),
    allowed("التجار"),
  );
  const org = m?.organization_id ?? me!.orgId;
  const places = useSource(
    "locations",
    () => supabase.from("warehouse_locations").select("*").order("code").order("id"),
    allowed("المستودع"),
  );
  const companies = suppliers.data?.filter((s) => s.organization_id === org);
  const bundle = m?.kind === "composite";
  const noLink = m && m.on_hand === 0 && (!m.supplier_id || m.purchase_price_cents == null);
  const blockQty = locked || (!!m && (!isAdmin || !!noLink));
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (locked) return;
    if (change.pending) return;
    const fd = new FormData(e.currentTarget);
    const payload: Record<string, Json> = {
      request_id: requestId,
      name: textField(fd, "name"),
      sku: textField(fd, "sku"),
    };
    if (m) {
      payload["id"] = m.id;
      payload["updated_at"] = m.updated_at;
    }
    if (photo !== undefined) payload["image_url"] = photo;
    if (!bundle) {
      for (const k of ["warehouse_location", "color", "size_label", "brand", "category"])
        payload[k] = textField(fd, k);
      for (const k of ["base_price_cents", "commission_cents", "shipping_cents"])
        payload[k] = moneyField(fd, k);
      payload["weight_grams"] = numeric(fd, "kg", 1000);
      payload["reorder_point"] = numeric(fd, "reorder_point");
      if (!blockQty) payload["on_hand"] = numeric(fd, "on_hand");
    }
    if (!m) {
      payload["ean"] = textField(fd, "ean");
      payload["supplier_id"] = textField(fd, "supplier");
      payload["purchase_price_cents"] = moneyField(fd, "purchase");
    }
    change.run(
      async () => {
        const id = await valueOf(
          supabase.rpc("catalog_action", {
            _org: org,
            _action: m ? "edit" : "create",
            _data: payload,
          }),
        );
        close();
        if (id && !m) f.update({ item: id, new: "" }, false);
      },
      m ? "تم حفظ بطاقة المنتج" : "تم إنشاء الأم والعرض الفرعي",
    );
  };
  return (
    <form id={formId} onSubmit={submit} className="stack">
      <SourceHealth sources={[suppliers]} />
      <div className={standalone ? "stack" : locked ? "product-info snapshot" : "product-info"}>
        <div className="product-photo">
          <ImageUpload
            src={photo === undefined ? product?.image : photo}
            {...(!locked && !bundle ? { onChange: upload } : {})}
            size={standalone ? 86 : bundle ? 164 : 242}
          />
          {!standalone && <small>صورة المنتج الرئيسي</small>}
        </div>
        <div className="stack">
          <div className="fields">
            <Input
              name="name"
              disabled={locked}
              label="اسم المنتج"
              required
              maxLength={360}
              defaultValue={m?.name}
            />
            <Input
              name="sku"
              dir="ltr"
              disabled={locked}
              label="SKU"
              required
              maxLength={96}
              defaultValue={m?.sku}
            />
            {!m && (
              <>
                <Input
                  name="ean"
                  label="EAN / الباركود"
                  dir="ltr"
                  pattern="[0-9]{8,14}"
                  hint="يمكن إكمال الباركود لاحقًا"
                />
                <Field label="التاجر">
                  <select name="supplier">
                    <option value="">من دون تاجر</option>
                    {companies?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            )}
          </div>
          {!bundle && (
            <div className="fields three">
              <Field
                label="المخزون الفعلي"
                hint={m && `المتاح ${product?.available} · محجوز ${m.reserved}`}
              >
                <div className="stepper">
                  <IconBtn
                    title="زيادة قطعة"
                    disabled={blockQty}
                    onClick={() => qty(String(Number(quantity) + 1))}
                  >
                    <Plus size={16} />
                  </IconBtn>
                  <input
                    aria-label="المخزون الفعلي"
                    name="on_hand"
                    type="number"
                    disabled={blockQty}
                    min={m?.reserved ?? 0}
                    max={2147483647}
                    required
                    value={quantity}
                    onChange={(e) => qty(e.target.value)}
                  />
                  <IconBtn
                    title="إنقاص قطعة"
                    disabled={blockQty || Number(quantity) <= (m?.reserved ?? 0)}
                    onClick={() => qty(String(Number(quantity) - 1))}
                  >
                    <Minus size={16} />
                  </IconBtn>
                </div>
              </Field>
              {m ? (
                <div className="field">
                  <span>التكلفة (€)</span>
                  {allowed("التجار") ? (
                    <Jump className="control secondary" href={"/traders?mother=" + m.id}>
                      <UserRound size={15} />
                      <bdi>{euro(m.purchase_price_cents)}</bdi>
                    </Jump>
                  ) : (
                    <span className="entry">{euro(m.purchase_price_cents)}</span>
                  )}
                </div>
              ) : (
                <Input name="purchase" label="سعر الشراء (€)" type="number" min="0" step=".01" />
              )}
              <Input
                label="سعر البيع الأساسي (€)"
                type="number"
                disabled={locked}
                min="0"
                step=".01"
                name="base_price_cents"
                defaultValue={moneyInput(m?.base_price_cents)}
              />
              {m ? (
                <div className="field">
                  <span>موقع التخزين</span>
                  <input
                    type="hidden"
                    name="warehouse_location"
                    value={m.warehouse_location ?? ""}
                  />
                  {allowed("المستودع") && m.organization_id === me?.orgId ? (
                    <Jump
                      className="control secondary"
                      href={"/warehouse?section=move&item=" + m.id}
                    >
                      {m.warehouse_location ?? "اختيار موقع"}
                    </Jump>
                  ) : (
                    <span className="entry">{m.warehouse_location ?? "—"}</span>
                  )}
                </div>
              ) : (
                <Field label="موقع التخزين">
                  <select name="warehouse_location">
                    <option value="">دون موقع</option>
                    {places.data
                      ?.filter((p) => p.organization_id === org && p.active)
                      .map((p) => (
                        <option key={p.id} value={p.code}>
                          {p.code} · {p.name}
                        </option>
                      ))}
                  </select>
                </Field>
              )}
              <Input label="اللون" name="color" disabled={locked} defaultValue={m?.color ?? ""} />
              <Input
                label="الوزن (كغ)"
                type="number"
                name="kg"
                disabled={locked}
                step=".001"
                min="0"
                defaultValue={m?.weight_grams != null ? m.weight_grams / 1000 : ""}
              />
              <Input
                label="المقاس"
                name="size_label"
                disabled={locked}
                defaultValue={m?.size_label ?? ""}
              />
              <Input
                label="العلامة التجارية"
                name="brand"
                disabled={locked}
                defaultValue={m?.brand ?? ""}
              />
              <Input
                label="التصنيف"
                name="category"
                disabled={locked}
                defaultValue={m?.category ?? ""}
              />
              <Input
                label="حد إعادة الطلب"
                name="reorder_point"
                disabled={locked}
                type="number"
                min="0"
                defaultValue={m?.reorder_point ?? 0}
              />
              <Input
                label="الشحن (€)"
                name="shipping_cents"
                disabled={locked}
                type="number"
                min="0"
                step=".01"
                defaultValue={moneyInput(m?.shipping_cents)}
              />
              <Input
                label="العمولة (€)"
                name="commission_cents"
                disabled={locked}
                type="number"
                min="0"
                step=".01"
                defaultValue={moneyInput(m?.commission_cents)}
              />
            </div>
          )}
          {bundle && product && (
            <div className="bundle-facts">
              <div>
                <small>عدد المجموعات الكاملة</small>
                <b>{product.available}</b>
              </div>
              <div>
                <small>المنتجات الفرعية</small>
                <b>{product.children.filter((c) => c.pieces_from_mother === 1).length}</b>
              </div>
              <div>
                <small>متغيرات الباكيتات</small>
                <b>{product.children.filter((c) => c.pieces_from_mother > 1).length}</b>
              </div>
            </div>
          )}
          {m && (
            <div className="controls muted">
              {standalone && <CopyText value={m.platform_code} />}
              {!bundle && m.supplier_id && (
                <span>{companies?.find((s) => s.id === m.supplier_id)?.name}</span>
              )}
            </div>
          )}
        </div>
      </div>
      {noLink && !bundle && (
        <Notice
          color="amber"
          action={
            allowed("التجار") ? (
              <Jump href={"/traders?mother=" + m.id} className="control">
                ربط التاجر
              </Jump>
            ) : null
          }
        >
          اربط التاجر وسعر الشراء قبل زيادة الكمية.
        </Notice>
      )}
      {standalone && (
        <div className="form-end">
          <Btn type="submit" variant="primary" disabled={change.pending}>
            <Check size={17} />
            {m ? "حفظ التغييرات" : "إنشاء المنتج"}
          </Btn>
          <Btn onClick={close}>إلغاء</Btn>
        </div>
      )}
    </form>
  );
}
