import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Page, Card, Tag } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMe } from "@/lib/auth";

const db = supabase as unknown as {
  rpc: (n: string) => Promise<{ data: string | null; error: { message: string } | null }>;
  from: (t: string) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};
type Row = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export const Route = createFileRoute("/_authenticated/chat")({
  head: () => ({ meta: [{ title: "الدردشة ورسائل الإدارة · QNAN" }] }),
  component: ChatPage,
});

function ChatPage() {
  const qc = useQueryClient();
  const me = useMe();
  const [threadId, setThreadId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("team");
  const [body, setBody] = useState("");
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["chat"],
    refetchInterval: 15000,
    queryFn: async () => {
      const { data: orgId, error } = await db.rpc("current_org_id");
      if (error) throw new Error(error.message);
      const [t, m] = await Promise.all([
        db
          .from("chat_threads")
          .select("*")
          .eq("organization_id", orgId)
          .order("created_at", { ascending: false }),
        db
          .from("chat_messages")
          .select("*")
          .eq("organization_id", orgId)
          .order("created_at")
          .limit(1000),
      ]);
      if (t.error) throw new Error(t.error.message);
      return {
        orgId: orgId as string,
        threads: (t.data ?? []) as Row[],
        messages: (m.data ?? []) as Row[],
      };
    },
  });
  const run = useMutation({
    mutationFn: async (fn: () => Promise<void>) => fn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat"] }),
    onError: (e: Error) => toast.error(e.message),
  });
  const threads = (q.data?.threads ?? []).filter(
    (t) => !search || t.title.toLowerCase().includes(search.toLowerCase()),
  );
  const active = threadId ?? threads[0]?.id;
  const messages = (q.data?.messages ?? []).filter((m) => m.thread_id === active);
  return (
    <Page
      title="الدردشة ورسائل الإدارة"
      intro="محادثات المشرف والبائعين والمستودع، رسائل إدارة عامة وإشعارات."
    >
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <Input
            placeholder="بحث بالمحادثات"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="mt-3 grid gap-2">
            <Input
              placeholder="عنوان محادثة جديدة"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <select
              className="rounded-md border px-2 py-2"
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              <option value="team">فريق</option>
              <option value="admin">رسالة إدارة</option>
              <option value="notification">إشعارات</option>
            </select>
            <Button
              onClick={() =>
                run.mutate(async () => {
                  const { data, error } = await db
                    .from("chat_threads")
                    .insert({
                      organization_id: q.data!.orgId,
                      title,
                      kind,
                      created_by: me.data?.id,
                    })
                    .select("*")
                    .single();
                  if (error) throw new Error(error.message);
                  setThreadId(data.id);
                  setTitle("");
                })
              }
            >
              إنشاء
            </Button>
          </div>
          <div className="mt-4 grid gap-1">
            {threads.map((t) => (
              <button
                key={t.id}
                onClick={() => setThreadId(t.id)}
                className={`rounded-md px-3 py-2 text-start ${active === t.id ? "bg-accent" : ""}`}
              >
                {t.title}{" "}
                <Tag>
                  {t.kind === "admin" ? "إدارة" : t.kind === "notification" ? "إشعار" : "فريق"}
                </Tag>
              </button>
            ))}
            {threads.length === 0 && (
              <p className="text-sm text-muted-foreground">لا محادثات بعد</p>
            )}
          </div>
        </Card>
        <Card>
          <div className="grid max-h-[55vh] gap-2 overflow-y-auto">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-[80%] rounded-xl px-3 py-2 ${m.sender_id === me.data?.id ? "ms-auto bg-primary text-primary-foreground" : "bg-muted"}`}
              >
                <div className="text-xs opacity-70">
                  {m.sender_email ?? ""} · {String(m.created_at).slice(0, 16)}
                </div>
                {m.body}
              </div>
            ))}
            {messages.length === 0 && (
              <p className="text-sm text-muted-foreground">اختر محادثة وابدأ</p>
            )}
          </div>
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!active || !body.trim()) return;
              run.mutate(async () => {
                const { error } = await db.from("chat_messages").insert({
                  organization_id: q.data!.orgId,
                  thread_id: active,
                  sender_id: me.data?.id,
                  sender_email: me.data?.email,
                  body: body.trim(),
                });
                if (error) throw new Error(error.message);
                setBody("");
              });
            }}
          >
            <Input
              placeholder="اكتب رسالة…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <Button type="submit">إرسال</Button>
          </form>
        </Card>
      </div>
    </Page>
  );
}
