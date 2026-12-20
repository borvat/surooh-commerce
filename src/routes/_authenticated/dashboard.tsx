import { createFileRoute } from "@tanstack/react-router";
import { HomeApproved } from "@/components/app/home-approved";
export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "لوحة اليوم · منصتي" }] }),
  component: HomeApproved,
});
