import { CirclePause, Ellipsis, Eye, Link2, PackageOpen, Pencil, Play, Unlink } from "lucide-react";
import { usePermissions } from "@/lib/auth";
import { euro, numberLabel as num, type Offer } from "@/lib/commerce";
import { listingQty, listingStore, type CatalogDialog, type Product } from "@/lib/catalog-view";
import { CopyText, IconBtn, Jump, Pill, Thumb } from "../kit";
import { useFilters } from "@/lib/commerce-ui";

export function ProductStatus({ row }: { row: Product }) {
  const { flags, available } = row;
  return (
    <div className="status-list">
      {flags["paused"] ? (
        <Pill>موقوف</Pill>
      ) : available === 0 ? (
        <Pill color="red">صفر</Pill>
      ) : (
        <Pill color="green">نشط</Pill>
      )}
      {flags["bundle"] && (
        <Pill dot={false} color="violet">
          أمية مجمعة
        </Pill>
      )}
      {flags["review"] && (
        <Pill dot={false} color="amber">
          لازم مراجعة
        </Pill>
      )}
      {flags["red"] && (
        <Pill dot={false} color="red">
          هامش منخفض
        </Pill>
      )}
    </div>
  );
}
export function ProductActions({
  row,
  open,
}: {
  row: Product;
  open: (action: CatalogDialog) => void;
}) {
  const f = useFilters();
  const { canEdit } = usePermissions();
  return (
    <div className="actions">
      <IconBtn title={`خيارات ${row.m.sku}`} onClick={() => open({ action: "menu", product: row })}>
        <Ellipsis size={18} />
      </IconBtn>
      <Jump href={f.href({ item: row.m.id })} title="عرض المنتج" className="icon-btn">
        <Eye size={16} />
      </Jump>
      {canEdit && (
        <IconBtn title="تعديل المنتج" onClick={() => open({ action: "edit", product: row })}>
          <Pencil size={16} />
        </IconBtn>
      )}
    </div>
  );
}
export function OfferRows({
  row,
  items,
  open,
}: {
  row: Product;
  items: Offer[];
  open: (action: CatalogDialog) => void;
}) {
  const { canEdit } = usePermissions();
  return (
    <div className="scroller">
      <table className="data subrows">
        <thead>
          <tr>
            {[
              "#",
              "الصورة",
              "القناة / الحساب",
              "EAN والباركود",
              "اسم المنتج الفرعي",
              "SKU",
              "القطع",
              "السعر",
              "الكمية",
              "الحالة",
              "إجراءات",
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((c, i) => {
            const paused = c.paused || c.locally_paused;
            const qty = listingQty(c, row.available);
            const child = (action: CatalogDialog["action"]) => () =>
              open({ action, product: row, offer: c });
            return (
              <tr key={c.id}>
                <td>{i + 1}</td>
                <td>
                  <Thumb size={43} src={c.bol_image_url ?? row.image} />
                </td>
                <td>
                  <span className="inline-store">
                    {c.channel_id && <span className="bolt">bol</span>}
                    {listingStore(c)}
                  </span>
                  <small className="muted">
                    {c.seller_account} · {c.fulfillment}
                  </small>
                </td>
                <td>
                  {c.ean ? (
                    <CopyText value={c.ean} />
                  ) : canEdit ? (
                    <button type="button" className="text-btn" onClick={child("barcode")}>
                      إكمال الباركود
                    </button>
                  ) : (
                    "غير مسجل"
                  )}
                </td>
                <td>
                  <div className="child-name">{c.bol_name ?? row.m.name}</div>
                </td>
                <td>
                  <bdi>{c.child_sku ?? "—"}</bdi>
                </td>
                <td>{c.pieces_from_mother}</td>
                <td>
                  <bdi>{euro(c.price_cents)}</bdi>
                  {c.quoted_price_cents === c.price_cents && c.quoted_commission_cents != null && (
                    <small className="muted block">
                      عمولة تقديرية <bdi>{euro(c.quoted_commission_cents)}</bdi>
                    </small>
                  )}
                </td>
                <td>
                  <Pill color="blue" dot={false}>
                    {qty == null ? "—" : num(qty)}
                  </Pill>
                </td>
                <td>
                  {paused || row.flags["paused"] ? (
                    <Pill>موقوف</Pill>
                  ) : c.mapping_status !== "CONFIRMED" ? (
                    <Pill color="amber">قيد المراجعة</Pill>
                  ) : qty == null ? (
                    <Pill color="amber">غير مثبت</Pill>
                  ) : qty === 0 ? (
                    <Pill color="red">نافد</Pill>
                  ) : (
                    <Pill color="green">نشط</Pill>
                  )}
                </td>
                <td>
                  {canEdit ? (
                    <div className="actions">
                      <IconBtn
                        title={paused ? "تفعيل البيع محليًا" : "إيقاف بيع هذا المنتج"}
                        onClick={child("pause")}
                      >
                        {paused ? <Play size={16} /> : <CirclePause size={17} />}
                      </IconBtn>
                      <IconBtn title="تعديل عدد القطع" onClick={child("pack")}>
                        <PackageOpen size={16} />
                      </IconBtn>
                      <IconBtn title="إزالته من الأمية" onClick={child("detach")}>
                        <Unlink size={16} />
                      </IconBtn>
                    </div>
                  ) : (
                    <Link2 size={16} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
