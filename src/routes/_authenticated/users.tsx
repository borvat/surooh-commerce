import { memberName, roleTone, labelRole, membershipState, membershipLabels } from "@/lib/people";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Building2,
  CircleCheck,
  ClipboardList,
  Package,
  Shield,
  ShoppingBag,
  UserCog,
  UserPlus,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { roles, useMe, usePermissions } from "@/lib/auth";
import { localDate } from "@/lib/commerce";
import { useFilters, labelOf } from "@/lib/commerce-ui";
import { useSource } from "@/lib/commerce-queries";
import {
  Btn,
  EmptyState,
  FileExport,
  Jump,
  Notice,
  Pages,
  Panel,
  Pill,
  SearchBox,
  SourceHealth,
  Stat,
} from "@/components/commerce/kit";
import { SelectFilter } from "@/components/commerce/fields";
import { usePages } from "@/components/commerce/ui-tools";
import { AccessForm, MemberActions, Name, type AccessAction } from "@/components/commerce/people";
export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({ meta: [{ title: "المستخدمون والصلاحيات · سروح كومرسي" }] }),
  component: UsersPage,
});
function UsersPage() {
  const { data: me } = useMe(),
    rights = usePermissions(),
    f = useFilters();
  const [action, edit] = useState<AccessAction>();
  const members = useSource("directory", () =>
    supabase
      .from("company_directory")
      .select("*")
      .order("created_at")
      .order("organization_id")
      .order("user_id"),
  );
  const reqs = useSource("institution-requests", () =>
    supabase
      .from("institution_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id"),
  );
  const activities = useSource("user-activity", () =>
    supabase
      .from("member_activity")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id"),
  );
  const { get, update } = f,
    q = get("search").trim().toLowerCase(),
    org = get("org"),
    role = get("role"),
    state = get("status"),
    date = get("date");
  const company = (id: string | null) => me?.companies.find((c) => c.id === id);
  const manage = rights.allowed("المستخدمون");
  const list = (members.data ?? []).filter((m) => !org || m.organization_id === org);
  const count = (r: string) => list.filter((v) => v.role === r).length;
  const stateCount = (state: string) => list.filter((v) => membershipState(v) === state).length;
  const rows = list.filter(
    (m) =>
      (!q ||
        [m.email, m.display_name, m.staff_code, company(m.organization_id)?.name]
          .join(" ")
          .toLowerCase()
          .includes(q)) &&
      (!role || m.role === role) &&
      (!state || membershipState(m) === state) &&
      (!date || m.created_at?.startsWith(date)),
  );
  if (get("order", "new") === "new") rows.reverse();
  const pages = usePages(rows, f.key, 8);
  const requests = (reqs.data ?? []).filter((r) => !org || r.organization_id === org);
  const pending = requests.filter((r) => r.status === "pending");
  const showHistory = get("requests") === "all";
  const requestPages = usePages(showHistory ? requests : pending, f.key, 5);
  const available = (n: number) => (members.data ? n : "—");
  const selectRole = (r: string) => update({ role: r === role ? "" : r, status: "" });
  const selectState = (s: string) => update({ status: s === state ? "" : s, role: "" });
  const unique = new Set(list.map((m) => m.user_id));
  return (
    <div className="stack team-page">
      <SourceHealth sources={[members, reqs, activities]} />
      <div className="toolbar">
        <div className="controls">
          {manage && (
            <>
              <Btn onClick={() => edit({ kind: "invite" })} variant="primary">
                <UserPlus size={17} />
                إضافة مستخدم
              </Btn>
              <FileExport
                name="company-members"
                headers={[
                  "الاسم",
                  "البريد الإلكتروني",
                  "الرمز",
                  "الشركة",
                  "الدور",
                  "الأقسام",
                  "الحالة",
                ]}
                rows={rows.map((m) => [
                  memberName(m),
                  m.email,
                  m.staff_code,
                  company(m.organization_id)?.name,
                  labelRole(m),
                  m.sections?.join("، "),
                  membershipLabels[membershipState(m)],
                ])}
              />
            </>
          )}
          <Btn onClick={() => edit({ kind: "request" })}>
            <Building2 size={17} />
            طلب إضافة مؤسسة
          </Btn>
        </div>
        <Pill color="blue">الشركة النشطة · {me?.company?.name}</Pill>
      </div>
      {!manage && (
        <Notice>تظهر عضويتك وطلباتك فقط. صلاحية إدارة المستخدمين يعيّنها المشرف العام.</Notice>
      )}
      <div className="stats">
        <Stat
          title="المستخدمون"
          value={available(unique.size)}
          icon={Users}
          foot="حساب مستقل"
          onClick={() => update({ status: "", role: "", search: "", date: "" })}
        />
        <Stat
          title="نشط"
          value={available(stateCount("active"))}
          icon={CircleCheck}
          color="green"
          foot="عضوية مفعلة"
          onClick={() => selectState("active")}
          active={state === "active"}
        />
        <Stat
          title="مشرف عام"
          value={available(count("owner"))}
          icon={Shield}
          color="violet"
          foot="كل الصلاحيات"
          onClick={() => selectRole("owner")}
          active={role === "owner"}
        />
        <Stat
          title="مشرف شركة"
          value={available(count("admin"))}
          icon={UserCog}
          foot="حسب الشركة"
          onClick={() => selectRole("admin")}
          active={role === "admin"}
        />
        <Stat
          title="بائع"
          value={available(count("ops"))}
          icon={ShoppingBag}
          color="amber"
          foot="المبيعات"
          onClick={() => selectRole("ops")}
          active={role === "ops"}
        />
        <Stat
          title="مستودع"
          value={available(count("warehouse"))}
          icon={Package}
          color="teal"
          foot="إدارة المخزون"
          onClick={() => selectRole("warehouse")}
          active={role === "warehouse"}
        />
        <Stat
          title="محاسب"
          value={available(count("accounting"))}
          icon={ClipboardList}
          color="green"
          foot="الفواتير"
          onClick={() => selectRole("accounting")}
          active={role === "accounting"}
        />
      </div>
      <div className="filters">
        <SelectFilter
          label="الدور"
          value={role}
          change={(role) => update({ role })}
          options={Object.entries(roles).filter(([r]) => r !== "readonly" || count(r) > 0)}
        />
        <SelectFilter
          label="الشركة"
          value={org}
          change={(org) => update({ org })}
          options={(me?.companies ?? []).map((c) => [c.id, c.name])}
        />
        <SelectFilter
          label="الحالة"
          value={state}
          change={(status) => update({ status })}
          options={[
            ["active", "نشط"],
            ["off", "موقوف"],
            ["pending", "بانتظار إسناد متجر"],
          ]}
        />
        <input
          type="date"
          aria-label="تاريخ الإضافة"
          value={date}
          onChange={(e) => update({ date: e.target.value })}
        />
        <SelectFilter
          label="ترتيب"
          value={get("order", "new")}
          change={(order) => update({ order })}
          placeholder=""
          options={[
            ["new", "الأحدث أولًا"],
            ["old", "الأقدم أولًا"],
          ]}
        />
      </div>
      <div className="toolbar">
        <SearchBox
          label="البحث بالاسم أو البريد…"
          value={get("search")}
          change={(search) => update({ search })}
        />
        <div className="chips">
          <button
            aria-pressed={!state && !role}
            onClick={() => update({ role: "", status: "", date: "", search: "" })}
          >
            الكل {available(list.length)}
          </button>
          <button aria-pressed={state === "active"} onClick={() => selectState("active")}>
            نشط {available(stateCount("active"))}
          </button>
          <button aria-pressed={state === "off"} onClick={() => selectState("off")}>
            موقوف {available(stateCount("off"))}
          </button>
          {(["ops", "warehouse", "accounting"] as const).map((r) => (
            <button key={r} aria-pressed={role === r} onClick={() => selectRole(r)}>
              {roles[r]} {available(count(r))}
            </button>
          ))}
        </div>
      </div>
      {pending.length > 0 && (
        <Notice
          icon={Shield}
          action={
            <Btn onClick={() => document.getElementById("requests")?.scrollIntoView()}>
              عرض طلبات المؤسسات
            </Btn>
          }
        >
          <b>{pending.length} من طلبات إضافة مؤسسة بانتظار الموافقة</b>
          <p>راجع اسم المؤسسة ومقدّم الطلب قبل اعتماد ملف المتجر.</p>
        </Notice>
      )}
      <Panel>
        {rows.length ? (
          <>
            <div className="scroller">
              <table className="data">
                <thead>
                  <tr>
                    {[
                      "المستخدم",
                      "البريد الإلكتروني",
                      "الشركة",
                      "الدور",
                      "الصلاحيات",
                      "آخر نشاط",
                      "الحالة",
                      "إجراءات",
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pages.visible.map((v) => (
                    <tr key={v.user_id + "-" + v.organization_id}>
                      <td>
                        <Name v={v} />
                      </td>
                      <td>
                        <bdi>{v.email}</bdi>
                      </td>
                      <td>{company(v.organization_id)?.name}</td>
                      <td>
                        <Pill dot={false} color={roleTone[v.role ?? "viewer"]}>
                          {labelRole(v)}
                        </Pill>
                      </td>
                      <td>
                        <span title={v.sections?.join("، ") ?? ""}>
                          {v.role === "owner" ? "الكل" : (v.sections?.length ?? 0)}{" "}
                          {v.role !== "owner" && "أقسام"}
                        </span>
                      </td>
                      <td>{localDate(v.last_seen_at, true)}</td>
                      <td>
                        <Pill color={v.disabled ? "red" : v.assignment_pending ? "amber" : "green"}>
                          {membershipLabels[membershipState(v)]}
                        </Pill>
                        {v.assignment_pending &&
                          !v.disabled &&
                          v.organization_id === me?.orgId &&
                          me?.role === "owner" && (
                            <Jump className="text-btn" href="/store">
                              إسناد متجر
                            </Jump>
                          )}
                      </td>
                      <td>
                        <MemberActions act={edit} v={v} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pages {...pages.controls} />
          </>
        ) : (
          members.data && <EmptyState>لا مستخدمين ضمن التصفية.</EmptyState>
        )}
      </Panel>
      <div id="requests">
        <Panel
          title="طلبات إضافة مؤسسة"
          icon={Building2}
          tools={
            <Btn onClick={() => update({ requests: showHistory ? "" : "all" })}>
              {showHistory ? "قيد المراجعة" : "عرض الكل"}
            </Btn>
          }
        >
          {requestPages.visible.length ? (
            <>
              <div className="scroller">
                <table className="data">
                  <thead>
                    <tr>
                      {[
                        "المؤسسة",
                        "مقدّم الطلب",
                        "الشركة",
                        "تاريخ الطلب",
                        "الحالة",
                        "الإجراءات",
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {requestPages.visible.map((r) => {
                      const person = members.data?.find(
                        (v) =>
                          v.user_id === r.requested_by && v.organization_id === r.organization_id,
                      );
                      return (
                        <tr key={r.id}>
                          <td>{r.institution_name}</td>
                          <td>{person ? memberName(person) : "—"}</td>
                          <td>{company(r.organization_id)?.name}</td>
                          <td>{localDate(r.created_at, true)}</td>
                          <td>
                            <Pill
                              color={
                                r.status === "pending"
                                  ? "amber"
                                  : r.status === "approved"
                                    ? "green"
                                    : "red"
                              }
                            >
                              {labelOf(r.status, {
                                pending: "قيد المراجعة",
                                approved: "مقبولة",
                                rejected: "مرفوضة",
                              })}
                            </Pill>
                          </td>
                          <td>
                            {r.status === "pending" &&
                            company(r.organization_id)?.role === "owner" ? (
                              <div className="controls">
                                <Btn
                                  variant="primary"
                                  onClick={() => edit({ kind: "approve", request: r })}
                                >
                                  موافقة
                                </Btn>
                                <Btn onClick={() => edit({ kind: "reject", request: r })}>رفض</Btn>
                              </div>
                            ) : (
                              localDate(r.decided_at, true)
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pages {...requestPages.controls} />
            </>
          ) : (
            <EmptyState>لا توجد طلبات ضمن التصفية.</EmptyState>
          )}
        </Panel>
      </div>
      {action && (
        <AccessForm
          action={action}
          directory={members.data ?? []}
          events={activities.data ?? []}
          close={() => edit(undefined)}
        />
      )}
    </div>
  );
}
