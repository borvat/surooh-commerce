import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Building2,
  Check,
  Eye,
  LockKeyhole,
  SquarePen,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

import type { Role } from "@/lib/inventory";
import { roles, sections, useMe } from "@/lib/auth";
import { useChange, valueOf } from "@/lib/commerce-queries";
import { localDate } from "@/lib/commerce";
import { textField, labelOf } from "@/lib/commerce-ui";
import { Btn, CopyText, EmptyState, IconBtn, Modal, Notice, Pages, Pill } from "./kit";
import { Field, Input, FormEnd } from "./fields";
import { usePages } from "./ui-tools";
import { memberName, roleTone, type Member, type Request, type Activity } from "@/lib/people";
export function Name({ v }: { v: Member }) {
  const name = memberName(v);
  const initial = name
    .split(" ")
    .slice(0, 2)
    .map((p) => p.charAt(0))
    .join(" ");
  return (
    <div className="item-cell">
      <span className={"person-initial " + roleTone[v.role ?? "viewer"]}>{initial}</span>
      <div>
        <b>{name}</b>
        <small>{v.staff_code}</small>
      </div>
    </div>
  );
}
const titles = {
  invite: "إضافة مستخدم",
  role: "تعديل الدور",
  permissions: "صلاحيات الأقسام",
  status: "تغيير حالة الحساب",
  request: "طلب إضافة مؤسسة",
  approve: "الموافقة على الطلب",
  reject: "رفض الطلب",
  activity: "سجل النشاط",
  profile: "ملفي الشخصي",
};
export type AccessAction = { kind: keyof typeof titles; member?: Member; request?: Request };
const auditLabels: Record<string, string> = {
  permission: "تعديل الصلاحية أو حالة العضوية",
  set_role: "إسناد الدور",
  request: "طلب مؤسسة",
  approve: "اعتماد",
  reject: "رفض",
  name: "تعديل الاسم",
  invoice: "تسجيل فاتورة",
  payment: "تسجيل دفعة",
  link: "ربط",
  receive: "استلام بضاعة",
  order: "طلب شراء",
  count: "تسجيل الجرد",
  move: "نقل",
  activate: "تفعيل",
  profile: "تعديل بيانات المتجر",
  pause: "إيقاف",
  supervisor: "تعيين مشرف",
  invoicing: "إعدادات الفوترة",
  insert: "إضافة",
  update: "تعديل",
  delete: "إزالة",
};
const entityLabels: Record<string, string> = {
  organization_member: "عضوية",
  institution_request: "مؤسسة",
  profile: "حساب",
  supplier: "تاجر",
  warehouse: "مستودع",
  sales_channels: "متجر",
  mother_products: "منتج",
  order_workflow: "طلب",
  settings: "الإعدادات",
  chat: "المحادثات",
};
export function AccessForm({
  action,
  directory,
  events,
  close,
}: {
  action: AccessAction;
  directory: Member[];
  events: Activity[];
  close: () => void;
}) {
  const { data: me } = useMe(),
    qc = useQueryClient();
  const { kind, request } = action;
  const row = action.member;
  const v =
    directory.find(
      (m) => m.organization_id === row?.organization_id && m.user_id === row?.user_id,
    ) ?? row;
  const org = v?.organization_id ?? request?.organization_id ?? me!.orgId;
  const owner = me?.companies.some((c) => c.id === org && c.role === "owner");
  const changed = useChange();
  const membership = me?.companies.find((c) => c.id === org);
  const assignable = Object.entries(roles).filter(
    ([role]) => role !== "owner" && (role !== "admin" || owner) && role !== "readonly",
  );
  const history = usePages(
    events.filter(
      (e) => e.organization_id === org && (e.actor === v?.user_id || e.entity_id === v?.user_id),
    ),
    v?.user_id ?? "",
    8,
  );
  function grant(section: string, allow: boolean) {
    if (!v?.user_id) return;
    const id = v.user_id;
    changed.run(async () => {
      await valueOf(
        supabase.rpc("change_member", { _org: org, _member: id, _section: section, _allow: allow }),
      );
      if (section === "active") close();
    });
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (kind === "status") {
      grant("active", !!v?.disabled);
      return;
    }
    changed.run(async () => {
      if (kind === "profile")
        await valueOf(
          supabase.rpc("set_personal_details", { _name: textField(form, "display_name") ?? "" }),
        );
      if (kind === "invite" || kind === "role")
        await valueOf(
          supabase.rpc("set_member_role", {
            _org: org,
            _email: v?.email || textField(form, "email") || "",
            _role: textField(form, "role") as Role,
          }),
        );
      if (kind === "request")
        await valueOf(
          supabase.rpc("institution_action", { _org: org, _name: textField(form, "name") ?? "" }),
        );
      if ((kind === "approve" || kind === "reject") && request) {
        await valueOf(
          supabase.rpc("institution_action", {
            _org: org,
            _request: request.id,
            _approve: kind === "approve",
          }),
        );
        await qc.invalidateQueries({ queryKey: ["me"] });
      }
      close();
    });
  }
  return (
    <Modal title={titles[kind]} open close={close}>
      <form className="fields" onSubmit={submit}>
        <div className="toolbar wide">
          {v ? <Name v={v} /> : <Building2 size={22} />}
          <Pill color="blue">{membership?.name}</Pill>
        </div>
        {kind === "invite" && (
          <>
            <div className="wide">
              <Notice icon={UserPlus}>
                اربط حسابًا مستقلًا مسجّلًا بهذا البريد. ما في كلمة مرور مشتركة أو إرسال دعوات من
                هنا.
              </Notice>
            </div>
            <Input
              name="email"
              label="البريد الإلكتروني"
              type="email"
              dir="ltr"
              autoComplete="off"
              required
            />
          </>
        )}
        {(kind === "invite" || kind === "role") && (
          <Field label="الدور" wide={kind === "role"}>
            <select name="role" required defaultValue={v?.role ?? "ops"}>
              {assignable.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        )}
        {owner && (kind === "invite" || kind === "role") && (
          <div className="wide muted">
            لمنح مشرف الشركة حق الدخول، أسند إليه متجرًا في صفحة تسجيل المتجر.
          </div>
        )}
        {kind === "request" && (
          <Input wide label="اسم المؤسسة" name="name" required maxLength={140} />
        )}
        {(kind === "approve" || kind === "reject") && (
          <div className="wide stack">
            <b>{request?.institution_name}</b>
            <Notice color={kind === "approve" ? "blue" : "amber"}>
              {kind === "approve"
                ? "سيُنشأ ملف شركة داخلي مع متجر مسوّدة، ويُعيَّن صاحب الطلب مشرفًا إن كان مشرف شركة. لا يتم الربط بمزود خارجي."
                : "يُحفظ قرار الرفض في السجل دون إنشاء مؤسسة."}
            </Notice>
          </div>
        )}
        {kind === "profile" && v && (
          <>
            <Input
              label="الاسم"
              name="display_name"
              defaultValue={v.display_name ?? ""}
              maxLength={100}
              required
            />
            <Input label="بريد تسجيل الدخول" value={v.email ?? ""} dir="ltr" readOnly />
            <div className="line-up wide">
              الرمز الخاص بالعضوية <CopyText value={v.staff_code} />
            </div>
            <div className="wide">
              <Notice icon={LockKeyhole}>
                كلمة المرور خاصة بحسابك وتُدار عبر خدمة تسجيل الدخول. رمز العضوية للتعريف فقط.
              </Notice>
            </div>
          </>
        )}
        {kind === "status" && v && (
          <div className="wide">
            <Notice icon={v.disabled ? UserCheck : Ban} color={v.disabled ? "blue" : "red"}>
              {v.disabled
                ? v.assignment_pending
                  ? "سيبقى الحساب بانتظار إسناد متجر من المشرف العام."
                  : "استعادة الوصول وفق صلاحيات الحساب المحفوظة."
                : "يتوقف وصول المستخدم لبيانات هذه الشركة فورًا وتبقى سجلّاته محفوظة."}
            </Notice>
          </div>
        )}
        {kind === "permissions" && v && (
          <div className="wide stack">
            <Notice>كل تغيير يُحفظ مباشرة في قاعدة البيانات ويُسجّل مع اسم المنفّذ.</Notice>
            <div className="grant-grid">
              {sections.map((section) => {
                const active = v.sections?.includes(section) ?? false;
                const locked =
                  (section === "المستخدمون" && (!owner || v.role !== "admin")) ||
                  (!owner && !membership?.sections?.includes(section));
                return (
                  <button
                    type="button"
                    className="grant"
                    role="switch"
                    key={section}
                    aria-label={section}
                    aria-checked={active}
                    disabled={changed.pending || locked}
                    onClick={() => grant(section, !active)}
                  >
                    <span>{section}</span>
                    <span className="mini-toggle" />
                  </button>
                );
              })}
            </div>
            <Btn onClick={close}>تم</Btn>
          </div>
        )}
        {kind === "activity" && (
          <div className="wide stack">
            {history.visible.length ? (
              <>
                {history.visible.map((a) => {
                  const actor = directory.find(
                    (x) => x.user_id === a.actor && x.organization_id === org,
                  );
                  return (
                    <div key={a.id} className="toolbar activity-line">
                      <div>
                        <b>{labelOf(a.action?.toLowerCase(), auditLabels)}</b> ·{" "}
                        {labelOf(a.entity, entityLabels)}
                        <small>{actor ? memberName(actor) : "النظام"}</small>
                      </div>
                      <small>{localDate(a.created_at, true)}</small>
                    </div>
                  );
                })}
                <Pages {...history.controls} />
              </>
            ) : (
              <EmptyState>لا توجد حركات مسجلة بعد.</EmptyState>
            )}
            <Btn onClick={close}>إغلاق</Btn>
          </div>
        )}
        {kind !== "activity" && kind !== "permissions" && (
          <FormEnd
            pending={changed.pending}
            cancel={close}
            label={
              kind === "status"
                ? v?.disabled
                  ? "تفعيل الحساب"
                  : "إيقاف الحساب"
                : kind === "request"
                  ? "تسجيل الطلب"
                  : kind === "approve"
                    ? "اعتماد المؤسسة"
                    : kind === "reject"
                      ? "تأكيد الرفض"
                      : "حفظ التغييرات"
            }
          />
        )}
      </form>
    </Modal>
  );
}
export function MemberActions({ v, act }: { v: Member; act: (v: AccessAction) => void }) {
  const { data: me } = useMe();
  const owner = me?.companies.find((c) => c.id === v.organization_id)?.role === "owner";
  const self = v.user_id === me?.id;
  const can = !self && v.role !== "owner" && (owner || v.role !== "admin");
  return (
    <div className="actions">
      <IconBtn title="سجل النشاط" onClick={() => act({ kind: "activity", member: v })}>
        <Eye size={16} />
      </IconBtn>
      {self && (
        <IconBtn title="بياناتي" onClick={() => act({ kind: "profile", member: v })}>
          <SquarePen size={16} />
        </IconBtn>
      )}
      {can && (
        <>
          <IconBtn title="تعديل الدور" onClick={() => act({ kind: "role", member: v })}>
            <SquarePen size={16} />
          </IconBtn>
          <IconBtn title="صلاحيات الأقسام" onClick={() => act({ kind: "permissions", member: v })}>
            <LockKeyhole size={15} />
          </IconBtn>
          <IconBtn
            title={v.disabled ? "تفعيل الحساب" : "إيقاف الحساب"}
            onClick={() => act({ kind: "status", member: v })}
          >
            {v.disabled ? <Check size={16} /> : <Ban size={15} />}
          </IconBtn>
        </>
      )}
    </div>
  );
}
