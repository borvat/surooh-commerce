import { createFileRoute } from "@tanstack/react-router";
import { SyncControlCenter } from "@/components/app/sync-control-center";

export const Route = createFileRoute("/_authenticated/sync-control")({
  head: () => ({ meta: [{ title: "مركز التحكم بالمزامنة · Surooh" }] }),
  component: SyncControlCenter,
});
