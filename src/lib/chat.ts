import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useMe, usePermissions, roles } from "./auth";
import { useSource, valueOf } from "./commerce-queries";
export type Contact = Tables<"chat_contacts">;
export type Thread = Tables<"chat_inbox">;
export type Message = Tables<"chat_messages">;

export function useInbox(refresh = 30000) {
  const { data: me } = useMe();
  const { allowed } = usePermissions();
  const inbox = useSource(
    "chat-inbox",
    () =>
      supabase
        .from("chat_inbox")
        .select("*")
        .eq("organization_id", me!.orgId)
        .order("last_at", { ascending: false, nullsFirst: false })
        .order("id"),
    allowed("الدردشة"),
    refresh,
  );
  const threads = inbox.data ?? [];
  const unread = inbox.data?.reduce((sum, t) => sum + (t.unread ?? 0), 0);
  return { inbox, threads, unread };
}
export function identify(t: Thread, userId: string, contacts: Contact[]) {
  const peer = t.user_a === userId ? t.user_b : t.user_a;
  const contact = peer ? contacts.find((c) => c.user_id === peer) : null;
  const name = contact?.name ?? (peer ? "عضو غير متاح" : (t.title ?? ""));
  const info = contact?.role
    ? roles[contact.role]
    : t.kind === "notification"
      ? "تنبيهات النظام"
      : t.kind === "admin"
        ? "إعلانات الشركة"
        : peer
          ? "محادثة خاصة"
          : "مجموعة الشركة";
  return { name, info, contact, peer };
}
export function messageLink(m: Message) {
  if (!m.order_reference || !m.system_key) return "";
  const id = m.system_key.split(":")[1];
  if (!id) return "";
  if (m.source === "return") return "/orders?returnId=" + encodeURIComponent(id);
  const item = m.source === "manual" ? id : m.channel_id + ":" + m.order_reference;
  return "/orders?item=" + encodeURIComponent(item);
}
export function chatTime(date: string | null) {
  if (!date) return "";
  const at = new Date(date);
  const fmt = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    timeZone: "Europe/Amsterdam",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (fmt.format(at) !== fmt.format(new Date())) return fmt.format(at);
  return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
    timeZone: "Europe/Amsterdam",
    hour: "2-digit",
    minute: "2-digit",
  }).format(at);
}

// Keep the same request ID when retrying a submission after connection loss.
export function useChatAction(after?: (id: string) => void) {
  const { data: me } = useMe();
  const client = useQueryClient();
  const recent = useRef<{ key: string; id: string } | null>(null);
  return useMutation({
    mutationFn: async ({ event, data }: { event: string; data: Record<string, Json> }) => {
      const key = JSON.stringify([me!.orgId, event, data]);
      if (recent.current?.key !== key) recent.current = { key, id: crypto.randomUUID() };
      const id = await valueOf(
        supabase.rpc("chat_action", {
          _org: me!.orgId,
          _event: event,
          _data: { ...data, request_id: recent.current.id },
        }),
      );
      if (!id) throw new Error("تعذّر تثبيت الرسالة");
      recent.current = null;
      return id;
    },
    onSuccess: async (id) => {
      await client.invalidateQueries({
        predicate: (q) => q.queryKey[0] === "commerce" && String(q.queryKey[4]).startsWith("chat-"),
      });
      after?.(id);
    },
    onError: (e) => toast.error(e.message),
  });
}
