import { createFileRoute } from "@tanstack/react-router";
import { StorePage } from "@/components/commerce/shops";
export const Route = createFileRoute("/_authenticated/store")({
  head: () => ({ meta: [{ title: "تسجيل المتجر · سروح كومرسي" }] }),
  component: StorePage,
});
