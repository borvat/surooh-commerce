import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bell, CheckCheck, Megaphone, MessagesSquare, Plus, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe, usePermissions } from "@/lib/auth";
import { useFilters } from "@/lib/commerce-ui";
import { useSource } from "@/lib/commerce-queries";
import { chatTime, identify, useInbox } from "@/lib/chat";
import { Btn, EmptyState, IconBtn, SearchBox, SourceHealth, Stat } from "@/components/commerce/kit";
import { ChatRoom, ChatAvatar } from "@/components/commerce/chat-room";
import { NewChat } from "@/components/commerce/chat-editor";

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [{ title: "الدردشة والرسائل · منصتي" }] }),
  component: ChatPage,
});
function ChatPage() {
  const { data: me } = useMe();
  const { isAdmin } = usePermissions();
  const { inbox, threads, unread } = useInbox(7000);
  const directory = useSource("chat-contacts", () =>
    supabase.from("chat_contacts").select("*").eq("organization_id", me!.orgId).order("user_id"),
  );
  const contacts = directory.data ?? [];
  const others = contacts.filter((c) => c.user_id !== me?.id);
  const f = useFilters();
  const [newChat, launch] = useState("");
  const id = f.get("thread");
  const filter = f.get("filter", "all");
  const search = f.get("search").trim().toLowerCase();
  const items = threads.map((t) => ({ thread: t, ...identify(t, me!.id, contacts) }));
  const shown = items.filter(({ thread: t, name, contact, info }) => {
    if (search && ![name, info, t.body ?? ""].join(" ").toLowerCase().includes(search))
      return false;
    if (filter === "unread") return !!t.unread;
    if (filter === "warehouse") return contact?.role === "warehouse";
    if (filter === "staff")
      return contact?.role === "ops" || contact?.role === "admin" || contact?.role === "owner";
    return filter === "all" || filter === t.kind;
  });
  const current = id ? threads.find((t) => t.id === id) : shown[0]?.thread;
  const pinned = threads.find((t) => t.pinned_id);
  const select = (key: string) => () =>
    f.update({ filter: key === "all" ? "" : key, thread: "", search: "" });
  const choose = (key: string) => {
    launch("");
    f.update({ thread: key, filter: "", search: "" }, false);
  };
  const count = (kind: string) => inbox.data?.filter((t) => t.kind === kind).length ?? "—";
  const options = [
    ["all", "الكل"],
    ["warehouse", "المستودع"],
    ["staff", "المشرف والبائعين"],
    ["admin", "رسائل الإدارة"],
    ["notification", "إشعارات الطلبات والتنبيهات"],
  ];
  return (
    <div className="stack">
      <SourceHealth sources={[inbox, directory]} />
      <div className="stats">
        <Stat
          title="إجمالي المحادثات"
          value={inbox.data?.length ?? "—"}
          icon={MessagesSquare}
          foot="محادثات الشركة"
          onClick={select("all")}
        />
        <Stat
          title="رسائل غير مقروءة"
          value={unread ?? "—"}
          icon={CheckCheck}
          color="green"
          foot="تحتاج متابعة"
          onClick={select("unread")}
          active={filter === "unread"}
        />
        <Stat
          title="رسائل الإدارة العامة"
          value={count("admin")}
          icon={Megaphone}
          color="amber"
          foot="محادثات الإدارة"
          onClick={select("admin")}
          active={filter === "admin"}
        />
        <Stat
          title="إشعارات الطلبات"
          value={
            inbox.data
              ? threads
                  .filter((t) => t.kind === "notification")
                  .reduce((n, t) => n + (t.unread ?? 0), 0)
              : "—"
          }
          icon={Bell}
          color="red"
          foot="تنبيهات جديدة"
          onClick={select("notification")}
          active={filter === "notification"}
        />
        <Stat
          title="جهات الاتصال"
          value={directory.data ? others.length : "—"}
          icon={Users}
          color="violet"
          foot="أعضاء نشطون"
          onClick={() => launch("direct")}
        />
      </div>
      <div className={`chat-grid${id ? " chatting" : ""}`}>
        <section className="panel chat-list">
          <div className="chat-search">
            <IconBtn title="بدء محادثة" onClick={() => launch("direct")}>
              <Plus size={19} />
            </IconBtn>
            <SearchBox
              label="ابحث بالمحادثات…"
              value={f.get("search")}
              change={(search) => f.update({ search, thread: "" })}
            />
          </div>
          <div className="chips">
            {options.map(([key, label]) => (
              <button type="button" key={key} aria-pressed={filter === key} onClick={select(key!)}>
                {label}
                {key === "all" && <b>{inbox.data?.length ?? "—"}</b>}
              </button>
            ))}
          </div>
          <div className="chat-threads">
            {inbox.data && !shown.length && (
              <EmptyState
                action={
                  <Btn
                    onClick={() => launch(filter === "admin" && isAdmin ? "broadcast" : "direct")}
                  >
                    محادثة جديدة
                  </Btn>
                }
              >
                {filter === "unread" ? "قرأت كل الرسائل" : "لا توجد محادثات مطابقة"}
              </EmptyState>
            )}
            {shown.map(({ thread: t, name, contact, info }) => (
              <button
                className="chat-preview"
                key={t.id}
                aria-pressed={t.id === current?.id}
                onClick={() => f.update({ thread: t.id! }, false)}
              >
                <ChatAvatar name={name} contact={contact} thread={t} />
                <span>
                  <strong>{name}</strong>
                  <small>{info}</small>
                  <small>{t.body ?? "لا توجد رسائل بعد"}</small>
                </span>
                <span>
                  <time>{chatTime(t.last_at)}</time>
                  {!!t.unread && <b>{t.unread}</b>}
                </span>
              </button>
            ))}
          </div>
          <button className="text-btn" onClick={select("all")}>
            عرض كل المحادثات
          </button>
        </section>
        {current ? (
          <ChatRoom
            key={current.id}
            opened={!!id}
            thread={current}
            contacts={contacts}
            create={() => launch("direct")}
            back={() => f.update({ thread: "" })}
            pinned={pinned}
          />
        ) : (
          <div className="panel chat-room">
            <EmptyState
              action={
                <Btn variant="primary" onClick={() => launch("direct")}>
                  <Plus size={17} />
                  محادثة جديدة
                </Btn>
              }
            >
              {id ? "هذه المحادثة غير متاحة" : "اختر محادثة أو ابدأ رسالة مع فريقك"}
            </EmptyState>
          </div>
        )}
      </div>
      {newChat && (
        <NewChat defaultTab={newChat} contacts={others} close={() => launch("")} choose={choose} />
      )}
    </div>
  );
}
