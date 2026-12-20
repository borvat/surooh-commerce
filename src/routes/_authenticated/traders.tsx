import { createFileRoute } from "@tanstack/react-router";
import { Traders } from "@/components/commerce/traders";
export const Route = createFileRoute("/_authenticated/traders")({
  head: () => ({ meta: [{ title: "التجار والمشتريات · سروح كومرسي" }] }),
  component: Traders,
});
