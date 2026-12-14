import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Clock3,
  RefreshCw,
  ShieldCheck,
  Store,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Card, Empty, Page, Table, Tag } from "@/components/app/page";
import { fmtDate } from "@/components/app/ui-bits";
import { SyncEnginePanel, SyncJobEvents } from "@/components/app/sync-engine";
import { syncErrorLabels, syncReasonLabels, syncStateLabels } from "@/lib/sync-labels";
import { getControlDrift, getControlJobs, getControlOverview } from "@/lib/sync-control-queries";
import {
  controlHealthLabels,
  freshnessLabels,
  displayQuantity,
  pageBounds,
  jobActionText,
  type ControlAccount,
  type ControlJob,
} from "@/lib/sync-control";

type Tab = "accounts" | "jobs" | "drift";
type Filter = { value: string; label: string };
type Scope = { id: string; label: string };
const accountFilters: Filter[] = [
  { value: "ALL", label: "كل الحسابات" },
  { value: "ATTENTION", label: "تحتاج انتباهًا" },
  { value: "ACTIVE", label: "عمليات نشطة" },
  { value: "HEALTHY", label: "سليمة" },
  { value: "INACTIVE", label: "معطّلة أو تجريبية" },
];
const jobFilters: Filter[] = [
  { value: "ALL", label: "كل العمليات" },
  { value: "ACTIVE", label: "نشطة" },
  { value: "ATTENTION", label: "تحتاج انتباهًا" },
  { value: "queued", label: "في الطابور" },
  { value: "running", label: "قيد التنفيذ" },
  { value: "retry_wait", label: "انتظار إعادة المحاولة" },
  { value: "awaiting_confirmation", label: "تأكيد مطلوب" },
  { value: "succeeded", label: "مكتملة" },
  { value: "partial", label: "جزئية" },
  { value: "failed", label: "فاشلة" },
  { value: "cancelled", label: "ملغاة" },
];
const driftFilters: Filter[] = [
  { value: "DRIFT", label: "فروقات قابلة للمعاينة" },
  { value: "REVIEW", label: "تحتاج مراجعة" },
  { value: "MATCHED", label: "متطابقة" },
  { value: "FBB", label: "مخزون Bol (مستبعد)" },
  { value: "ALL", label: "كل العروض النشطة" },
  ...[
    "UNKNOWN_REMOTE",
    "UNCONFIRMED",
    "NO_STOCK_MODEL",
    "STALE_SNAPSHOT",
    "MISSING_MASTER_REFERENCE",
    "ACCOUNT_UNVERIFIED",
  ].map((value) => ({ value, label: syncReasonLabels[value] ?? value })),
];
const cell = "px-4 py-3 align-top";
const tabs: { id: Tab; title: string; Icon: typeof Store }[] = [
  { id: "accounts", title: "الحسابات", Icon: Store },
  { id: "jobs", title: "طابور العمليات", Icon: Activity },
  { id: "drift", title: "معاينة الفروقات", Icon: ArrowLeftRight },
];

function Metric({
  label,
  value,
  detail,
  Icon,
  tone = "",
}: {
  label: string;
  value: number;
  detail: string;
  Icon: typeof Store;
  tone?: string;
}) {
  return (
    <Card className="min-w-0 space-y-3">
      <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{label}</span>
        <Icon className={`h-5 w-5 shrink-0 ${tone || "text-primary"}`} />
      </div>
      <div className="text-3xl font-semibold tabular-nums" dir="ltr">
        {value.toLocaleString("en-US")}
      </div>
      <p className="text-xs text-muted-foreground">{detail}</p>
    </Card>
  );
}
function Pager({
  page,
  count,
  size,
  onPage,
}: {
  page: number;
  count: number;
  size: number;
  onPage: (p: number) => void;
}) {
  const b = pageBounds(page, count, size);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>
        {count} سجل · {page > b.last ? "تغيّرت النتائج" : `الصفحة ${page + 1} من ${b.totalPages}`}
      </span>
      <div className="flex gap-2">
        {page > b.last && (
          <Button size="sm" variant="outline" onClick={() => onPage(b.last)}>
            آخر صفحة متاحة
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={!b.previous} onClick={() => onPage(page - 1)}>
          السابق
        </Button>
        <Button size="sm" variant="outline" disabled={!b.next} onClick={() => onPage(page + 1)}>
          التالي
        </Button>
      </div>
    </div>
  );
}
function Filters({
  filter,
  options,
  search,
  onFilter,
  onSearch,
  placeholder,
}: {
  filter: string;
  options: Filter[];
  search: string;
  onFilter: (v: string) => void;
  onSearch: (v: string) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState(search);
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(draft.trim());
      }}
    >
      <Input
        className="min-w-[10rem] flex-1"
        value={draft}
        maxLength={100}
        onChange={(e) => setDraft(e.target.value)}
        aria-label="بحث"
        placeholder={placeholder}
      />
      <Button variant="outline" type="submit">
        بحث
      </Button>
      <select
        className="min-h-10 max-w-full rounded-md border bg-background px-3 text-sm"
        aria-label="تصفية النتائج"
        value={filter}
        onChange={(e) => onFilter(e.target.value)}
      >
        {options.map((x) => (
          <option key={x.value} value={x.value}>
            {x.label}
          </option>
        ))}
      </select>
      {(draft || search) && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setDraft("");
            onSearch("");
          }}
        >
          مسح
        </Button>
      )}
    </form>
  );
}
function Health({ account }: { account: ControlAccount }) {
  const [label, tone] = controlHealthLabels[account.health] ?? ["غير معروف", "neutral"];
  return <Tag tone={tone}>{label}</Tag>;
}
function AccountRow({
  account: a,
  manage,
  view,
}: {
  account: ControlAccount;
  manage: () => void;
  view: (tab: "jobs" | "drift") => void;
}) {
  const f = freshnessLabels[a.freshness];
  const j = a.job_state ? syncStateLabels[a.job_state] : null;
  return (
    <tr>
      <td className={cell}>
        <div className="font-medium">{a.account_name}</div>
        <div dir="ltr" className="text-start font-mono text-xs text-muted-foreground">
          {a.code}
        </div>
      </td>
      <td className={cell}>
        <Health account={a} />
        <div className="mt-1 text-xs text-muted-foreground">
          {!a.active ? "معطّل" : a.is_demo ? "تجريبي" : a.verified ? "ربط متحقق" : "ربط غير متحقق"}
        </div>
      </td>
      <td className={cell}>
        <Tag tone={f[1]}>{f[0]}</Tag>
        <div className="mt-1 whitespace-nowrap text-xs text-muted-foreground">
          {fmtDate(a.last_product_sync_at)}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          FBB:{" "}
          {a.bol_fbb_state === "synced"
            ? fmtDate(a.bol_fbb_synced_at)
            : a.bol_fbb_state === "unavailable"
              ? "غير متاح"
              : "لم يتم السحب"}
        </div>
      </td>
      <td className={cell}>
        {j ? (
          <>
            <Tag tone={j[1]}>{j[0]}</Tag>
            <div className="mt-1 text-xs text-muted-foreground">
              {a.job_phase === "snapshot" ? "العروض والمخزون" : "الكتالوج"}{" "}
              {a.job_attempt ? `· ${a.job_attempt}/4` : ""}
            </div>
            {a.error_code && (
              <div className="mt-1 text-xs text-muted-foreground">
                {syncErrorLabels[a.error_code] ?? "خطأ غير مصنّف"}
              </div>
            )}
          </>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className={cell}>
        {a.is_demo || !a.active ? (
          <span className="text-muted-foreground">مستبعد</span>
        ) : (
          <div className="space-y-1 text-xs">
            <div>
              <b className="num">{a.offers}</b> عرضًا نشطًا
            </div>
            <div className="text-success">{a.matched} متطابق</div>
            <div className="text-warning-foreground">
              {a.drift} فرق · {a.review} مراجعة
            </div>
            <div className="text-muted-foreground">{a.fbb_excluded} FBB</div>
          </div>
        )}
      </td>
      <td className={cell}>
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={manage}>
            {a.can_manage ? "إدارة" : "التفاصيل"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => view("jobs")}>
            العمليات
          </Button>
          {a.active && !a.is_demo && (
            <Button size="sm" variant="ghost" onClick={() => view("drift")}>
              الفروقات
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

export function SyncControlCenter() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("accounts");
  const [accountFilter, setAccountFilter] = useState("ALL");
  const [jobFilter, setJobFilter] = useState("ALL");
  const [driftFilter, setDriftFilter] = useState("DRIFT");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [scope, setScope] = useState<Scope | null>(null);
  const [account, setAccount] = useState<ControlAccount | null>(null);
  const [eventJob, setEventJob] = useState<ControlJob | null>(null);

  // Only metadata refreshes automatically. Marketplace work is initiated explicitly by the existing engine panel.
  const overview = useQuery({
    queryKey: [
      "sync-control",
      "overview",
      accountFilter,
      tab === "accounts" ? search : "",
      tab === "accounts" ? page : 0,
    ],
    queryFn: () =>
      getControlOverview(
        accountFilter,
        tab === "accounts" ? search : "",
        tab === "accounts" ? page : 0,
      ),
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
  const jobs = useQuery({
    queryKey: ["sync-control", "jobs", scope?.id ?? null, jobFilter, search, page],
    queryFn: () => getControlJobs(scope?.id ?? null, jobFilter, search, page),
    enabled: tab === "jobs",
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
  const drift = useQuery({
    queryKey: ["sync-control", "drift", scope?.id ?? null, driftFilter, search, page],
    queryFn: () => getControlDrift(scope?.id ?? null, driftFilter, search, page),
    enabled: tab === "drift",
    refetchInterval: 30_000,
    staleTime: 10_000,
  });
  const data = overview.isError ? undefined : overview.data;
  const selected =
    account &&
    (data?.rows.find((a) => a.id === account.id) ??
      data?.alerts.find((a) => a.id === account.id) ??
      account);
  const fetching =
    overview.isFetching ||
    (tab === "jobs" && jobs.isFetching) ||
    (tab === "drift" && drift.isFetching);
  function switchTab(next: Tab, target: Scope | null = null) {
    setTab(next);
    setPage(0);
    setSearch("");
    setScope(target);
  }
  function filterChange(value: string) {
    if (tab === "accounts") setAccountFilter(value);
    else if (tab === "jobs") setJobFilter(value);
    else setDriftFilter(value);
    setPage(0);
  }
  function viewAccount(a: ControlAccount, next: "jobs" | "drift") {
    if (next === "jobs") setJobFilter("ALL");
    else setDriftFilter("DRIFT");
    switchTab(next, { id: a.id, label: a.account_name });
  }
  return (
    <Page
      title="مركز التحكم بالمزامنة"
      intro="Surooh Sync Control Center — مراقبة حسابات Bol للمؤسسة الحالية."
      actions={
        <Button
          variant="outline"
          disabled={fetching}
          onClick={() => void qc.invalidateQueries({ queryKey: ["sync-control"] })}
        >
          <RefreshCw className={`me-2 h-4 w-4 ${fetching ? "animate-spin" : ""}`} /> تحديث الحالة
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            <ShieldCheck className="h-5 w-5 text-success" />
            <span className="font-medium">مراقبة وقراءة فقط</span>
            <span className="hidden text-muted-foreground sm:inline">
              · لا تُرسل تغييرات المخزون أو الأسعار إلى Bol
            </span>
          </div>
          <span className="text-xs text-muted-foreground">
            {data ? `البيانات حتى: ${fmtDate(data.as_of)}` : "لا توجد قراءة مؤكدة"}
          </span>
        </div>
        {overview.isPending ? (
          <Card>
            <p role="status" className="text-sm text-muted-foreground">
              جارٍ تحميل مؤشرات الحسابات…
            </p>
          </Card>
        ) : overview.isError ? (
          <Card>
            <p role="alert" className="text-sm text-destructive">
              تعذر تحميل مركز التحكم. تحقّق من توفر الترحيل والصلاحيات ثم أعد التحديث.
            </p>
          </Card>
        ) : (
          data && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Metric
                  label="الحسابات النشطة"
                  value={data.summary.accounts}
                  detail={`${data.summary.verified} ربط متحقق · ${data.summary.fresh} بيانات حديثة`}
                  Icon={Store}
                />
                <Metric
                  label="العمليات النشطة"
                  value={data.summary.active_jobs}
                  detail="في الطابور، قيد التنفيذ أو الانتظار"
                  Icon={Activity}
                />
                <Metric
                  label="حسابات تحتاج انتباهًا"
                  value={data.summary.attention}
                  detail="تنبيهات محلية حسب آخر البيانات"
                  Icon={AlertTriangle}
                  tone="text-warning"
                />
                <Metric
                  label="فروقات قابلة للمعاينة"
                  value={data.summary.drift}
                  detail={`${data.summary.review} عرضًا يحتاج مراجعة`}
                  Icon={ArrowLeftRight}
                />
              </div>
              <Card className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-5 w-5 text-warning" />
                    <h2 className="font-semibold">الأولويات الآن</h2>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setAccountFilter("ATTENTION");
                      switchTab("accounts");
                    }}
                  >
                    عرض جميع التنبيهات
                  </Button>
                </div>
                {data.alerts.length ? (
                  <div className="divide-y">
                    {data.alerts.map((a) => (
                      <div
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm">{a.account_name}</span>
                            <Health account={a} />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {controlHealthLabels[a.health]?.[2]}
                          </p>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => setAccount(a)}>
                          عرض الحساب
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {data.summary.accounts
                      ? "لا توجد حالات تستدعي الانتباه حاليًا."
                      : "لا توجد حسابات Bol نشطة بعد."}
                  </p>
                )}
              </Card>
            </>
          )
        )}
        <div className="rounded-xl border bg-card p-2">
          <nav className="flex gap-1 overflow-x-auto" aria-label="أقسام مركز التحكم">
            {tabs.map(({ id, title, Icon }) => (
              <Button
                key={id}
                aria-pressed={tab === id}
                variant={tab === id ? "default" : "ghost"}
                onClick={() => switchTab(id)}
              >
                <Icon className="me-2 h-4 w-4" />
                {title}
              </Button>
            ))}
          </nav>
        </div>
        <div className="space-y-3">
          <Filters
            key={tab + ":" + (scope?.id ?? "") + ":" + search}
            filter={tab === "accounts" ? accountFilter : tab === "jobs" ? jobFilter : driftFilter}
            options={
              tab === "accounts" ? accountFilters : tab === "jobs" ? jobFilters : driftFilters
            }
            search={search}
            onFilter={filterChange}
            onSearch={(v) => {
              setSearch(v);
              setPage(0);
            }}
            placeholder={
              tab === "drift" ? "بحث باسم الحساب، EAN، SKU أو رقم العرض" : "بحث باسم الحساب أو رمزه"
            }
          />
          {scope && tab !== "accounts" && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Tag>{scope.label}</Tag>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setScope(null);
                  setPage(0);
                }}
              >
                كل الحسابات
              </Button>
            </div>
          )}
          {tab === "accounts" &&
            (data ? (
              <>
                <Table
                  head={["الحساب", "الحالة", "حداثة البيانات", "آخر عملية", "العروض", "الإجراءات"]}
                >
                  {data.rows.length ? (
                    data.rows.map((a) => (
                      <AccountRow
                        key={a.id}
                        account={a}
                        manage={() => setAccount(a)}
                        view={(t) => viewAccount(a, t)}
                      />
                    ))
                  ) : (
                    <Empty cols={6} text="لا توجد حسابات تطابق التصفية" />
                  )}
                </Table>
                <Pager page={page} count={data.count} size={15} onPage={setPage} />
              </>
            ) : null)}
          {tab === "jobs" &&
            (jobs.isPending ? (
              <Card>جارٍ تحميل العمليات…</Card>
            ) : jobs.isError ? (
              <Card>
                <p role="alert" className="text-destructive">
                  تعذر تحميل سجل العمليات.
                </p>
              </Card>
            ) : (
              <>
                <Table head={["الحساب", "الحالة", "المرحلة", "النتائج", "وقت العملية", "السجل"]}>
                  {jobs.data.rows.length ? (
                    jobs.data.rows.map((j) => (
                      <tr key={j.id}>
                        <td className={cell}>
                          <b>{j.account_name}</b>
                          <div
                            dir="ltr"
                            className="text-start font-mono text-xs text-muted-foreground"
                          >
                            {j.code}
                          </div>
                        </td>
                        <td className={cell}>
                          <Tag tone={syncStateLabels[j.state][1]}>
                            {syncStateLabels[j.state][0]}
                          </Tag>
                          {jobActionText(j, jobs.data.as_of) && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              {jobActionText(j, jobs.data.as_of)}
                            </div>
                          )}
                          {j.error_code && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              {syncErrorLabels[j.error_code] ?? "خطأ غير مصنّف"}
                            </div>
                          )}
                          {j.state === "retry_wait" && (
                            <div className="mt-1 whitespace-nowrap text-xs">
                              <Clock3 className="inline h-3 w-3" /> {fmtDate(j.available_at)}
                            </div>
                          )}
                        </td>
                        <td className={cell}>
                          {j.phase === "snapshot" ? "العروض والمخزون" : "الكتالوج"}
                          <div className="text-xs text-muted-foreground">محاولة {j.attempt}/4</div>
                        </td>
                        <td className={cell}>
                          <div className="text-xs">
                            {j.imported === null ? "لم تُعتمد نسخة" : `${j.imported} عرضًا`}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {j.catalog_processed} إثراء · {j.catalog_failed + j.catalog_stale}{" "}
                            مراجعة
                          </div>
                        </td>
                        <td className={cell}>
                          <div className="whitespace-nowrap text-xs">{fmtDate(j.created_at)}</div>
                          <div className="text-xs text-muted-foreground">
                            آخر تحديث {fmtDate(j.updated_at)}
                          </div>
                        </td>
                        <td className={cell}>
                          <Button size="sm" variant="outline" onClick={() => setEventJob(j)}>
                            التفاصيل
                          </Button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <Empty cols={6} text="لا توجد عمليات تطابق التصفية" />
                  )}
                </Table>
                <Pager page={page} count={jobs.data.count} size={20} onPage={setPage} />
              </>
            ))}
          {tab === "drift" &&
            (drift.isPending ? (
              <Card>جارٍ تحميل المعاينة…</Card>
            ) : drift.isError ? (
              <Card>
                <p role="alert" className="text-destructive">
                  تعذر تحميل فروقات المخزون.
                </p>
              </Card>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">
                  المقارنة من آخر قراءة محفوظة. القيمة «—» تعني أن الرقم غير متاح أو مستبعد، وليست
                  صفرًا. لا توجد أوامر نشر.
                </p>
                <Table
                  head={[
                    "الحساب",
                    "العرض / SKU",
                    "Bol المرصود",
                    "صروح المقترح",
                    "الحالة",
                    "آخر قراءة",
                  ]}
                >
                  {drift.data.rows.length ? (
                    drift.data.rows.map((d) => (
                      <tr key={d.id}>
                        <td className={cell}>
                          <b>{d.account_name}</b>
                          <div
                            dir="ltr"
                            className="text-start font-mono text-xs text-muted-foreground"
                          >
                            {d.code}
                          </div>
                        </td>
                        <td className={cell}>
                          <div dir="ltr" className="text-start font-mono text-xs">
                            {d.external_ean ?? "—"}
                          </div>
                          <div className="text-xs">{d.product_sku ?? "—"}</div>
                          <div dir="ltr" className="text-start text-xs text-muted-foreground">
                            {d.external_offer_id ?? "—"}
                          </div>
                        </td>
                        <td className={cell}>
                          <b className="num">{displayQuantity(d.observed_qty)}</b>
                          <div dir="ltr" className="text-start text-xs text-muted-foreground">
                            {d.observed_reference ?? "—"}
                          </div>
                        </td>
                        <td className={cell}>
                          <b className="num">{displayQuantity(d.desired_qty)}</b>
                          <div dir="ltr" className="text-start text-xs text-muted-foreground">
                            {d.desired_reference ?? "—"}
                          </div>
                        </td>
                        <td className={cell}>
                          <Tag
                            tone={
                              d.reason === "MATCHED"
                                ? "success"
                                : d.reason === "FBB"
                                  ? "neutral"
                                  : "warning"
                            }
                          >
                            {syncReasonLabels[d.reason] ?? d.reason}
                          </Tag>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {d.fulfillment_method}
                          </div>
                        </td>
                        <td className={cell}>
                          <span className="whitespace-nowrap text-xs">
                            {fmtDate(d.last_synced_at)}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <Empty cols={6} text="لا توجد عروض تطابق التصفية" />
                  )}
                </Table>
                <Pager page={page} count={drift.data.count} size={25} onPage={setPage} />
              </>
            ))}
        </div>
      </div>
      <Dialog
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) setAccount(null);
        }}
      >
        {selected && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{selected.account_name}</DialogTitle>
              <DialogDescription>
                إدارة العملية لهذا الحساب فقط. لا يتم إرسال تعديلات إلى Bol.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <Health account={selected} />
              <span className="text-xs text-muted-foreground">
                {controlHealthLabels[selected.health]?.[2]}
              </span>
            </div>
            {selected.can_manage && (!selected.verified || !selected.active) && (
              <Button asChild variant="outline" size="sm">
                <Link to="/channels">إدارة ربط الحسابات</Link>
              </Button>
            )}
            <SyncEnginePanel
              key={selected.id}
              channelId={selected.id}
              isAdmin={selected.can_manage}
              connected={selected.active && !selected.is_demo && selected.verified}
              showPreview={false}
            />
          </DialogContent>
        )}
      </Dialog>
      <Dialog
        open={!!eventJob}
        onOpenChange={(v) => {
          if (!v) setEventJob(null);
        }}
      >
        {eventJob && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>سجل العملية — {eventJob.account_name}</DialogTitle>
              <DialogDescription>سجل الخطوات المحفوظة لهذه العملية.</DialogDescription>
            </DialogHeader>
            <div dir="ltr" className="break-all font-mono text-xs text-muted-foreground">
              {eventJob.id}
            </div>
            <SyncJobEvents key={eventJob.id} channelId={eventJob.channel_id} jobId={eventJob.id} />
          </DialogContent>
        )}
      </Dialog>
    </Page>
  );
}
