import { createFileRoute } from "@tanstack/react-router";
import { useFilters } from "@/lib/commerce-ui";
import { OrderList } from "@/components/commerce/orders/order-list";
import { ManualOrder } from "@/components/commerce/orders/manual-order";
import { BestReport } from "@/components/commerce/orders/best-report";
export const Route = createFileRoute("/_authenticated/order-flow")({
  head: () => ({ meta: [{ title: "تجهيز الطلبات · منصتي" }] }),
  component: OrderFlow,
});
function OrderFlow() {
  const { get } = useFilters();
  const section = get("section");
  return section === "best" ? (
    <BestReport />
  ) : section === "new" ? (
    <ManualOrder />
  ) : (
    <OrderList flow />
  );
}
