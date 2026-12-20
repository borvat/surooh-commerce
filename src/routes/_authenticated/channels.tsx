import { createFileRoute } from "@tanstack/react-router";
import { Channels } from "@/components/commerce/shops";
export const Route = createFileRoute("/_authenticated/channels")({
  head: () => ({ meta: [{ title: "القنوات · سروح كومرسي" }] }),
  component: Channels,
});
