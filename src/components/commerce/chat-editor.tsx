import { useState, useRef } from "react";
import { Send, Smile, Plus } from "lucide-react";
import { roles, usePermissions } from "@/lib/auth";
import { useChatAction, type Contact } from "@/lib/chat";
import { IconBtn, Modal } from "./kit";
import { Field, Input, FormEnd } from "./fields";

export function NewChat({
  contacts,
  close,
  choose,
  defaultTab = "direct",
}: {
  contacts: Contact[];
  close: () => void;
  choose: (id: string) => void;
  defaultTab?: string;
}) {
  const { isAdmin } = usePermissions();
  const [kind, pick] = useState(defaultTab);
  const action = useChatAction(choose);
  return (
    <Modal
      title="محادثة جديدة"
      open
      close={() => {
        if (!action.isPending) close();
      }}
    >
      <form
        className="fields"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          action.mutate({
            event: kind,
            data: {
              user_id: form.get("user_id")?.toString() ?? null,
              title: form.get("title")?.toString() ?? null,
              body: String(form.get("body")).trim(),
              pin: form.has("pin"),
            },
          });
        }}
      >
        {isAdmin && (
          <Field label="نوع الرسالة" wide>
            <select value={kind} onChange={(e) => pick(e.target.value)}>
              <option value="direct">محادثة خاصة</option>
              <option value="team">مجموعة لكل أعضاء الشركة</option>
              <option value="broadcast">رسالة إدارة عامة للشركة</option>
            </select>
          </Field>
        )}
        {kind === "direct" && (
          <Field label="إلى" wide>
            <select required name="user_id" defaultValue="">
              <option disabled value="">
                اختر جهة اتصال
              </option>
              {contacts.map((c) => (
                <option key={c.user_id} value={c.user_id!}>
                  {c.name} · {c.role && roles[c.role]}
                </option>
              ))}
            </select>
          </Field>
        )}
        {kind === "team" && (
          <Input required name="title" label="اسم المجموعة" wide maxLength={90} />
        )}
        <Field label="نص الرسالة" wide>
          <textarea name="body" maxLength={4000} required rows={4} />
        </Field>
        {kind === "broadcast" && (
          <label className="line-up wide">
            <input type="checkbox" name="pin" /> تثبيت الرسالة للجميع في الشركة
          </label>
        )}
        <FormEnd label="إرسال" cancel={close} pending={action.isPending} />
      </form>
    </Modal>
  );
}
export function Composer({ id, name, create }: { id: string; name: string; create: () => void }) {
  const [body, edit] = useState("");
  const [emoji, show] = useState(false);
  const entry = useRef<HTMLTextAreaElement>(null);
  const action = useChatAction(() => {
    edit("");
    show(false);
    entry.current?.focus();
  });
  const submit = () => {
    if (!body.trim() || action.isPending) return;
    action.mutate({ event: "post", data: { body: body.trim(), thread_id: id } });
  };
  return (
    <div className="chat-compose">
      <div className="chat-entry">
        <IconBtn title="محادثة جديدة" onClick={create}>
          <Plus size={19} />
        </IconBtn>
        <textarea
          aria-label="اكتب رسالة"
          placeholder={`اكتب رسالة إلى ${name}…`}
          ref={entry}
          readOnly={action.isPending}
          rows={1}
          maxLength={4000}
          value={body}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <IconBtn title="إرسال الرسالة" disabled={!body.trim() || action.isPending} onClick={submit}>
          <Send size={20} />
        </IconBtn>
        <IconBtn title="الرموز التعبيرية" aria-expanded={emoji} onClick={() => show(!emoji)}>
          <Smile size={19} />
        </IconBtn>
      </div>
      <div className="reply-list">
        {(emoji
          ? ["👍", "✅", "🙌", "🙏", "😊", "📦"]
          : ["يرجى التحديث", "تم تمريره للمستودع", "تمت الموافقة"]
        ).map((s) => (
          <button
            key={s}
            disabled={action.isPending}
            onClick={() => {
              edit([body, s].filter(Boolean).join(" ").slice(0, 4000));
              entry.current?.focus();
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <small className="muted">Enter للإرسال · Shift + Enter لسطر جديد</small>
    </div>
  );
}
