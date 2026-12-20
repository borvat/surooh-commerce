import { createFileRoute } from "@tanstack/react-router";
import { OrderList } from "@/components/commerce/orders/order-list";
export const Route = createFileRoute("/_authenticated/orders")({
  head: () => ({ meta: [{ title: "الطلبات · منصتي" }] }),
  component: OrderList,
});
