import { useState, useRef, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Bell, Megaphone, Pin, PinOff, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe, usePermissions } from "@/lib/auth";
import {
  useChatAction,
  chatTime,
  identify,
  messageLink,
  type Thread,
  type Contact,
} from "@/lib/chat";
import { useSource, valueOf } from "@/lib/commerce-queries";
import { roleTone } from "@/lib/people";
import { tone } from "./ui-tools";
import { Composer } from "./chat-editor";
import { EmptyState, Jump, IconBtn, SearchBox, SourceHealth } from "./kit";

export function ChatAvatar({
  thread,
  name,
  contact,
}: {
  thread: Thread;
  name: string;
  contact: Contact | null | undefined;
}) {
  const Icon = thread.kind === "admin" ? Megaphone : thread.kind === "notification" ? Bell : Users;
  return (
    <span
      className="chat-avatar"
      style={tone(
        contact?.role
          ? roleTone[contact.role]
          : thread.kind === "admin"
            ? "violet"
            : thread.kind === "notification"
              ? "red"
              : "teal",
      )}
    >
      {thread.user_a ? name[0] : <Icon size={20} />}
    </span>
  );
}
export function ChatRoom({
  thread,
  contacts,
  pinned,
  create,
  back,
  opened,
}: {
  thread: Thread;
  contacts: Contact[];
  pinned: Thread | undefined;
  create: () => void;
  back: () => void;
  opened: boolean;
}) {
  const { data: me } = useMe();
  const { isAdmin } = usePermissions();
  const { name, contact, info, peer } = identify(thread, me!.id, contacts);
  const client = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
  const [query, search] = useState("");
  const [show, toggle] = useState(false);
  const [limit, extend] = useState(60);
  const pin = useChatAction();
  const id = thread.id!,
    org = me!.orgId;
  const messages = useQuery({
    queryKey: ["commerce", me!.id, org, me!.companies, "chat-body", id, limit, query],
    queryFn: async () => {
      let request = supabase
        .from("chat_messages")
        .select("*")
        .eq("organization_id", org)
        .eq("thread_id", id)
        .order("seq", { ascending: false });
      if (query.trim())
        request = request.ilike("body", "%" + query.trim().replace(/[\\_%]/g, "\\$&") + "%");
      const data = await valueOf(request.limit(limit + 1));
      return { older: (data?.length ?? 0) > limit, rows: (data ?? []).slice(0, limit).reverse() };
    },
    refetchInterval: 6000,
    retry: 1,
  });
  const pinId = pinned?.pinned_id;
  const pinnedMessage = useSource(
    "chat-pinned-" + pinId,
    () => supabase.from("chat_messages").select("body").eq("id", pinId!).eq("organization_id", org),
    !!pinId,
  );
  const rows = messages.data?.rows ?? [];
  const latest = rows.at(-1);
  const latestId = latest?.id;
  const canPost = thread.kind === "team" ? !peer || !!contact : thread.kind === "admin" && isAdmin;
  useEffect(() => {
    if (!query && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [latestId, query]);
  useEffect(() => {
    if (!opened || query || !latestId || !thread.unread || document.hidden) return;
    void valueOf(
      supabase.rpc("chat_action", {
        _org: org,
        _event: "read",
        _data: { thread_id: id, message_id: latestId },
      }),
    )
      .then(() => client.invalidateQueries({ predicate: (q) => q.queryKey[4] === "chat-inbox" }))
      .catch(() => toast.error("تعذّر تحديث حالة القراءة"));
  }, [opened, query, id, latestId, thread.unread, client, org]);
  return (
    <section className="panel chat-room">
      <div className="chat-heading">
        <div className="line-up">
          <span className="chat-back">
            <IconBtn title="قائمة المحادثات" onClick={back}>
              <ArrowRight size={19} />
            </IconBtn>
          </span>
          <ChatAvatar name={name} contact={contact} thread={thread} />
          <div>
            <h2>{name}</h2>
            <small className="muted">
              {info}
              {contact?.last_seen_at && " · آخر نشاط " + chatTime(contact.last_seen_at)}
            </small>
          </div>
        </div>
        <IconBtn
          title="بحث بالرسائل"
          onClick={() => {
            toggle(!show);
            search("");
          }}
        >
          <Search size={19} />
        </IconBtn>
      </div>
      {show && (
        <div className="chat-search">
          <SearchBox label="بحث بنص الرسالة" value={query} change={search} />
        </div>
      )}
      {pinId && pinnedMessage.data?.[0] && (
        <aside className="chat-pinned">
          <Pin size={16} />
          <div>
            <b>رسالة إدارة عامة مثبّتة</b>
            <p>{pinnedMessage.data[0].body}</p>
          </div>
        </aside>
      )}
      <div className="chat-log" ref={ref} role="log" aria-label="الرسائل">
        <SourceHealth sources={[messages, pinnedMessage]} />
        {messages.data?.older && (
          <button className="text-btn" onClick={() => extend(limit + 60)}>
            رسائل أقدم
          </button>
        )}
        {messages.data && !rows.length && (
          <EmptyState>{query ? "لا توجد رسائل مطابقة" : "لا توجد رسائل بعد"}</EmptyState>
        )}
        {rows.map((msg) => {
          const mine = msg.sender_id === me?.id;
          const author = contacts.find((c) => c.user_id === msg.sender_id);
          const href = messageLink(msg);
          const isPin = msg.id === pinId;
          return (
            <article className={`message${mine ? " mine" : href ? " order-msg" : ""}`} key={msg.id}>
              {!mine && msg.sender_id && !peer && <strong>{author?.name ?? "عضو سابق"}</strong>}
              {href && <Bell size={16} />}
              <p dir="auto">{msg.body}</p>
              {href && (
                <Jump className="text-btn" href={href}>
                  {msg.source === "return" ? "عرض المرتجع" : "عرض تفاصيل الطلب"}
                </Jump>
              )}
              <footer>
                <time dateTime={msg.created_at}>{chatTime(msg.created_at)}</time>
                {isAdmin && thread.kind === "admin" && (
                  <IconBtn
                    title={isPin ? "إلغاء التثبيت" : "تثبيت الرسالة"}
                    disabled={pin.isPending}
                    onClick={() =>
                      pin.mutate({
                        event: isPin ? "unpin" : "pin",
                        data: { thread_id: id, message_id: msg.id },
                      })
                    }
                  >
                    {isPin ? <PinOff size={16} /> : <Pin size={16} />}
                  </IconBtn>
                )}
              </footer>
            </article>
          );
        })}
      </div>
      {canPost ? (
        <Composer id={id} name={name} create={create} />
      ) : (
        <div className="chat-compose muted">هذه المحادثة للقراءة فقط</div>
      )}
    </section>
  );
}
