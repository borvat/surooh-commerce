import { useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  BadgePercent,
  Building2,
  Check,
  ChevronLeft,
  CircleCheck,
  CircleX,
  Clock,
  FileText,
  Info,
  Landmark,
  Link2,
  Mail,
  MapPin,
  PencilLine,
  Phone,
  RefreshCw,
  RotateCcw,
  UserRoundPlus,
  Waypoints,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe, usePermissions } from "@/lib/auth";
import { localDate } from "@/lib/commerce";
import { useSource, useChange, valueOf } from "@/lib/commerce-queries";
import { useFilters, labelOf } from "@/lib/commerce-ui";
import { storeReadiness, storeEvents, syncTimes, onboarding, type Store } from "@/lib/store-setup";
import { storeDisplayName } from "@/lib/store-profile";
import { syncBolChannelNow } from "@/lib/bol.functions";
import { syncStatusLabel } from "@/lib/auto-sync";
import { Btn, EmptyState, Jump, Notice, Panel, Pill, SourceHealth, Thumb, Pages } from "./kit";
import { SelectFilter } from "./fields";
import { usePages } from "./ui-tools";
import { lab, ShopForms, type ShopDialog } from "./shop-forms";
const stageNames = ["ربط bol", "سحب البيانات", "إكمال الناقص", "مراجعة", "تفعيل"];
const states: Record<string, string> = {
  success: "مكتملة",
  partial: "جزئية",
  error: "متعثّرة",
  running: "جارية",
  idle: "بانتظار السحب",
};
function useShops() {
  const { data: me } = useMe(),
    filters = useFilters();
  const query = useSource("shops", () =>
    supabase.from("sales_channels").select("*").eq("is_demo", false).order("id"),
  );
  const list = (query.data ?? []).filter((s) => s.organization_id === me?.orgId);
  const selected = filters.get("id"),
    s = selected ? list.find((q) => q.id === selected) : list[0];
  const selector = list.length > 1 && (
    <SelectFilter
      label="المتجر"
      value={s?.id ?? ""}
      options={list.map((q) => [q.id, storeDisplayName(q)])}
      change={(id) => filters.update({ id }, false)}
      placeholder=""
    />
  );
  return { s, list, selector, query, me };
}
function Badge({ s }: { s: Store }) {
  return (
    <Pill
      color={
        s.onboarding_state === "active"
          ? "green"
          : s.onboarding_state === "paused"
            ? "red"
            : "amber"
      }
    >
      {labelOf(s.onboarding_state, onboarding)}
    </Pill>
  );
}
function SyncControl({ s, autoOnly = false }: { s: Store; autoOnly?: boolean }) {
  const action = useChange(),
    sync = useServerFn(syncBolChannelNow);
  const busy =
    s.sync_status === "running" &&
    !!s.sync_locked_until &&
    Date.parse(s.sync_locked_until) > Date.now();
  const disabled =
    busy || action.pending || !s.active || s.status !== "connected" || s.provider !== "bol";
  return (
    <div className="controls">
      {!autoOnly && (
        <Btn
          disabled={disabled || lab}
          title={lab ? "السحب الخارجي معطّل في الاختبار" : undefined}
          onClick={() =>
            action.run(async () => {
              const result = await sync({ data: { channelId: s.id } });
              if (!result.ok || result.skipped)
                throw new Error(result.error ?? "تعذّر بدء السحب الآن");
            }, "اكتمل السحب")
          }
        >
          <RefreshCw size={16} /> {busy ? "جارٍ السحب" : "مزامنة يدوية (احتياطي)"}
        </Btn>
      )}
      <Btn
        role="switch"
        aria-checked={s.auto_sync_enabled}
        disabled={disabled}
        onClick={() =>
          action.run(
            async () =>
              valueOf(
                supabase.rpc("set_channel_auto_sync", {
                  _channel_id: s.id,
                  _enabled: !s.auto_sync_enabled,
                  _interval_minutes: 1,
                }),
              ),
            s.auto_sync_enabled ? "توقفت المزامنة" : "حُفظ الفحص كل دقيقة",
          )
        }
      >
        <span className="mini-toggle" />
        {s.auto_sync_enabled ? "إيقاف التلقائية" : "تشغيل التلقائية"}
      </Btn>
    </div>
  );
}
function blank(loading: boolean, error: boolean) {
  if (error || loading) return null;
  return (
    <EmptyState
      action={
        <Jump className="control secondary" href="/channels">
          القنوات
        </Jump>
      }
    >
      لم يُعثر على متجر مرتبط بهذه الشركة. ربط حساب جديد يحتاج موافقة مستقلة.
    </EmptyState>
  );
}
export function StorePage() {
  const { s, selector, query, me } = useShops();
  const admins = useSource("supervisors", () =>
    supabase
      .from("organization_members")
      .select("*")
      .eq("role", "admin")
      .order("user_id")
      .order("organization_id"),
  );
  const people = useSource("people", () => supabase.from("profiles").select("*").order("id"));
  const disabled = useSource("member-status", () =>
    supabase.from("member_status").select("*").order("user_id").order("organization_id"),
  );
  const policies = useSource("invoicing", () =>
    supabase.from("company_invoicing").select("*").order("organization_id"),
  );
  const sources = [query, admins, people, disabled, policies];
  if (!s)
    return (
      <>
        <SourceHealth sources={sources} />
        {blank(query.isLoading, query.isError)}
      </>
    );
  const users = (admins.data ?? [])
    .filter(
      (x) =>
        x.organization_id === s.organization_id &&
        !disabled.data?.some(
          (d) => d.organization_id === s.organization_id && d.user_id === x.user_id && d.disabled,
        ),
    )
    .map((a) => {
      const user = people.data?.find((u) => u.id === a.user_id);
      return { id: a.user_id, name: user?.display_name || user?.email || "مشرف شركة" };
    });
  return (
    <div className="stack registration">
      <SourceHealth sources={sources} />
      {selector && <div>{selector}</div>}
      <Shop
        key={s.id}
        s={s}
        admins={users}
        owner={me?.role === "owner"}
        config={policies.data?.find((c) => c.organization_id === s.organization_id)}
      />
    </div>
  );
}
function Shop({
  s,
  admins,
  owner,
  config,
}: {
  s: Store;
  admins: { id: string; name: string }[];
  owner: boolean;
  config: import("@/lib/store-setup").InvoiceSetup | undefined;
}) {
  const [dialog, open] = useState<ShopDialog | null>(null),
    [more, expand] = useState(false);
  const r = storeReadiness(s),
    action = useChange();
  const shopLink = `/channels?id=${s.id}`;
  const supervisor = admins.find((a) => a.id === s.supervisor_id);
  const details = s.retailer_info as Record<string, unknown> | null;
  const review = () =>
    action.run(
      () =>
        valueOf(
          supabase.rpc("save_store_setup", {
            _channel: s.id,
            _event: "review",
            _profile: { setup_version: s.setup_version },
          }),
        ),
      "تمت المراجعة، يمكنك التفعيل",
    );
  const item = (Icon: typeof Mail, name: string, value: ReactNode, source = false, rtl = false) => (
    <div className="store-cell">
      <span className="tiny-icon">
        <Icon size={20} />
      </span>
      <div>
        <span>{name}</span>
        <strong dir={rtl ? "auto" : "ltr"}>
          {value || <span className="bad">{source ? "بانتظار القناة" : "غير مكتمل"}</span>}
        </strong>
      </div>
      {value ? <Check className="good" size={16} /> : null}
    </div>
  );
  return (
    <>
      <ol className="setup-steps panel">
        {stageNames.map((name, i) => (
          <li key={name} className={r.step > i ? "done" : r.step === i ? "now" : ""}>
            <span>{r.step > i ? <Check size={26} /> : i + 1}</span>
            <strong>{name}</strong>
            <small>{r.step > i ? "اكتمل" : r.step === i ? "الخطوة الحالية" : "قيد الانتظار"}</small>
          </li>
        ))}
      </ol>
      <div className="shop-grid">
        <div className="stack">
          <Panel>
            <div className="store-top toolbar pad">
              <div className="line-up">
                <button
                  type="button"
                  className="shop-logo"
                  onClick={() => open("profile")}
                  aria-label="تعديل شعار المتجر"
                >
                  {s.logo_data ? (
                    <Thumb size={82} src={s.logo_data} />
                  ) : (
                    <>
                      <Building2 size={32} />
                      <span>شعار المتجر</span>
                      <small>PNG أو JPG</small>
                    </>
                  )}
                </button>
                <div>
                  <div className="line-up">
                    <h2>{storeDisplayName(s)}</h2>
                    <Badge s={s} />
                  </div>
                  <div className="connection">
                    <CircleCheck size={16} />
                    {s.status === "paused"
                      ? "متوقف"
                      : r.attached
                        ? "متصل عبر"
                        : "بانتظار الربط"}{" "}
                    <b dir="ltr">bol.com</b>
                  </div>
                </div>
              </div>
              <div className="controls">
                <Btn onClick={() => open("profile")}>
                  <PencilLine size={17} />
                  تعديل البيانات
                </Btn>
                {!r.attached && <Btn onClick={() => open("link")}>ربط bol</Btn>}
              </div>
            </div>
            <div className="store-cells">
              {item(Building2, "اسم الشركة", s.legal_name, true, true)}
              {item(FileText, "رقم KvK", s.kvk_number, true)}
              {item(BadgePercent, "رقم BTW", s.vat_number, true)}
              {item(RotateCcw, "عنوان الإرجاع", s.returns_address)}
              {item(
                MapPin,
                "عنوان المتجر",
                [
                  s.address_line1,
                  s.address_line2,
                  [s.postal_code, s.city].filter(Boolean).join(" "),
                  s.country,
                ]
                  .filter(Boolean)
                  .join(", "),
              )}
              {item(Mail, "البريد الإلكتروني", s.contact_email, !!s.official_email)}
              <button
                type="button"
                disabled={!owner}
                className="supervisor-select"
                onClick={() => open("supervisor")}
              >
                {item(
                  UserRoundPlus,
                  "المشرف على المتجر",
                  supervisor?.name ?? (s.supervisor_id ? "يحتاج مراجعة" : "المشرف العام فقط"),
                  false,
                  true,
                )}
              </button>
              {item(
                Landmark,
                "الحساب البنكي",
                s.iban && (
                  <>
                    {s.iban}
                    <small>{s.bank_name}</small>
                  </>
                ),
              )}
              {item(Phone, "هاتف خدمة العملاء", s.contact_phone)}
              {more && (
                <>
                  {item(Link2, "الموقع", s.website ?? "—")}
                  {item(
                    Clock,
                    "تاريخ التسجيل",
                    String(details?.["registrationDate"] ?? details?.["memberSince"] ?? "غير مثبت"),
                    true,
                  )}
                  {item(
                    Info,
                    "التقييم",
                    String(
                      details?.["rating"] && typeof details["rating"] !== "object"
                        ? details["rating"]
                        : "غير مثبت",
                    ),
                    true,
                  )}
                </>
              )}
            </div>
            <div className="shop-foot toolbar">
              <div className="line-up">
                <Info size={16} />
                {s.retailer_synced_at ? (
                  <>آخر قراءة لهوية الشركة من bol · {localDate(s.retailer_synced_at, true)}</>
                ) : (
                  "لم تصل قراءة موثّقة للهوية"
                )}
              </div>
              <button className="text-btn" onClick={() => expand(!more)}>
                {more ? "إخفاء التفاصيل" : "عرض التفاصيل"} <ChevronLeft size={15} />
              </button>
            </div>
          </Panel>
          <div className="toolbar">
            <div className="controls">
              <Btn onClick={() => open("invoicing")}>
                <FileText size={17} />
                قالب الفاتورة
              </Btn>
              {s.status === "connected" && (
                <Btn variant="ghost" onClick={() => open("pause")}>
                  إيقاف المتجر
                </Btn>
              )}
            </div>
            <Btn onClick={() => open("profile")}>حفظ كمسودة</Btn>
          </div>
          <div className="controls shop-actions">
            {r.step === 5 ? (
              <Pill color="green">المتجر مفعّل</Pill>
            ) : (
              <Btn
                variant="primary"
                disabled={!r.complete || action.pending}
                onClick={() => (r.step === 4 ? open("activate") : review())}
              >
                {r.step === 4 ? "تفعيل المتجر" : "متابعة إلى المراجعة"} <ChevronLeft size={19} />
              </Btn>
            )}
            <Jump className="control secondary" href={shopLink}>
              رجوع
            </Jump>
          </div>
        </div>
        <div className="stack">
          <div className="panel readiness">
            <div className="line-up">
              <div
                className="percent"
                style={{ background: `conic-gradient(var(--blue) ${r.percent}%, var(--line) 0)` }}
              >
                <b>{r.percent}%</b>
              </div>
              <div>
                <h3>اكتمال البيانات</h3>
                <span>
                  {r.complete
                    ? "اكتملت البيانات الأساسية"
                    : r.pulled
                      ? "أكمل البيانات الناقصة قبل التفعيل"
                      : "يلزم التحقق من القناة أولًا"}
                </span>
              </div>
            </div>
            <progress max={100} value={r.percent} />
            {r.groups.map((g) => (
              <div key={g.name} className="toolbar">
                <div className="line-up">
                  {g.missing.length ? (
                    <CircleX className="bad" size={15} />
                  ) : (
                    <CircleCheck className="good" size={15} />
                  )}
                  {g.name}
                </div>
                <span className={g.missing.length ? "bad" : "good"}>
                  {g.missing.length ? "ناقص" : "مكتمل"}
                </span>
              </div>
            ))}
          </div>
          {!r.complete && (
            <div className="panel store-missing">
              <h3>
                <AlertTriangle size={18} />
                عناصر تحتاج إلى إكمال
              </h3>
              {!r.pulled && (
                <Jump className="text-btn" href={shopLink}>
                  التحقق من الربط والسحب
                </Jump>
              )}
              {r.missing.map((m) => (
                <div className="toolbar" key={m.label}>
                  <span>{m.label}</span>
                  {m.source ? (
                    <Jump className="text-btn" href={shopLink}>
                      القناة
                    </Jump>
                  ) : (
                    <Btn onClick={() => open("profile")}>إضافة</Btn>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="panel readiness">
            <div className="toolbar">
              <h3>
                <RefreshCw size={18} />
                المزامنة التلقائية
              </h3>
              <Pill color={s.auto_sync_enabled ? "green" : "slate"}>
                {s.auto_sync_enabled ? "مفعّلة" : "مغلقة"}
              </Pill>
            </div>
            <div className="shop-sync">
              <b>كل دقيقة</b>
              <div>آخر نجاح كامل · {localDate(s.last_auto_sync_at, true)}</div>
            </div>
            <div className="toolbar">
              <SyncControl s={s} autoOnly />
              <Jump className="text-btn" href={shopLink}>
                سجل المزامنة <ChevronLeft size={15} />
              </Jump>
            </div>
            {lab && <small>الاختبار محلي، لا يتصل بالمتجر الخارجي.</small>}
          </div>
        </div>
      </div>
      {dialog && (
        <ShopForms mode={dialog} s={s} config={config} admins={admins} close={() => open(null)} />
      )}
    </>
  );
}

export function Channels() {
  const { s, list, selector, query, me } = useShops(),
    perm = usePermissions();
  const log = useSource("runs", () =>
    supabase
      .from("channel_sync_runs")
      .select("*")
      .order("started_at", { ascending: false })
      .order("id"),
  );
  const activity = useSource("store-history", () =>
    supabase.from("store_activity").select("*").order("id", { ascending: false }),
  );
  const rows = (log.data ?? []).filter((row) => row.channel_id === s?.id);
  const pages = usePages(rows, s?.id ?? "", 6);
  const changes = usePages(
    (activity.data ?? []).filter((row) => row.channel_id === s?.id),
    s?.id ?? "",
    6,
  );
  return (
    <div className="stack">
      <SourceHealth sources={[query, log, activity]} />
      <div className="toolbar">
        <div className="controls">
          {selector}
          <Pill color="blue">{me?.company?.name}</Pill>
        </div>
        {perm.isAdmin && (
          <Jump className="control primary" href={s ? `/store?id=${s.id}` : "/store"}>
            <Link2 size={17} />
            تسجيل المتجر
          </Jump>
        )}
      </div>
      {!!list.length && (
        <div className="stats">
          {list.map((c) => (
            <Jump
              key={c.id}
              href={`/channels?id=${c.id}`}
              className={`panel pad channel-block ${c.id === s?.id ? "chosen" : ""}`}
            >
              <div className="toolbar">
                <b>{storeDisplayName(c)}</b>
                <Badge s={c} />
              </div>
              <div className="muted">
                {c.provider} · {syncStatusLabel(c)}
              </div>
            </Jump>
          ))}
        </div>
      )}
      {!s ? (
        blank(query.isLoading, query.isError)
      ) : (
        <>
          <Notice
            color={["partial", "error"].includes(s.sync_status) ? "amber" : "blue"}
            action={<SyncControl s={s} />}
          >
            <b>
              {labelOf(s.sync_status, states)} · {syncStatusLabel(s)}
            </b>
            <p>{s.sync_error ?? "يُحفظ توقيت آخر قراءة ناجحة لكل مصدر على حدة."}</p>
            {lab && <p>البيئة معزولة، السحب الخارجي معطّل.</p>}
          </Notice>
          <Panel title="آخر قراءة ناجحة" icon={Waypoints} hint={storeDisplayName(s)}>
            <div className="sync-statuses">
              {syncTimes(s).map((x) => (
                <div key={x.k}>
                  <Pill color={x.time ? "green" : "slate"}>{x.label}</Pill>
                  <b>{x.time ? localDate(x.time, true) : "غير مثبت"}</b>
                </div>
              ))}
            </div>
          </Panel>
          <Panel title="سجل المزامنة" icon={RefreshCw} hint="التوقيت المحلي لأمستردام">
            {!rows.length ? (
              <EmptyState>لا توجد محاولات مسجلة.</EmptyState>
            ) : (
              <>
                <div className="scroller">
                  <table className="data">
                    <thead>
                      <tr>
                        {[
                          "وقت البدء",
                          "طريقة السحب",
                          "العروض",
                          "الطلبات",
                          "الحالة",
                          "التفاصيل",
                        ].map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pages.visible.map((x) => (
                        <tr key={x.id}>
                          <td>{localDate(x.started_at, true)}</td>
                          <td>
                            {labelOf(x.trigger, {
                              manual: "يدوي",
                              cron: "مجدول",
                              auto: "تلقائي",
                              connect: "عند الربط",
                            })}
                          </td>
                          <td>{x.offers_imported ?? "—"}</td>
                          <td>{x.orders_imported ?? "—"}</td>
                          <td>
                            <Pill
                              color={
                                x.status === "success"
                                  ? "green"
                                  : x.status === "error"
                                    ? "red"
                                    : "amber"
                              }
                            >
                              {labelOf(x.status, states)}
                            </Pill>
                          </td>
                          <td className="wrap-text">{x.message ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pages {...pages.controls} />
              </>
            )}
          </Panel>
          <Panel title="تغييرات المتجر" icon={Clock}>
            {changes.visible.length ? (
              <>
                <div className="pad stack">
                  {changes.visible.map((a) => (
                    <div className="toolbar" key={a.id}>
                      <b>{labelOf(a.event, storeEvents)}</b>
                      <span>
                        {a.actor === me?.id ? "أنت" : "إدارة المتجر"} ·{" "}
                        {localDate(a.created_at, true)}
                      </span>
                    </div>
                  ))}
                </div>
                <Pages {...changes.controls} />
              </>
            ) : (
              <EmptyState>لا توجد تعديلات مسجلة.</EmptyState>
            )}
          </Panel>
        </>
      )}
      <Notice color="slate">
        القراءة من bol فقط. قنوات WooCommerce وSendcloud غير موصولة، وتسعير VVB يحتاج تحققًا من
        المصدر.
      </Notice>
    </div>
  );
}
