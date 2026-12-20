import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { usePermissions } from "@/lib/auth";
import { useMarket } from "@/lib/commerce-queries";
import { useFilters } from "@/lib/commerce-ui";
import { catalogView, type CatalogDialog } from "@/lib/catalog-view";
import { EmptyState, Jump, SourceHealth } from "@/components/commerce/kit";
import { ProductTable } from "@/components/commerce/catalog/product-table";
import { ProductCard } from "@/components/commerce/catalog/product-card";
import { ProductDialog } from "@/components/commerce/catalog/product-dialog";

export const Route = createFileRoute("/_authenticated/mothers")({
  head: () => ({ meta: [{ title: "المنتجات والأمّيات · منصتي" }] }),
  component: MothersPage,
});
function MothersPage() {
  const market = useMarket();
  const { catalog, mothers, parts, offers, sales } = market;
  const view = useMemo(() => catalogView(catalog, sales.all), [catalog, sales]);
  const filters = useFilters();
  const item = filters.get("item");
  const current = view.byId.get(item);
  const { canEdit } = usePermissions();
  const [selected, set] = useState<CatalogDialog | null>(null);
  const dialog: CatalogDialog | null =
    selected ?? (canEdit && !item && filters.get("new") === "1" ? { action: "create" } : null);
  function open(value: CatalogDialog | null) {
    set(value);
    if (filters.get("new")) filters.update({ new: "" });
  }
  const salesReady = !!(
    market.channels.data &&
    market.records.data &&
    market.orders.data &&
    market.lines.data
  );
  const ready = !!(mothers.data && offers.data && parts.data);
  return (
    <div className="stack">
      <SourceHealth sources={market.sources} />
      {ready ? (
        item ? (
          current ? (
            <ProductCard
              key={current.m.id}
              product={current}
              catalog={catalog}
              salesReady={salesReady}
              open={open}
            />
          ) : (
            <EmptyState
              action={
                <Jump href="/mothers" className="control">
                  جميع المنتجات
                </Jump>
              }
            >
              {catalog.byId.get(item)?.status === "retired"
                ? "حُفظت الأم القديمة في سجل النقل"
                : "المنتج غير متاح ضمن نطاقك"}
            </EmptyState>
          )
        ) : (
          <ProductTable rows={view.rows} open={open} salesReady={salesReady} />
        )
      ) : null}
      {dialog && (
        <ProductDialog key={dialog.action} action={dialog} catalog={catalog} open={open} />
      )}
    </div>
  );
}
